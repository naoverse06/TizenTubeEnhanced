// SPDX-License-Identifier: GPL-3.0-only

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import { once } from 'node:events';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { verifyDelivery } from '../delivery/verify.mjs';

const root = new URL('../dist/tce-pages/', import.meta.url);
const bytes = await readFile(new URL('v1/userScript.js', root));
const manifest = JSON.parse(await readFile(new URL('v1/manifest.json', root)));
const hash = createHash('sha256').update(bytes).digest('hex');

test('the Pages directory contains only the intended script, release data and attribution', async () => {
    assert.deepEqual((await readdir(root)).sort(), ['LICENSE.txt', 'index.html', 'v1']);
    assert.deepEqual((await readdir(new URL('v1/', root))).sort(), ['manifest.json', 'userScript.js']);
    assert.equal(manifest.version, JSON.parse(await readFile(new URL('../../package.json', import.meta.url))).version);
    assert.equal(manifest.sha256, hash);
    assert.equal(manifest.bytes, bytes.length);
    assert.match(bytes.toString(), /naoverse06\/TizenTubeCobaltEnhanced/);
    assert.match(bytes.toString(), /TceUpdater/);
    assert.doesNotMatch(bytes.toString(), /reisxd\/TizenTubeCobalt|InstallAppFromURL|__APK_UPDATES_ENABLED__/);
});

test('a late network response cannot initialize a second copy over the bundled script', () => {
    const window = { __tceStarted: true };
    runInNewContext(bytes.toString(), { window }, { timeout: 2000 });
    assert.deepEqual(window, { __tceStarted: true });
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
