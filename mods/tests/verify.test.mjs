// SPDX-License-Identifier: GPL-3.0-only

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import { once } from 'node:events';
import test from 'node:test';
import { runInNewContext, Script } from 'node:vm';
import { verifyDelivery } from '../delivery/verify.mjs';

const root = new URL('../dist/tce-pages/', import.meta.url);
const bytes = await readFile(new URL('v1/userScript.js', root));
const manifest = JSON.parse(await readFile(new URL('v1/manifest.json', root)));
const hash = createHash('sha256').update(bytes).digest('hex');

test('the Pages directory contains only the intended script, release data and attribution', async () => {
    assert.deepEqual((await readdir(root)).sort(), ['LICENSE.txt', 'index.html', 'v1']);
    const index = await readFile(new URL('index.html', root), 'utf8');
    assert.match(index, /<html lang="en">/);
    assert.doesNotMatch(index, /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u);
    assert.deepEqual((await readdir(new URL('v1/', root))).sort(), ['manifest.json', 'userScript.js']);
    assert.equal(manifest.version, JSON.parse(await readFile(new URL('../../package.json', import.meta.url))).version);
    assert.equal(manifest.sha256, hash);
    assert.equal(manifest.bytes, bytes.length);
    assert.match(bytes.toString(), /naoverse06\/TizenTubeCobaltEnhanced/);
    assert.match(bytes.toString(), /TceUpdater/);
    assert.doesNotMatch(bytes.toString(), /reisxd\/TizenTubeCobalt|InstallAppFromURL|__APK_UPDATES_ENABLED__/);
    assert.ok(!bytes.includes('localhost:8099'), 'The TV script must not include the standalone proxy');
});

test('a late network response cannot initialize a second copy over the bundled script', () => {
    const window = { __tceStarted: true };
    runInNewContext(bytes.toString(), { window }, { timeout: 2000 });
    assert.deepEqual(window, { __tceStarted: true });
});

test('the TV script tries each profile once on a blocked page without YouTube player services', () => {
    const script = new Script(bytes.toString(), { filename: 'userScript.js' });
    function storage() {
        const data = new Map();
        return {
            getItem: key => data.get(key) ?? null,
            setItem: (key, value) => data.set(key, String(value)),
            removeItem: key => data.delete(key)
        };
    }
    const sessionStorage = storage();
    const localStorage = storage();

    // Reloads create a new page, but Cobalt can keep reporting the original user agent.
    function visit(blocked, userAgent = 'Cobalt') {
        const attempts = [];
        let reloads = 0;
        const window = {
            sessionStorage, localStorage, navigator: { userAgent, language: 'en' },
            document: {
                readyState: 'complete', currentScript: { id: 'tce-userscript' },
                querySelector: selector => blocked && selector === '.content-container' ? {} : null,
                addEventListener() {}, getElementById() {}, createElement() { return {}; }, head: { appendChild() {} }
            },
            addEventListener() {}, setTimeout() {}, clearTimeout() {}, setInterval() {}, clearInterval() {},
            MutationObserver: class { observe() {} },
            TceScript: { load() {} },
            h5vcc: { tizentube: { SetUserAgent(ua) { attempts.push(ua); return true; } } },
            location: { hash: '', reload() { reloads++; } }
        };
        window.window = window;
        script.runInNewContext(window, { timeout: 2000 });
        assert.equal(window.__tceStarted, true);
        assert.equal(reloads, attempts.length);
        assert.ok(reloads <= 1);
        return attempts[0];
    }

    const first = visit(true);
    const second = visit(true);
    assert.ok(first && second);
    assert.notEqual(second, first);
    assert.equal(visit(true), undefined, 'both profiles failed');
    assert.equal(visit(true), undefined, 'another error page must not restart retries');
    assert.equal(visit(false), undefined);
    assert.equal(visit(true), second, 'a successful load resets retries and keeps the saved TV profile');
    assert.equal(visit(false), undefined);
    assert.equal(visit(true, second), first, 'skip the profile already used by the failed page');
    assert.equal(visit(true, first), undefined);
});

test('a late player applies quality per video and changes frame rate using the current video element', t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const qualities = [], rates = [], playback = [];
    const settings = { preferredVideoQuality: '720p', autoFrameRate: true, autoFrameRatePauseVideoFor: 500 };
    let player, video;
    const window = {
        localStorage: { 'ytaf-configuration': JSON.stringify(settings) },
        navigator: { language: 'en' }, location: { hash: '', href: 'https://www.youtube.com/tv#/watch' },
        document: {
            querySelector: selector => selector === '.html5-video-player' ? player : selector === 'video' ? video : null,
            getElementById() {}, addEventListener() {}, createElement() { return {}; }, head: { appendChild() {} }
        },
        addEventListener() {}, setTimeout, clearTimeout, setInterval() {}, clearInterval() {},
        MutationObserver: class { observe() {} },
        h5vcc: { tizentube: { SetFrameRate: fps => rates.push(fps) } }
    };
    window.window = window;
    runInNewContext(bytes.toString(), window, { timeout: 2000 });

    // The player element can appear before its methods or video are available.
    player = new EventTarget();
    t.mock.timers.tick(500);
    let id = 'first';
    Object.assign(player, {
        getPlayerStateObject: () => ({ isPlaying: true }),
        getVideoData: () => ({ video_id: id }),
        getVideoStats: () => ({ page: id === 'short' ? 'shortspage' : 'watch' }),
        getAvailableQualityData: () => [{ qualityLabel: '720p', quality: 'hd720' }],
        setPlaybackQualityRange: (low, high) => qualities.push([id, low, high]),
        getStatsForNerds: () => ({ resolution: '1280x720@23.976' })
    });
    for (id of ['first', 'first', 'short', 'second']) player.dispatchEvent(new Event('onStateChange'));
    assert.deepEqual(qualities, [['first', 'hd720', 'hd720'], ['second', 'hd720', 'hd720']]);

    id = 'large';
    player.getAvailableQualityData = () => [];
    player.dispatchEvent(new Event('onStateChange'));
    assert.equal(qualities.length, 2, 'wait until the player has quality options');
    const lower = { qualityLabel: '480p', quality: 'large' };
    const higher = { qualityLabel: '1080p60', quality: 'hd1080' };
    for (const [available, expected] of [
        [[higher, lower, { quality: 'auto' }], 'large'],
        [[{ qualityLabel: '144p', quality: 'tiny' }, higher], 'hd1080'],
        [[higher, { qualityLabel: '360p', quality: 'medium' }], 'medium']
    ]) {
        id = expected;
        player.getAvailableQualityData = () => available;
        player.dispatchEvent(new Event('onStateChange'));
        assert.deepEqual(qualities.at(-1), [id, expected, expected]);
    }

    video = { pause: () => playback.push('pause'), play: () => playback.push('play') };
    player.dispatchEvent(new Event('onPlaybackStartExternal'));
    assert.deepEqual(rates, [23.976]);
    assert.deepEqual(playback, ['pause']);
    t.mock.timers.tick(500);
    assert.deepEqual(playback, ['pause', 'play']);
});

test('a quality change retries on the same video when the available resolutions arrive late', async t => {
    const requests = [];
    const player = Object.assign(new EventTarget(), {
        getPlayerStateObject: () => ({ isPlaying: true }),
        getVideoData: () => ({ video_id: 'same-video' }),
        getVideoStats: () => ({ page: 'watch' }),
        getAvailableQualityData: () => [],
        setPlaybackQualityRange: (low, high) => requests.push([low, high])
    });
    globalThis.window = { localStorage: { 'ytaf-configuration': JSON.stringify({ preferredVideoQuality: 'auto' }) } };
    globalThis.document = { querySelector: () => player };
    t.after(() => { delete globalThis.document; delete globalThis.window; });
    const { configWrite } = await import('../config.js');
    await import('../features/preferredVideoQuality.js');

    configWrite('preferredVideoQuality', '480p');
    assert.deepEqual(requests, []);
    player.getAvailableQualityData = () => [{ qualityLabel: '360p', quality: 'medium' }];
    player.dispatchEvent(new Event('onStateChange'));
    player.dispatchEvent(new Event('onStateChange'));
    assert.deepEqual(requests, [['medium', 'medium']]);
});

test('verify the TV requests and reject incorrect deployments', async t => {
    let cors = '*';
    let scriptCors = '*';
    let script = bytes;
    let mime = 'application/javascript; charset=utf-8';
    let redirect = false;
    const server = createServer((req, res) => {
        if (req.headers.origin !== 'https://www.youtube.com') return res.writeHead(403).end();
        if (req.method === 'HEAD' && req.url === '/v1/userScript.js') {
            return res.writeHead(200, { 'Access-Control-Allow-Origin': cors }).end();
        }
        if (req.method === 'GET' && /^\/v1\/manifest\.json\?v=\d+\.\d+$/.test(req.url)) {
            return res.end(JSON.stringify(manifest));
        }
        if (req.method === 'GET' && /^\/v1\/userScript\.js\?v=\d+\.\d+$/.test(req.url)) {
            if (redirect) return res.writeHead(302, { Location: '/elsewhere' }).end();
            return res.writeHead(200, {
                'Content-Type': mime, 'Access-Control-Allow-Origin': scriptCors
            }).end(script);
        }
        res.writeHead(404).end();
    });
    server.listen(0, '127.0.0.1');
    t.after(() => server.close());
    await once(server, 'listening');
    const base = `http://127.0.0.1:${server.address().port}/v1/`;
    const check = () => verifyDelivery(base, hash, manifest.commit);
    await check();
    await assert.rejects(verifyDelivery(base, hash, 'different version'), /Manifest/);
    cors = 'https://example.org';
    await assert.rejects(check(), /HEAD/);
    cors = 'https://www.youtube.com';
    scriptCors = 'https://example.org';
    await assert.rejects(check(), /GET/);
    scriptCors = 'https://www.youtube.com';
    script = Buffer.from(bytes);
    script[0] ^= 1;
    await assert.rejects(check(), /bytes/);
    script = bytes;
    mime = 'text/html';
    await assert.rejects(check(), /content type/);
    mime = 'text/javascript';
    redirect = true;
    await assert.rejects(check(), /fetch failed/);
    redirect = false;
    await check();
});
