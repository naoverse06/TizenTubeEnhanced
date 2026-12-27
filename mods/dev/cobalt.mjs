// SPDX-License-Identifier: GPL-3.0-only

import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { watch } from 'rollup';
import config from '../rollup.config.js';

const bundle = 'https://naoverse06.github.io/TizenTubeEnhanced/v1/userScript.js';
const app = 'app.tizentube.cobalt.enhanced';

function isTV(url) {
    return /^https:\/\/www\.youtube\.com\/tv\/?(?:[?#]|$)/.test(url);
}

export function selectPage(targets, port) {
    const pages = targets.filter(p => p.type === 'page' && isTV(p.url));
    if (pages.length !== 1) throw Error('開発版TCEでYouTube TVの画面を1つ開いてください。');
    const socket = pages[0].webSocketDebuggerUrl;
    if (!socket?.startsWith('ws://127.0.0.1:' + port + '/devtools/page/')) {
        throw Error('ADBで転送したページを確認できません。');
    }
    return socket;
}

export function localResponse({ request, frameId, resourceType }, main, body) {
    if (!body || !main || frameId !== main.id || !isTV(main.url)) return;
    const { method, url } = request;
    const probe = method === 'HEAD' && url === bundle;
    const script = method === 'GET' && resourceType === 'Script' &&
        url.startsWith(bundle) && /^\?v=\d+(?:\.\d+)?$/.test(url.slice(bundle.length));
    if (!probe && !script) return;
    return {
        responseCode: 200,
        responseHeaders: [
            { name: 'Content-Type', value: 'application/javascript; charset=utf-8' },
            { name: 'Cache-Control', value: 'no-store' },
            { name: 'Access-Control-Allow-Origin', value: 'https://www.youtube.com' }
        ],
        body: probe ? '' : body
    };
}

export function localScriptBody(bytes, marker) {
    // The bundled copy can win the race. A return inside the IIFE alone would still log success.
    const start = 'if (!window.__tceStarted) {\n';
    const finish = '\n;if (window.__tceStarted) console.info(' + JSON.stringify(marker) + ');\n}';
    return Buffer.concat([Buffer.from(start), bytes, Buffer.from(finish)]).toString('base64');
}

function protocol(socket, onEvent, fail) {
    let nextId = 0;
    const pending = new Map();
    socket.addEventListener('message', ({ data }) => {
        const { id, result, error, method, params } = JSON.parse(data);
        if (method) return onEvent(method, params).catch(fail);
        pending.get(id)?.(result, error);
    });
    socket.addEventListener('close', () => {
        for (const finish of pending.values()) finish(null, { message: 'Cobaltとの接続が終了しました。' });
    });
    return (method, params = {}) => new Promise((resolve, reject) => {
        const id = ++nextId;
        const timer = setTimeout(() => pending.get(id)(null, { message: 'timeout' }), 15000);
        pending.set(id, (result, error) => {
            clearTimeout(timer);
            pending.delete(id);
            if (error) reject(Error(method + ': ' + error.message));
            else resolve(result);
        });
        socket.send(JSON.stringify({ id, method, params }));
    });
}

async function develop(socket) {
    let main, body, marker, hash, reportTimer;
    const session = Promise.withResolvers();
    const send = protocol(socket, async (method, params) => {
        if (method === 'Page.frameNavigated' && !params.frame.parentId) main = params.frame;
        if (method === 'Fetch.requestPaused') {
            const response = localResponse(params, main, body);
            const action = response ? 'Fetch.fulfillRequest' : 'Fetch.continueRequest';
            await send(action, { requestId: params.requestId, ...response });
        }
        if (method === 'Runtime.consoleAPICalled' && marker && params.args[0]?.value === marker) {
            clearTimeout(reportTimer);
            console.log('ローカルJSの末尾まで実行を確認しました。SHA-256 ' + hash);
        }
    }, session.reject);
    await send('Page.enable');
    await send('Runtime.enable');
    main = (await send('Page.getFrameTree')).frameTree.frame;
    // The original app can expose the same DevTools socket on a shared TV.
    const bridge = await send('Runtime.evaluate', {
        expression: '!!window.h5vcc?.tizentube && typeof window.TceUpdater?.getVersionCode === "function"'
    });
    if (!isTV(main.url) || !bridge.result.value) throw Error('TCEを確認できません。本家のアプリが開いていないか確認してください。');

    async function reload() {
        const bytes = await readFile(config.output.file);
        // Keep the marker out of dist and ignore unrelated console output.
        hash = createHash('sha256').update(bytes).digest('hex');
        marker = 'TCE-dev-' + randomUUID();
        body = localScriptBody(bytes, marker);
        if (!isTV(main.url)) throw Error('YouTube TVの画面を離れたため停止します。');
        clearTimeout(reportTimer);
        reportTimer = setTimeout(() => console.warn('ローカルJSの実行はまだ確認できません。画面を確認してください。'), 30000);
        await send('Page.reload', { ignoreCache: true });
    }

    await send('Fetch.enable', { patterns: [{ urlPattern: bundle + '*' }] });
    console.log('ビルド中です。保存すると再ビルドします。終了はEnterまたはCtrl+Cです。');
    const watcher = watch(config);
    socket.addEventListener('close', () => session.reject(Error('Cobaltとの接続が終了しました。')));
    watcher.on('event', async event => {
        try {
            await event.result?.close();
            if (event.code === 'ERROR') console.error('ビルド失敗。画面を更新しません。', event.error.message);
            if (event.code === 'BUNDLE_END') await reload();
        } catch (error) {
            session.reject(error);
        }
    });
    process.stdin.once('data', session.resolve);
    try {
        await session.promise;
    } finally {
        process.stdin.off('data', session.resolve);
        process.stdin.pause();
        await watcher.close();
        clearTimeout(reportTimer);
        if (socket.readyState === WebSocket.OPEN) await send('Fetch.disable');
    }
}

async function run(serial) {
    if (!serial) throw Error('npm run dev -- <ADBの端末名> で検証先を指定してください。');
    const adb = (...args) => execFileSync('adb', ['-s', serial, ...args],
        { encoding: 'utf8', timeout: 10000, windowsHide: true }).trim();
    let pid, uid;
    try {
        pid = adb('shell', 'pidof', app);
        uid = adb('shell', 'run-as', app, 'id', '-u');
    } catch {
        throw Error('ADBの接続と端末名を確認し、対象の端末で開発版TCEを起動してください。');
    }
    if (!pid || !/^\d+$/.test(uid)) throw Error('起動中の開発版APKが必要です。');
    await forwardSession(adb);
}

export async function forwardSession(adb, signals = process) {
    const controller = new AbortController();
    const timeout = () => AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]);
    let port, socket;
    const stop = () => {
        controller.abort();
        // Closing an open socket also ends pending DevTools initialization commands.
        if (socket?.readyState === WebSocket.OPEN) socket.close();
    };
    signals.on('SIGINT', stop);
    signals.on('SIGTERM', stop);
    try {
        const assigned = adb('forward', 'tcp:0', 'localabstract:content_shell_devtools_remote');
        if (!/^\d+$/.test(assigned)) throw Error('ADBの転送を開始できません。');
        port = assigned;
        const targets = await fetch('http://127.0.0.1:' + port + '/json/list',
            { redirect: 'error', signal: timeout() });
        socket = new WebSocket(selectPage(await targets.json(), port));
        await once(socket, 'open', { signal: timeout() });
        await develop(socket);
    } catch (error) {
        if (!controller.signal.aborted) throw error;
    } finally {
        try {
            socket?.close();
            if (port) {
                adb('forward', '--remove', 'tcp:' + port);
                console.log('転送を終了しました。アプリを再起動するとTCEの配信版または同梱版に戻ります。');
            }
        } finally {
            signals.off('SIGINT', stop);
            signals.off('SIGTERM', stop);
        }
    }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    run(process.argv[2] || process.env.ANDROID_SERIAL).catch(error => {
        console.error(error.message);
        process.exitCode = 1;
    });
}
