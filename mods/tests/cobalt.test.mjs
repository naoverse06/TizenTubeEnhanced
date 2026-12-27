// SPDX-License-Identifier: GPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { runInNewContext } from 'node:vm';
import { selectPage, localResponse, localScriptBody, forwardSession } from '../dev/cobalt.mjs';
import config from '../rollup.config.js';

const tv = 'https://www.youtube.com/tv?additionalDataUrl=http://localhost:8013/apps/YouTube#/browse';
const url = 'https://naoverse06.github.io/TizenTubeEnhanced/v1/userScript.js';
const page = { type: 'page', url: tv, webSocketDebuggerUrl: 'ws://127.0.0.1:4321/devtools/page/ABCD' };
const main = { id: 'main', url: tv };
const script = {
    frameId: main.id, resourceType: 'Script',
    request: { method: 'GET', url: url + '?v=1798099440231.123047' }
};

test('interrupting the target lookup removes only the allocated ADB forward', async t => {
    const signals = new EventEmitter();
    const calls = [];
    const adb = (...args) => {
        calls.push(args);
        assert.equal(signals.listenerCount('SIGINT'), 1);
        return '4321';
    };
    t.mock.method(globalThis, 'fetch', (_, { signal }) => new Promise((resolve, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), { once: true });
        signals.emit('SIGINT');
    }));
    await forwardSession(adb, signals);
    assert.deepEqual(calls, [
        ['forward', 'tcp:0', 'localabstract:content_shell_devtools_remote'],
        ['forward', '--remove', 'tcp:4321']
    ]);
    assert.equal(signals.listenerCount('SIGINT'), 0);
    assert.equal(signals.listenerCount('SIGTERM'), 0);
});

test('only a single TV page on the forwarded port is eligible', () => {
    const other = { ...page, url: 'https://www.youtube.com/watch?v=123' };
    assert.equal(selectPage([other, page], 4321), page.webSocketDebuggerUrl);
    for (const pages of [[other], [page, page], [{ ...page, type: 'iframe' }],
        [{ ...page, webSocketDebuggerUrl: 'ws://127.0.0.1:9999/devtools/page/ABCD' }]]) {
        assert.throws(() => selectPage(pages, 4321));
    }
});

test('serve the local script once requested, with an empty successful response to the Pages check', () => {
    const response = localResponse(script, main, 'YWJj');
    assert.equal(response.responseCode, 200);
    assert.equal(response.body, 'YWJj');
    assert.ok(response.responseHeaders.some(h => h.name === 'Cache-Control' && h.value === 'no-store'));
    const head = { frameId: main.id, resourceType: 'Fetch', request: { method: 'HEAD', url } };
    const probe = localResponse(head, main, 'YWJj');
    assert.equal(probe.responseCode, 200);
    assert.ok(!probe.body);
    assert.ok(probe.responseHeaders.some(h => h.name === 'Access-Control-Allow-Origin' &&
        h.value === 'https://www.youtube.com'));
});

test('a late local script cannot report success after the bundled copy started', () => {
    const bytes = Buffer.from('(function () {' + config.output.intro + 'window.finished = true;})();');
    const response = localResponse(script, main, localScriptBody(bytes, 'local-build'));
    const source = Buffer.from(response.body, 'base64').toString();
    const log = [];
    const console = { info: message => log.push(message) };
    const existing = { __tceStarted: true };
    runInNewContext(source, { window: existing, console });
    assert.equal(existing.finished, undefined);
    assert.deepEqual(log, []);

    const fresh = {};
    runInNewContext(source, { window: fresh, console });
    assert.equal(fresh.finished, true);
    assert.deepEqual(log, ['local-build']);
});

test('leave other resources, frames and navigations alone', () => {
    // The first build may still be running, or may have failed.
    assert.equal(localResponse(script, main, undefined), undefined);
    assert.equal(localResponse({ ...script, request: { method: 'HEAD', url } }, main, undefined), undefined);
    for (const request of [
        { method: 'POST', url },
        { method: 'GET', url: url + '.map' },
        { method: 'GET', url: url + '?v=1&other=2' },
        { method: 'GET', url: url.replace('naoverse06.github.io', 'example.org') + '?v=1' },
        { method: 'GET', url: url.replace('TizenTubeEnhanced', 'another-site') + '?v=1' },
        { method: 'GET', url: 'https://cdn.jsdelivr.net/npm/@foxreis/tizentube/dist/userScript.js?v=1' }
    ]) assert.equal(localResponse({ ...script, request }, main, 'YWJj'), undefined);
    assert.equal(localResponse({ ...script, resourceType: 'XHR' }, main, 'YWJj'), undefined);
    assert.equal(localResponse({ ...script, frameId: 'child' }, main, 'YWJj'), undefined);
    for (const other of ['https://www.youtube.com/tvfoo', 'https://www.youtube.com.evil.test/tv',
        'http://www.youtube.com/tv', 'about:blank']) {
        assert.equal(localResponse(script, { ...main, url: other }, 'YWJj'), undefined);
    }
});
