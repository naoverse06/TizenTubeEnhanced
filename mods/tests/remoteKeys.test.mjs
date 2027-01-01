// SPDX-License-Identifier: GPL-3.0-only

import assert from 'node:assert/strict';
import test from 'node:test';
import i18next from 'i18next';
import en from '../translations/resources/en.json' with { type: 'json' };

await i18next.init({ lng: 'en', resources: { en: { translation: en } } });
globalThis.window = { localStorage: { 'ytaf-configuration': '{}' } };
globalThis.document = { createElement: () => ({}), head: { appendChild() {} }, querySelector: () => null };
const { listenForRemoteKeys } = await import('../ui/remoteKeys.js');
const { turnScreenOff } = await import('../ui/screenDimming.js');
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
    for (const type of ['keydown', 'keypress', 'keyup']) {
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

function startSidebar(hash, browseId = 'FEtopics') {
    const { key, tap } = startRemote();
    const commands = [];
    window.location = { hash };
    window.history = { replaceState() { commands.push('replaceState'); } };
    const router = { resolveCommand(command) { commands.push(command); } };
    window._yttv = { router: { instance: router } };
    configWrite('showRefreshButtonOnSidebar', true);
    const home = { navigationEndpoint: { browseEndpoint: { browseId } } };
    const section = { items: [{ guideEntryRenderer: home }] };
    updateGuide({ items: [{ guideSectionRenderer: section }] });
    const guide = { data: section.items.find(item => item.guideEntryRenderer.tceRefresh).guideEntryRenderer };
    const contents = [];
    const surface = { data: { targetId: 'browse-feed' + browseId, content: { sectionListRenderer: { contents } } } };
    document.querySelector = selector => {
        if (selector === 'ytlr-guide-entry-renderer.zylon-focus') return { __instance: { props: guide } };
        if (selector === 'ytlr-tv-surface-content-renderer') return { __instance: { props: surface } };
    };
    return { key, tap, commands, guide, home, contents };
}

test('OK uses the current Home footer command once, even when held, and leaves other entries alone', () => {
    const { key, tap, commands, contents, guide, home } = startSidebar('#/');
    const refresh = { loadReloadContinuationCommand: { targetId: 'browse-feedFEtopics', continuation: 'latest' } };
    const buttons = [
        { gridButtonRenderer: { navigationEndpoint: { signalAction: { signal: 'GO_TO_TOP' } } } },
        { gridButtonRenderer: { navigationEndpoint: refresh } }
    ];
    contents.push({ shelfRenderer: { content: { horizontalListRenderer: { items: buttons } } } });
    key('keydown', ENTER);
    key('keydown', ENTER);
    key('keyup', ENTER);
    assert.deepEqual(commands, [refresh]);
    guide.data = home;
    tap(ENTER);
    assert.deepEqual(commands, [refresh]);
});

test('Refresh updates only the feed before the footer loads or when its command targets another feed', () => {
    const { tap, commands, contents } = startSidebar('#/browse?c=FEtopics');
    tap(ENTER);
    const wrong = { loadReloadContinuationCommand: { targetId: 'other', continuation: 'wrong' } };
    const items = [{ gridButtonRenderer: { navigationEndpoint: wrong } }];
    contents.push({ shelfRenderer: { content: { horizontalListRenderer: { items } } } });
    tap(ENTER);
    const soft = { signalAction: { signal: 'SOFT_RELOAD_PAGE' } };
    assert.deepEqual(commands, [soft, soft]);
});

test('Refresh opens Home for the current profile and refreshes its cached feed', () => {
    const { tap, commands } = startSidebar('#/browse?c=FEsubscriptions', 'FEwhat_to_watch');
    tap(ENTER);
    assert.deepEqual(commands, [
        { browseEndpoint: { browseId: 'FEwhat_to_watch' } },
        { signalAction: { signal: 'SOFT_RELOAD_PAGE' } }
    ]);
});

test('number keys seek once in the player and leave search and text input alone', () => {
    const { key, tap } = startRemote();
    const seeks = [];
    const video = { duration: 300, set currentTime(time) { seeks.push(time); } };
    const search = 'ytlr-search-text-box > .zylon-focus';
    let searching = true;
    document.querySelector = selector => selector === 'video' ? video : selector === search && searching ? {} : null;
    window.location = { hash: '#/search?q=5' };
    window.isPipPlaying = true;
    tap(53);
    assert.deepEqual(seeks, []);

    window.isPipPlaying = false;
    window.location.hash = '#/watch?v=playing';
    tap(53);
    searching = false;
    document.activeElement = { tagName: 'INPUT' };
    tap(53);
    assert.deepEqual(seeks, []);

    document.activeElement = null;
    key('keydown', 53);
    key('keypress', 53);
    key('keydown', 53, true);
    key('keydown', 53);
    key('keyup', 53);
    assert.deepEqual(seeks, [150]);
    tap(48);
    video.duration = Infinity;
    tap(53);
    assert.deepEqual(seeks, [150, 0]);
});

test('volume and mute keep the screen off until another remote key wakes it', () => {
    const { panel, tap } = startRemote();
    const style = {
        display: 'flex',
        getPropertyPriority: () => '',
        setProperty(name, value) { this[name] = value; }
    };
    document.body = { children: [{ tagName: 'DIV', style }] };
    turnScreenOff();
    window.screenTurnedOffAt -= 1001;

    for (const code of [175, 174, 173]) {
        tap(code);
        assert.equal(style.display, 'none');
    }
    panel.style.display = 'block';
    for (const key of ['AudioVolumeUp', 'AudioVolumeDown', 'AudioVolumeMute']) {
        window.dispatchEvent(Object.assign(new Event('keydown'), { key }));
        assert.equal(style.display, 'none');
    }
    panel.style.display = 'none';
    tap(38);
    assert.equal(style.display, 'flex');
});

test('holding Green or Blue opens one menu until release or focus loss', () => {
    const { key, tap } = startRemote();
    const opened = [];
    document.querySelector = () => null;
    window._yttv = { test: { instance: { resolveCommand: cmd => opened.push(cmd.openPopupAction.uniqueId) } } };
    for (const [code, menu] of [[404, 'tt-settings'], [406, 'tt-speed'], [191, 'tt-speed']]) {
        key('keydown', code);
        key('keydown', code, true);
        key('keydown', code);
        key('keyup', code);
        assert.deepEqual(opened.splice(0), [menu]);
        key('keydown', code);
        window.dispatchEvent(new Event('blur'));
        tap(code);
        assert.deepEqual(opened.splice(0), [menu, menu]);
    }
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

function startSeekRemote() {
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

    return { key, tap, player };
}

test('losing focus without a key release preserves the next seek and cancels an unused step', () => {
    const { key, tap, player } = startSeekRemote();
    for (const seconds of [5, 15]) {
        configWrite('seekInterval', seconds);
        player.progress.current = 0;
        key('keydown', RIGHT);
        window.dispatchEvent(new Event('blur'));
        tap(RIGHT);
        assert.equal(player.progress.current, seconds * 2);

        // Left opens the bar without seeking. A later player action must use its normal interval.
        key('keydown', 37);
        window.dispatchEvent(new Event('blur'));
        player.seek('forward');
        assert.equal(player.progress.current, seconds * 2 + 10);
    }
});

test('releasing Right in the theme panel preserves the next single seek step', () => {
    const { key, tap, player } = startSeekRemote();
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
