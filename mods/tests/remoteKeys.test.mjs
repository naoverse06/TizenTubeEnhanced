// SPDX-License-Identifier: GPL-3.0-only

import assert from 'node:assert/strict';
import test from 'node:test';

globalThis.window = { localStorage: { 'ytaf-configuration': '{}' } };
globalThis.document = { createElement: () => ({}), head: { appendChild() {} }, querySelector: () => null };
const { consumeHomeRefresh, listenForRemoteKeys } = await import('../ui/remoteKeys.js');
const { updateGuide } = await import('../ui/customGuideAction.js');
const { configWrite } = await import('../config.js');
const ENTER = 13;
const RED = 403;
const RIGHT = 39;

function startRemote() {
    globalThis.window = Object.assign(new EventTarget(), { localStorage: {} });
    globalThis.document = new EventTarget();
    const panel = { style: { display: 'none' }, focus() {}, querySelectorAll: () => [] };
    listenForRemoteKeys(panel);

    // Window capture runs before document capture unless the panel consumes the key.
    for (const type of ['keydown', 'keyup']) {
        window.addEventListener(type, event => {
            const { keyCode, repeat } = event;
            document.dispatchEvent(Object.assign(new Event(type), { keyCode, repeat }));
        });
    }
    function key(type, keyCode, repeat = false) {
        window.dispatchEvent(Object.assign(new Event(type), { keyCode, repeat }));
    }
    function tap(code) {
        key('keydown', code);
        key('keyup', code);
    }
    return { panel, key, tap };
}

test('OK on Refresh reloads Home once from another page and leaves normal entries alone', () => {
    const { key, tap } = startRemote();
    const signals = [];
    const url = new URL('https://www.youtube.com/tv#/browse?c=FEsubscriptions');
    window.history = { replaceState(state, title, path) { url.hash = path; } };
    const session = new Map();
    window.sessionStorage = {
        getItem: key => session.get(key),
        setItem: (key, value) => session.set(key, value),
        removeItem: key => session.delete(key)
    };
    const router = { resolveCommand(command) { signals.push([url.hash, command.signalAction.signal]); } };
    window._yttv = { router: { instance: router } };
    configWrite('showRefreshButtonOnSidebar', true);
    const home = { navigationEndpoint: { browseEndpoint: { browseId: 'FEtopics' } } };
    const section = { items: [{ guideEntryRenderer: home }] };
    updateGuide({ items: [{ guideSectionRenderer: section }] });
    const props = { data: home };
    document.querySelector = selector => selector === 'ytlr-guide-entry-renderer.zylon-focus'
        ? { __instance: { props } } : null;
    tap(ENTER);
    assert.deepEqual(signals, []);
    assert.equal(consumeHomeRefresh(), false);
    assert.equal(url.hash, '#/browse?c=FEsubscriptions');

    props.data = section.items[1].guideEntryRenderer;
    key('keydown', ENTER);
    key('keydown', ENTER);
    key('keyup', ENTER);
    assert.deepEqual(signals, [['#/', 'RELOAD_PAGE']]);
    assert.equal(consumeHomeRefresh(), true);
    assert.equal(consumeHomeRefresh(), false, 'the next launch keeps its normal startup page');
});

test('holding Red toggles the theme panel only once even without a repeat flag', () => {
    const { panel, key, tap } = startRemote();
    for (const repeat of [true, false]) {
        key('keydown', RED);
        key('keydown', RED, repeat);
        key('keyup', RED);
        assert.equal(panel.style.display, 'block');
        tap(RED);
        assert.equal(panel.style.display, 'none');
    }
    key('keydown', RED);
    window.dispatchEvent(new Event('blur'));
    tap(RED);
    assert.equal(panel.style.display, 'none', 'a lost key release does not block Red after returning');
});

test('releasing Right in the theme panel preserves the next single seek step', () => {
    const { key, tap } = startRemote();
    const player = {
        progress: { current: 0 },
        seek() { this.progress.current += 10; }
    };
    document.querySelector = () => ({ __instance: { seek: player } });
    window._yttv = {
        preview(service, time) {
            service.report = time < service.progress.current ? ['rw', 'touch'] : ['fw', 'touch'];
            service.progress.current = time;
        }
    };
    document.addEventListener('keydown', event => {
        if (event.keyCode === RIGHT) player.seek('forward');
    });

    for (const seconds of [5, 15]) {
        configWrite('seekInterval', seconds);
        player.progress.current = 0;
        key('keydown', RIGHT);
        tap(RED);
        key('keyup', RIGHT);
        tap(RED);
        assert.equal(player.progress.current, seconds);
        tap(RIGHT);
        assert.equal(player.progress.current, seconds * 2);
    }
});
