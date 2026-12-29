// SPDX-License-Identifier: GPL-3.0-only

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { Script } from 'node:vm';
import { rollup } from 'rollup';
import { fetchReleases, selectUpdate } from '../features/releases.js';

const installed = { version: '1.9.0', code: 40, abi: 'armeabi-v7a' };
const repo = 'naoverse06/TizenTubeCobaltEnhanced';
const hash = 'ab'.repeat(32);
function release(version, code) {
    return {
        tag_name: 'v' + version, draft: false, prerelease: version.includes('-dev.'),
        published_at: '2026-12-01T00:00:00Z', body: '## Notes',
        assets: ['arm64-v8a', 'armeabi-v7a'].map(abi => {
            const name = `TCE-${code}-${abi}.apk`;
            return {
                name, size: 1024, state: 'uploaded', digest: 'sha256:' + (abi === installed.abi ? hash : 'cd'.repeat(32)),
                browser_download_url: `https://github.com/${repo}/releases/download/v${version}/${name}`
            };
        })
    };
}
const stable = release('1.10.0', 41);
const preview = release('1.11.0-dev.10', 43);

test('main receives stable releases, dev also receives newer previews, in numeric version order', () => {
    const list = [preview, release('1.11.0-dev.2', 42), stable, release('1.8.9', 39),
        { ...release('3.0.0', 51), draft: true }, { ...release('4.0.0', 52), prerelease: true },
        { ...release('5.0.0-dev.1', 53), prerelease: false }, release('6.0.0-beta', 54), null];
    assert.equal(selectUpdate(list, installed, 'main').version, '1.10.0');
    assert.equal(selectUpdate(list, installed, 'unknown').version, '1.10.0');
    assert.equal(selectUpdate(list, installed, 'dev').version, '1.11.0-dev.10');
    const dev = { ...installed, version: '1.11.0-dev.10', code: 43 };
    for (const channel of ['main', 'dev']) {
        assert.equal(selectUpdate(list, dev, channel), null);
        assert.equal(selectUpdate([...list, release('1.11.0', 44)], dev, channel).code, 44);
    }
    assert.equal(selectUpdate([release('1.9.0', 45)], installed, 'main'), null);
    assert.equal(selectUpdate([], installed, 'dev'), null);
    assert.throws(() => selectUpdate([release('2.0.0', 40)], installed, 'main'));
    assert.throws(() => selectUpdate([stable], { ...installed, version: 'unknown' }, 'main'));
});

test('only a single matching, complete APK from the exact repository is eligible', () => {
    assert.equal(selectUpdate([stable], installed, 'main').sha256, hash);
    assert.equal(selectUpdate([stable], { ...installed, abi: 'arm64-v8a' }, 'main').sha256, 'cd'.repeat(32));
    assert.throws(() => selectUpdate([stable], { ...installed, abi: 'x86' }, 'main'));
    const [other, apk] = stable.assets;
    for (const assets of [[], [other], [apk, apk], [{ ...apk, name: 'other-arm.apk' }],
        [{ ...apk, digest: null }], [{ ...apk, size: 0 }], [{ ...apk, state: 'new' }],
        [{ ...apk, browser_download_url: apk.browser_download_url + '?redirect' }],
        [{ ...apk, browser_download_url: apk.browser_download_url.replace(repo, 'reisxd/TizenTubeCobalt') }]]) {
        assert.throws(() => selectUpdate([{ ...stable, assets }], installed, 'main'));
    }
});

test('pagination uses only the TCE API and reports network and response failures', async t => {
    const urls = [];
    const request = t.mock.method(globalThis, 'fetch', async (url, options) => {
        urls.push(url);
        assert.equal(options.redirect, 'error');
        return urls.length === 1
            ? Response.json(Array(100).fill(preview), { headers: { link: '<https://example.org/>; rel="next"' } })
            : Response.json([stable]);
    });
    assert.equal(selectUpdate(await fetchReleases(), installed, 'main').code, 41);
    assert.deepEqual(urls, [1, 2].map(page => `https://api.github.com/repos/${repo}/releases?per_page=100&page=${page}`));
    request.mock.mockImplementation(async () => new Response(null, { status: 403 }));
    await assert.rejects(fetchReleases(), /403/);
    request.mock.mockImplementation(async () => Response.json({}));
    await assert.rejects(fetchReleases(), /Invalid/);
});

// Compile the real TV command graph once. Each test starts with fresh module state.
const require = createRequire(import.meta.url);
const en = JSON.parse(await readFile(new URL('../translations/resources/en.json', import.meta.url)));
await require('i18next').init({ lng: 'en', resources: { en: { translation: en } } });
const bundle = await rollup({
    input: fileURLToPath(new URL('../youtube/commandHandler.js', import.meta.url)),
    external: ['i18next', 'qrcode-npm'],
    onwarn(warning, warn) {
        if (warning.code === 'CIRCULAR_DEPENDENCY') throw new Error(warning.message);
        warn(warning);
    }
});
const { output: [commands] } = await bundle.generate({ format: 'cjs', exports: 'named' });
await bundle.close();
const tvCommands = new Script(commands.code, { filename: 'tv-commands.js' });

function startTV(t, settings = {}) {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const popups = [];
    const downloads = [];
    const signals = [];
    const player = {
        resolveCommand(cmd) {
            if (cmd.openPopupAction) popups.push(cmd.openPopupAction);
            if (cmd.signalAction) signals.push(cmd.signalAction.signal);
        }
    };
    const localStorage = { 'ytaf-configuration': JSON.stringify({ enableUpdater: true, ...settings }) };
    const window = {
        addEventListener() {}, localStorage, _yttv: { test: { instance: player } },
        h5vcc: { tizentube: { GetVersion: () => installed.version, GetArchitecture: () => installed.abi } },
        TceUpdater: {
            getVersionCode: () => installed.code,
            download(...args) { downloads.push(args); return true; }
        }
    };
    const request = t.mock.fn(async () => Response.json([stable, preview]));
    const exports = {};
    tvCommands.runInNewContext({
        exports, require, window, localStorage, document: {}, CustomEvent, AbortController,
        fetch: request, setTimeout, clearTimeout, setInterval() {}, MutationObserver: class { observe() {} }
    });
    exports.installCommandHandler();
    const run = (action, parameters) => player.resolveCommand({ customAction: { action, parameters } });
    const panel = () => popups.at(-1).popup.overlaySectionRenderer.overlay.overlayTwoPanelRenderer
        .actionPanel.overlayPanelRenderer;
    const buttons = () => panel().content.overlayPanelItemListRenderer.items;
    function expectButton(title) {
        const button = buttons().find(item => item.compactLinkRenderer.title.simpleText === title);
        assert.ok(button, `Missing menu item: ${title}`);
        return button;
    }
    function press(buttonOrTitle) {
        const button = typeof buttonOrTitle === 'string' ? expectButton(buttonOrTitle) : buttonOrTitle;
        return player.resolveCommand(button.compactLinkRenderer.serviceEndpoint);
    }
    function openSettings(...titles) {
        run('TT_SETTINGS_SHOW');
        for (const title of titles) press(title);
    }
    const openUpdateSettings = () => openSettings(en.settings.options.updater.label);
    const saved = () => JSON.parse(localStorage['ytaf-configuration']);
    async function startup() {
        t.mock.timers.tick(2500);
        await setImmediate();
    }
    return {
        window, popups, signals, downloads, request, saved, run, startup,
        panel, buttons, expectButton, press, openSettings, openUpdateSettings
    };
}

test('the settings menu starts with the saved ad switch and ends with updates and restart', t => {
    const tv = startTV(t, { enableAdBlock: false, apkUpdateChannel: 'dev' });
    tv.openSettings();
    const header = tv.panel().header.overlayPanelHeaderRenderer;
    assert.equal(header.title.simpleText, 'TizenTube Cobalt Enhanced');
    assert.equal(header.subtitle, undefined);

    const options = en.settings.options;
    assert.deepEqual(Array.from(tv.buttons(), button => button.compactLinkRenderer.title.simpleText), [
        options.adBlock, options.sponsorblock.label, options.dearrow.label, options.ryd.label,
        options.aiChannelFilter.label, options.misc.label,
        options.subtitles.label, options.videoPlayer.label, options.uiSettings.label, options.updater.label,
        options.restart.title
    ]);
    const adSwitch = () => tv.buttons()[0].compactLinkRenderer.secondaryIcon.iconType;
    assert.equal(adSwitch(), 'CHECK_BOX_OUTLINE_BLANK');
    tv.press(tv.buttons()[0]);
    assert.equal(tv.saved().enableAdBlock, true);
    assert.equal(tv.saved().apkUpdateChannel, 'dev');
    assert.equal(adSwitch(), 'CHECK_BOX');
    assert.equal(tv.panel().content.overlayPanelItemListRenderer.selectedIndex, 0);
    tv.press(tv.buttons()[1]);
    assert.equal(tv.popups.at(-1).uniqueId, 'tt-sponsorblock-settings');
});

test('each section repeats its menu label as its only heading', t => {
    const tv = startTV(t);
    tv.openSettings();
    const menu = tv.buttons();
    const { sponsorblock, dearrow, ryd, aiChannelFilter, misc, subtitles, videoPlayer, uiSettings, updater } = en.settings.options;
    const sections = [sponsorblock, dearrow, ryd, aiChannelFilter, misc, subtitles, videoPlayer, uiSettings, updater];
    for (const [index, section] of sections.entries()) {
        tv.press(menu[index + 1]);
        const header = tv.panel().header.overlayPanelHeaderRenderer;
        assert.equal(header.title.simpleText, section.label);
        assert.equal(header.subtitle, undefined, section.label);
    }
});

test('Hide Super Thanks and Hide Ask start unchecked and toggle independently', t => {
    const tv = startTV(t);
    const player = en.settings.options.videoPlayer;
    const open = () => tv.openSettings(player.label, player.options.patching.title);
    open();
    const thanks = 'Hide Super Thanks Button';
    const ask = 'Hide Ask Button';
    const icon = title => tv.expectButton(title).compactLinkRenderer.secondaryIcon.iconType;
    assert.equal(icon(thanks), 'CHECK_BOX_OUTLINE_BLANK');
    assert.equal(icon(ask), 'CHECK_BOX_OUTLINE_BLANK');
    tv.press(thanks);
    assert.equal(tv.saved().hideSuperThanksButton, true);
    assert.equal(tv.saved().hideAIAskButton, false);
    assert.equal(icon(thanks), 'CHECK_BOX');
    tv.press(ask);
    assert.equal(tv.saved().hideAIAskButton, true);
    tv.press(thanks);
    open();
    assert.equal(icon(thanks), 'CHECK_BOX_OUTLINE_BLANK');
    assert.equal(icon(ask), 'CHECK_BOX');
});

test('Return YouTube Dislike has two opt-in display settings and remembers the selection', t => {
    const tv = startTV(t);
    tv.openSettings('Return YouTube Dislike');
    const icons = () => Array.from(tv.buttons(), button => button.compactLinkRenderer.secondaryIcon.iconType);
    assert.deepEqual(icons(), ['CHECK_BOX_OUTLINE_BLANK', 'CHECK_BOX_OUTLINE_BLANK']);
    assert.match(tv.buttons()[0].compactLinkRenderer.subtitle.simpleText, /video ID/);
    tv.press(tv.buttons()[1]);
    assert.equal(tv.saved().fullDislikeCount, true);
    assert.equal(tv.saved().enableReturnYouTubeDislike, false);
    assert.equal(tv.panel().content.overlayPanelItemListRenderer.selectedIndex, 1);
    tv.press(tv.buttons()[0]);
    assert.equal(tv.saved().enableReturnYouTubeDislike, true);
    tv.openSettings('Return YouTube Dislike');
    assert.deepEqual(icons(), ['CHECK_BOX', 'CHECK_BOX']);
});

test('AiSList starts off and lets viewers choose scope, refresh lists and remove an exception', async t => {
    const tv = startTV(t, { aiAllowedUploaders: [{ key: '@example', label: 'Example' }] });
    tv.request.mock.mockImplementation(async url =>
        new Response(url.includes('channelids') ? 'UC' + 'a'.repeat(22) : '@example'));
    tv.openSettings('AiSList');
    const labels = en.settings.options.aiChannelFilter;
    assert.equal(tv.expectButton(labels.enable).compactLinkRenderer.secondaryIcon.iconType, 'CHECK_BOX_OUTLINE_BLANK');
    tv.press(labels.warnlist);
    tv.press(labels.home);
    tv.press(labels.locations);
    tv.press(labels.search);
    assert.equal(tv.saved().aiChannelWarnSearch, false);
    assert.equal(tv.saved().aiChannelHome, false);
    assert.equal(tv.request.mock.callCount(), 0);
    tv.openSettings('AiSList');
    tv.press(labels.enable);
    await setImmediate();
    assert.equal(tv.request.mock.callCount(), 4);
    assert.equal(tv.saved().enableAiChannelFilter, true);
    tv.press(labels.lists);
    tv.expectButton(labels.ready);
    tv.press(labels.refresh);
    await setImmediate();
    assert.equal(tv.request.mock.callCount(), 8);
    tv.expectButton(labels.ready);
    assert.equal(tv.panel().content.overlayPanelItemListRenderer.selectedIndex, 1);
    tv.openSettings('AiSList', labels.exceptions);
    tv.press(tv.buttons()[0]);
    assert.deepEqual(tv.saved().aiAllowedUploaders, []);
    tv.expectButton(labels.empty);
});

test('restart defaults to Back and only reloads the app after confirmation, keeping saved settings', t => {
    const tv = startTV(t, { enableLongPress: false });
    const saved = tv.saved();
    tv.openSettings();
    const restart = tv.buttons().at(-1);
    assert.equal(restart.compactLinkRenderer.title.simpleText, 'Restart');
    tv.press(restart);
    assert.equal(tv.panel().content.overlayPanelItemListRenderer.selectedIndex, 0);
    const [back, confirm] = tv.buttons();
    assert.equal(back.compactLinkRenderer.title.simpleText, en.common.back);
    assert.equal(confirm.compactLinkRenderer.title.simpleText, 'Restart');
    tv.press(back);
    assert.deepEqual(tv.signals, ['POPUP_BACK']);
    tv.press(restart);
    tv.press(tv.buttons()[1]);
    assert.deepEqual(tv.signals, ['POPUP_BACK', 'RELOAD_PAGE']);
    assert.deepEqual(tv.saved(), saved);
});

test('an old APK with no TCE installer never checks for updates', async t => {
    const tv = startTV(t);
    delete tv.window.TceUpdater;
    tv.openSettings();
    assert.equal(tv.buttons().length, 10);
    assert.equal(tv.buttons().at(-1).compactLinkRenderer.title.simpleText, en.settings.options.restart.title);
    await tv.startup();
    tv.run('CHECK_FOR_UPDATES');
    assert.equal(tv.request.mock.callCount(), 0);
});

test('startup checks only for stable releases by default and waits for confirmation', async t => {
    const tv = startTV(t);
    await tv.startup();
    assert.equal(tv.popups.at(-1).uniqueId, 'tt-update-modal');
    assert.equal(tv.panel().header.overlayPanelHeaderRenderer.subtitle.simpleText, 'v1.9.0 → v1.10.0');
    assert.deepEqual(tv.downloads, []);
    tv.press(tv.buttons()[0]);
    assert.deepEqual(tv.downloads, [['1.10.0', 41, hash]]);
});

test('disabled startup checks make no request even on the first launch', async t => {
    const tv = startTV(t, { enableUpdater: false });
    await tv.startup();
    assert.equal(tv.request.mock.callCount(), 0);
    assert.equal(tv.popups.length, 0);
});

test('manual check works when automatic checks are off and does not repeat at startup', async t => {
    const tv = startTV(t, { enableUpdater: false });
    tv.run('CHECK_FOR_UPDATES');
    await setImmediate();
    assert.equal(tv.popups.at(-1).uniqueId, 'tt-update-modal');
    tv.openUpdateSettings();
    tv.press(tv.buttons()[1]);
    assert.equal(tv.saved().enableUpdater, true);
    await tv.startup();
    assert.equal(tv.request.mock.callCount(), 1);
});

test('remind later pauses startup checks for 24 hours', async t => {
    const tv = startTV(t);
    await tv.startup();
    const tomorrow = Math.floor(Date.now() / 1000) + 86400;
    tv.press(tv.buttons()[1]);
    assert.ok(Math.abs(tv.saved().dontCheckUpdateUntil - tomorrow) <= 1);
});

test('a saved delay blocks automatic checks but permits manual checks', async t => {
    const tv = startTV(t, { dontCheckUpdateUntil: Math.floor(Date.now() / 1000) + 3600 });
    await tv.startup();
    assert.equal(tv.request.mock.callCount(), 0);
    tv.run('CHECK_FOR_UPDATES');
    await setImmediate();
    assert.equal(tv.popups.at(-1).uniqueId, 'tt-update-modal');
});

test('switching channels saves the choice, clears the delay and discards an in-flight result', async t => {
    const tv = startTV(t, { dontCheckUpdateUntil: 123 });
    tv.openUpdateSettings();
    const previewSwitch = () => tv.buttons()[2].compactLinkRenderer;
    assert.equal(tv.buttons().length, 3);
    assert.equal(previewSwitch().title.simpleText, en.settings.options.updater.options.dev);
    assert.equal(previewSwitch().subtitle, undefined);
    assert.equal(previewSwitch().secondaryIcon.iconType, 'CHECK_BOX_OUTLINE_BLANK');
    tv.press(tv.buttons()[2]);
    assert.equal(tv.saved().apkUpdateChannel, 'dev');
    assert.equal(tv.saved().dontCheckUpdateUntil, 0);
    assert.equal(previewSwitch().subtitle, undefined);
    assert.equal(previewSwitch().secondaryIcon.iconType, 'CHECK_BOX');
    tv.run('CHECK_FOR_UPDATES');
    tv.press(tv.buttons()[2]);
    assert.equal(tv.saved().apkUpdateChannel, 'main');
    assert.equal(previewSwitch().secondaryIcon.iconType, 'CHECK_BOX_OUTLINE_BLANK');
    await setImmediate();
    assert.ok(!tv.popups.some(popup => popup.uniqueId === 'tt-update-modal'));
});

test('playback controls open the TCE speed menu and insert picture-in-picture only when supported', t => {
    const tv = startTV(t);
    const openMenu = () => {
        tv.openSettings();
        const popup = tv.popups.at(-1);
        popup.uniqueId = 'playback-settings';
        tv.buttons()[0].compactLinkRenderer.icon.iconType = 'SPEEDOMETER';
        tv.window._yttv.test.instance.resolveCommand({ openPopupAction: popup });
        const first = tv.buttons()[0].compactLinkRenderer;
        assert.equal(first.serviceEndpoint.signalAction.customAction.action, 'TT_SPEED_SETTINGS_SHOW');
        return Array.from(tv.buttons().slice(2, 6), button =>
            button.compactLinkRenderer.serviceEndpoint.commandExecutorCommand.commands[0].customAction?.action);
    };

    assert.deepEqual(openMenu().slice(0, 3), ['ENTER_MP', 'SCREEN_OFF', 'SHARE']);
    tv.window.h5vcc.tizentube.HasSystemFeature = () => true;
    assert.deepEqual(openMenu(), ['ENTER_MP', 'ENTER_PIP', 'SCREEN_OFF', 'SHARE']);
});

test('video feedback shows selectable reasons and channel feedback sends only its own token', async t => {
    const tv = startTV(t);
    const feedback = feedbackToken => ({ feedbackEndpoint: { feedbackToken } });
    const listItems = [
        { listItemViewModel: { onTap: { innertubeCommand: feedback('video') } } },
        { listItemViewModel: { onTap: { innertubeCommand: { openPopupAction: { popup: feedback('channel') } } } } }
    ];
    const panel = { content: { engagementPanelSectionListRenderer: { content: { listViewModel: { listItems } } } } };
    const reasons = [
        { dismissalReasonTextRenderer: { text: { simpleText: 'Already watched' }, feedback: feedback('watched') } },
        { title: { runs: [{ text: 'Other' }] }, token: 'other' },
        { dismissalReasonTextRenderer: { text: { simpleText: 'No token' } } }
    ];
    const reply = { feedbackResponses: [{ followUpDialog: { dismissalFollowUpRenderer: { reasons } } }] };
    const sent = [];
    const client = { fetch({ path, payload }) {
        if (path === '/youtubei/v1/get_panel') return { subscribe: next => next(panel) };
        sent.push(...payload.feedbackTokens);
        return { subscribe: next => next(reply) };
    } };
    tv.window._yttv.services = { mappings: true, get: () => client };
    const select = async action => {
        const customAction = { action, parameters: { panelId: 'PAcontext_menu', params: 'video-params' } };
        tv.window._yttv.test.instance.resolveCommand({ playlistEditEndpoint: { customAction } });
        await setImmediate();
    };
    await select('DONT_RECOMMEND_CHANNEL');
    assert.deepEqual(sent, ['channel']);
    assert.equal(tv.popups.length, 0);
    await select('NOT_INTERESTED');
    assert.deepEqual(Array.from(tv.buttons(), b => b.compactLinkRenderer.title.simpleText), ['Already watched', 'Other']);
    tv.press(tv.buttons()[0]);
    await setImmediate();
    assert.deepEqual(sent, ['channel', 'video', 'watched']);

    // Signed-out panels can offer playback and navigation without any feedback tokens.
    listItems.length = 0;
    await select('NOT_INTERESTED');
    assert.deepEqual(sent, ['channel', 'video', 'watched']);
    const toast = tv.popups.at(-1).popup.overlayToastRenderer;
    assert.equal(toast.subtitle.simpleText, en.toasts.feedbackUnavailable);
});

test('manual SponsorBlock categories keep focus on toggle and retain selections after reopening', t => {
    const tv = startTV(t, { sponsorBlockManualSkips: ['intro', 'outro'] });
    function openManualSkips() {
        const sponsorBlock = en.settings.options.sponsorblock;
        tv.openSettings(sponsorBlock.label, sponsorBlock.options.manualSkip);
        assert.equal(tv.popups.at(-1).uniqueId, 'tt-sponsorblock-manual-segment-skip');
    }

    openManualSkips();
    tv.press(tv.buttons()[1]);
    assert.deepEqual(tv.saved().sponsorBlockManualSkips, ['outro']);
    assert.equal(tv.panel().content.overlayPanelItemListRenderer.selectedIndex, 1);

    tv.press(tv.buttons()[0]);
    openManualSkips();
    const icons = Array.from(tv.buttons(), button => button.compactLinkRenderer.secondaryIcon.iconType);
    assert.deepEqual(icons.slice(0, 3), ['CHECK_BOX', 'CHECK_BOX_OUTLINE_BLANK', 'CHECK_BOX']);
    assert.deepEqual(tv.saved().sponsorBlockManualSkips, ['outro', 'sponsor']);
});

function checkedRadioLabels(tv) {
    return Array.from(tv.buttons(), button => button.compactLinkRenderer)
        .filter(item => item.secondaryIcon.iconType === 'RADIO_BUTTON_CHECKED')
        .map(item => item.title.simpleText);
}

test('the seek menu saves seconds as numbers and keeps the check mark when reopened', t => {
    const tv = startTV(t);
    const player = en.settings.options.videoPlayer;
    const open = () => tv.openSettings(player.label, player.options.seekInterval.title);
    const focus = () => tv.panel().content.overlayPanelItemListRenderer.selectedIndex;

    open();
    assert.deepEqual(checkedRadioLabels(tv), ['10 seconds']);
    for (const [seconds, index] of [[5, 0], [15, 2]]) {
        const label = `${seconds} seconds`;
        tv.press(label);
        assert.equal(tv.saved().seekInterval, seconds);
        assert.equal(focus(), index);
        assert.deepEqual(checkedRadioLabels(tv), [label]);
        open();
        assert.equal(focus(), 0);
        assert.deepEqual(checkedRadioLabels(tv), [label]);
    }
});

for (const [section, menu, initial, alternative] of [
    ['uiSettings', 'launchToOnStartup', 'Home', 'Subscriptions'],
    ['videoPlayer', 'preferredVideoCodec', 'Any', 'VP9']
]) {
    test(`${menu} shows its default and keeps only the chosen option checked`, t => {
        const tv = startTV(t);
        const labels = en.settings.options[section];
        const open = () => tv.openSettings(labels.label, labels.options[menu].title);

        open();
        assert.deepEqual(checkedRadioLabels(tv), [initial]);
        assert.equal(tv.saved()[menu], undefined);
        tv.press(alternative);
        assert.deepEqual(checkedRadioLabels(tv), [alternative]);
        open();
        assert.deepEqual(checkedRadioLabels(tv), [alternative]);
        tv.press(initial);
        assert.deepEqual(checkedRadioLabels(tv), [initial]);
    });
}

test('nested TV settings retain radio choices alongside the update switches', t => {
    const tv = startTV(t, { preferredVideoQuality: 'auto' });
    const options = [
        { key: 'preferredVideoQuality', name: 'Auto', value: 'auto' },
        { key: 'preferredVideoQuality', name: 'HD', value: 'hd' }
    ];
    tv.run('OPTIONS_SHOW', { options: [{ name: 'Video', value: null, options }] });
    const icon = index => tv.buttons()[index].compactLinkRenderer.secondaryIcon.iconType;
    assert.equal(icon(0), 'CHEVRON_RIGHT');
    tv.press(tv.buttons()[0]);
    assert.equal(icon(0), 'RADIO_BUTTON_CHECKED');
    assert.equal(icon(1), 'RADIO_BUTTON_UNCHECKED');
    tv.press(tv.buttons()[1]);
    assert.equal(tv.saved().preferredVideoQuality, 'hd');
    assert.equal(icon(0), 'RADIO_BUTTON_UNCHECKED');
    assert.equal(icon(1), 'RADIO_BUTTON_CHECKED');
});

test('only the selected preview can be downloaded and only once', async t => {
    const tv = startTV(t, { apkUpdateChannel: 'dev' });
    await tv.startup();
    assert.equal(tv.panel().header.overlayPanelHeaderRenderer.subtitle.simpleText, 'v1.9.0 → v1.11.0-dev.10');
    tv.run('UPDATE_DOWNLOAD', 'https://example.org/bad.apk');
    assert.deepEqual(tv.downloads, []);
    const download = tv.buttons()[0];
    tv.press(download);
    tv.press(download);
    assert.deepEqual(tv.downloads, [['1.11.0-dev.10', 43, hash]]);
});

test('manual checks show a single up-to-date message when no update is available', async t => {
    const tv = startTV(t);
    tv.request.mock.mockImplementation(async () => Response.json([]));
    tv.run('CHECK_FOR_UPDATES');
    await setImmediate();
    const toast = tv.popups.at(-1).popup.overlayToastRenderer;
    assert.equal(toast.title.simpleText, 'Your version is up to date');
    assert.equal(toast.subtitle, undefined);
});

test('manual checks cancel the request and report a timeout', async t => {
    const tv = startTV(t);
    tv.request.mock.mockImplementation(() => new Promise(() => {}));
    tv.run('CHECK_FOR_UPDATES');
    const signal = tv.request.mock.calls[0].arguments[1].signal;
    t.mock.timers.tick(15000);
    await setImmediate();
    assert.equal(tv.popups.at(-1).popup.overlayToastRenderer.title.simpleText, en.settings.options.updater.checkFailed.title);
    assert.ok(signal.aborted);
});
