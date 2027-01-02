// SPDX-License-Identifier: GPL-3.0-only

import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { createInstance } from 'i18next';
import { en, startTV } from './helpers/tvCommands.mjs';
import { startResponses } from './helpers/youtubeResponses.mjs';

test('the settings menu starts with the saved ad switch and ends with updates and restart', t => {
    const tv = startTV(t, { enableAdBlock: false, apkUpdateChannel: 'dev' });
    tv.openSettings();
    const header = tv.panel().header.overlayPanelHeaderRenderer;
    assert.equal(header.title.simpleText, 'TizenTube Cobalt Enhanced');
    assert.equal(header.subtitle, undefined);

    const options = en.settings.options;
    assert.deepEqual(Array.from(tv.buttons(), button => button.compactLinkRenderer.title.simpleText), [
        options.adBlock, options.feed.title, 'Player', 'Subtitles',
        'SponsorBlock', 'DeArrow', options.ryd.title, 'General',
        'Appearance', options.navigation.title, options.updater.label,
        options.restart.title
    ]);
    const adSwitch = () => tv.buttons()[0].compactLinkRenderer.secondaryIcon.iconType;
    assert.equal(adSwitch(), 'CHECK_BOX_OUTLINE_BLANK');
    tv.press(tv.buttons()[0]);
    assert.equal(tv.saved().enableAdBlock, true);
    assert.equal(tv.saved().apkUpdateChannel, 'dev');
    assert.equal(adSwitch(), 'CHECK_BOX');
    assert.equal(tv.panel().content.overlayPanelItemListRenderer.selectedIndex, 0);
    tv.press(options.sponsorblock.title);
    assert.equal(tv.popups.at(-1).uniqueId, 'tt-sponsorblock-settings');
});

test('each section repeats its menu label and only the relevant sections include a heading note', t => {
    const tv = startTV(t);
    tv.openSettings();
    const menu = tv.buttons();
    const { dearrow, ryd } = en.settings.options;
    for (const { compactLinkRenderer: row } of menu.slice(1, -1)) {
        tv.press({ compactLinkRenderer: row });
        const header = tv.panel().header.overlayPanelHeaderRenderer;
        const name = row.title.simpleText;
        const notes = { [dearrow.title]: dearrow.options.description, [ryd.title]: ryd.options.estimate };
        assert.equal(header.title.simpleText, name);
        assert.equal(header.subtitle?.simpleText, notes[name]);
    }
});

test('turning off button customization keeps the gear menu and remembers hidden controls', t => {
    const tv = startTV(t);
    const titles = () => Array.from(tv.buttons(), button => button.compactLinkRenderer.title.simpleText);
    tv.openSettings('Player', 'Player buttons');
    assert.deepEqual(titles(), ['Customize buttons', 'Gear menu']);
    tv.press('Customize buttons');
    tv.expectButton('Mini player button');
    tv.expectButton('Buttons to hide');
    tv.press('Playback speed');
    tv.press('Customize buttons');
    assert.deepEqual(titles(), ['Customize buttons', 'Gear menu']);
    tv.openSettings('Player', 'Player buttons', 'Customize buttons');
    assert.equal(tv.expectButton('Playback speed').compactLinkRenderer.secondaryIcon.iconType, 'CHECK_BOX');
});

test('Hide Previous and Next starts unchecked and saves the switch when the menu reopens', t => {
    const tv = startTV(t, { enablePatchingVideoPlayer: true, enablePreviousNextButtons: true });
    const player = en.settings.options.videoPlayer;
    const open = () => tv.openSettings(player.title, player.options.patching.title, player.options.patching.hide);
    const title = 'Previous and next';
    const icon = () => tv.expectButton(title).compactLinkRenderer.secondaryIcon.iconType;
    open();
    assert.equal(icon(), 'CHECK_BOX_OUTLINE_BLANK');
    tv.press(title);
    assert.equal(tv.saved().hidePreviousNextButtons, true);
    open();
    assert.equal(icon(), 'CHECK_BOX');
    tv.press(title);
    assert.equal(tv.saved().hidePreviousNextButtons, false);
    assert.equal(icon(), 'CHECK_BOX_OUTLINE_BLANK');
});

test('Super Thanks, Ask AI and Remix start unchecked and toggle independently', t => {
    const tv = startTV(t, { enablePatchingVideoPlayer: true });
    const player = en.settings.options.videoPlayer;
    const open = () => tv.openSettings(player.title, player.options.patching.title, player.options.patching.hide);
    open();
    const thanks = 'Super Thanks';
    const ask = 'Ask AI';
    const remix = 'Remix';
    const icon = title => tv.expectButton(title).compactLinkRenderer.secondaryIcon.iconType;
    assert.equal(icon(thanks), 'CHECK_BOX_OUTLINE_BLANK');
    assert.equal(icon(ask), 'CHECK_BOX_OUTLINE_BLANK');
    assert.equal(icon(remix), 'CHECK_BOX_OUTLINE_BLANK');
    tv.press(thanks);
    assert.equal(tv.saved().hideSuperThanksButton, true);
    assert.equal(tv.saved().hideAIAskButton, false);
    assert.equal(icon(thanks), 'CHECK_BOX');
    tv.press(ask);
    assert.equal(tv.saved().hideAIAskButton, true);
    assert.equal(tv.saved().hideRemixButton, false);
    tv.press(remix);
    assert.equal(tv.saved().hideRemixButton, true);
    tv.press(thanks);
    open();
    assert.equal(icon(thanks), 'CHECK_BOX_OUTLINE_BLANK');
    assert.equal(icon(ask), 'CHECK_BOX');
    assert.equal(icon(remix), 'CHECK_BOX');
    tv.press(remix);
    assert.equal(tv.saved().hideRemixButton, false);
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
    const labels = en.settings.options.aiChannelFilter;
    tv.openSettings('Feed');
    assert.equal(tv.expectButton(labels.title).compactLinkRenderer.subtitle?.simpleText, labels.description);
    tv.press(labels.title);
    assert.equal(tv.expectButton(labels.enable).compactLinkRenderer.secondaryIcon.iconType, 'CHECK_BOX_OUTLINE_BLANK');
    assert.equal(tv.expectButton(labels.home).compactLinkRenderer.subtitle, undefined);
    tv.press(labels.home);
    tv.press(labels.locations);
    tv.press(labels.warnlist);
    tv.press(labels.search);
    assert.equal(tv.saved().aiChannelWarnSearch, false);
    assert.equal(tv.saved().aiChannelHome, false);
    assert.equal(tv.request.mock.callCount(), 0);
    tv.openSettings('Feed', 'AI channel filter');
    assert.equal(tv.expectButton(labels.enable).compactLinkRenderer.subtitle?.simpleText, labels.privacy);
    assert.equal(tv.panel().header.overlayPanelHeaderRenderer.subtitle.simpleText, labels.reopen);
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
    tv.openSettings('Feed', 'AI channel filter', labels.exceptions);
    tv.press(tv.buttons()[0]);
    assert.deepEqual(tv.saved().aiAllowedUploaders, []);
    tv.expectButton(labels.empty);
});

test('restart defaults to Cancel and waits for cache removal before reloading, keeping saved settings', async t => {
    const tv = startTV(t, { enablePreviews: true });
    const removal = Promise.withResolvers();
    const clearCache = t.mock.fn(() => removal.promise);
    tv.window.h5vcc.tizentube.ClearCache = clearCache;
    const saved = tv.saved();
    tv.openSettings();
    const restart = tv.buttons().at(-1);
    assert.equal(restart.compactLinkRenderer.title.simpleText, 'Restart');
    tv.press(restart);
    assert.equal(tv.panel().content.overlayPanelItemListRenderer.selectedIndex, 0);
    const [back, confirm] = tv.buttons();
    assert.equal(tv.panel().header.overlayPanelHeaderRenderer.subtitle, undefined);
    assert.equal(tv.panel().header.overlayPanelHeaderRenderer.title.simpleText, 'Restart the app?');
    assert.equal(back.compactLinkRenderer.title.simpleText, en.common.cancel);
    assert.equal(confirm.compactLinkRenderer.title.simpleText, 'Restart');
    tv.press(back);
    assert.deepEqual(tv.signals, ['POPUP_BACK']);
    assert.equal(clearCache.mock.callCount(), 0);
    tv.press(restart);
    tv.press(tv.buttons()[1]);
    tv.press(tv.buttons()[1]);
    assert.equal(clearCache.mock.callCount(), 1);
    assert.deepEqual(tv.signals, ['POPUP_BACK']);
    removal.resolve();
    await setImmediate();
    assert.deepEqual(tv.signals, ['POPUP_BACK', 'RELOAD_PAGE']);
    assert.deepEqual(tv.saved(), saved);
});

test('restart still reloads on an older APK without cache removal', t => {
    const tv = startTV(t);
    tv.openSettings('Restart');
    tv.press('Restart');
    assert.deepEqual(tv.signals, ['RELOAD_PAGE']);
});

test('restart still reloads if the cache bridge fails', async t => {
    const tv = startTV(t);
    tv.window.h5vcc.tizentube.ClearCache = async () => { throw new Error('Disconnected'); };
    tv.openSettings('Restart');
    tv.press('Restart');
    await setImmediate();
    assert.deepEqual(tv.signals, ['RELOAD_PAGE']);
});

test('a stalled cache removal cannot block restart or cause a second reload when it finishes', async t => {
    const tv = startTV(t);
    const removal = Promise.withResolvers();
    tv.window.h5vcc.tizentube.ClearCache = () => removal.promise;
    tv.openSettings('Restart');
    tv.press('Restart');
    t.mock.timers.tick(10000);
    await setImmediate();
    assert.deepEqual(tv.signals, ['RELOAD_PAGE']);
    removal.resolve();
    await setImmediate();
    assert.deepEqual(tv.signals, ['RELOAD_PAGE']);
});

test('clock examples use the same localized time as the on-screen clock', t => {
    const tv = startTV(t);
    tv.window.yt = { config_: { HL: 'ja' } };
    tv.openSettings('Appearance', 'Clock');
    const hint = title => tv.expectButton(title).compactLinkRenderer.subtitle.simpleText;
    assert.equal(hint('12-hour clock'), '14:05 → 午後02:05');
    assert.equal(hint('Show seconds'), '14:05 → 14:05:30');
});

test('turning off Hide in player brings back the clock while the player is still open', async t => {
    t.mock.timers.enable({ apis: ['setInterval'] });
    const element = () => ({ style: {}, appendChild(child) { this.child = child; } });
    const player = { getAttribute: name => name === 'hybridnavfocusable' ? 'true' : null };
    const settings = { enableClock: true, clockHideWhenVideoPlaying: true, isClock12HourFormat: false, clockShowSeconds: false };
    globalThis.window = { localStorage: { 'ytaf-configuration': JSON.stringify(settings) } };
    globalThis.document = {
        body: element(), createElement: element, getElementById() {},
        querySelector: selector => selector === 'ytlr-watch-default' ? player : null
    };
    t.after(() => { delete globalThis.window; delete globalThis.document; });

    const { configWrite } = await import('../config.js');
    await import('../ui/clock.js');
    const clock = document.body.child.child;
    assert.equal(clock.style.display, 'none');
    configWrite('clockHideWhenVideoPlaying', false);
    t.mock.timers.tick(1000);
    assert.notEqual(clock.style.display, 'none');
});

function startSpeedMenu(t, video, settings) {
    const document = new EventTarget();
    let current = video;
    document.querySelector = selector => selector === 'video' ? current : null;
    const tv = startTV(t, settings, document);
    function canPlay(target = current) {
        target.dispatchEvent(new Event('canplay'));
        // Node's EventTarget has no DOM tree to forward the capture phase.
        document.dispatchEvent(Object.defineProperty(new Event('canplay'), 'target', { value: target }));
    }
    const open = () => {
        tv.run('TT_SPEED_SETTINGS_SHOW');
        const list = tv.panel().content.overlayPanelItemListRenderer;
        return list.items[list.selectedIndex].compactLinkRenderer.title.simpleText;
    };
    return { ...tv, canPlay, open, replaceVideo(next) { current = next; } };
}

test('saved speed applies to an already playable video and follows its replacement', t => {
    const first = Object.assign(new EventTarget(), { readyState: 4, playbackRate: 1 });
    const tv = startSpeedMenu(t, first, { videoSpeed: 1.5 });
    assert.equal(first.playbackRate, 1.5);
    const next = Object.assign(new EventTarget(), { playbackRate: 1 });
    tv.replaceVideo(next);
    first.playbackRate = 1;
    tv.canPlay(first);
    assert.equal(first.playbackRate, 1);
    assert.equal(next.playbackRate, 1);
    tv.canPlay();
    assert.equal(next.playbackRate, 1.5);
});

test('the blue key remembers speed independently of button visibility and respects later YouTube choices', t => {
    const video = Object.assign(new EventTarget(), { playbackRate: 1.25 });
    const tv = startSpeedMenu(t, video, { speedSettingsIncrement: 0.5 });
    const { canPlay, open } = tv;
    canPlay();
    assert.equal(video.playbackRate, 1.25);
    assert.equal(open(), '1.25x');
    tv.press('2x');
    assert.equal(video.playbackRate, 2);
    video.playbackRate = 1;
    canPlay();
    assert.equal(video.playbackRate, 2);
    assert.equal(open(), '2x');

    tv.window._yttv.test.instance.resolveCommand({ setClientSettingEndpoint: {
        settingDatas: [{ clientSettingEnum: { item: 'PLAYBACK_SPEED' }, intValue: '1.25' }]
    } });
    video.playbackRate = 1.25;
    canPlay();
    assert.equal(video.playbackRate, 1.25);
    assert.equal(open(), '1.25x');
    video.playbackRate = 1;
    canPlay();
    assert.equal(video.playbackRate, 1);
});

test('normal speed remains available once even when the chosen step skips it', t => {
    const video = Object.assign(new EventTarget(), { playbackRate: 1 });
    const tv = startSpeedMenu(t, video, { speedSettingsIncrement: 0.3 });
    assert.equal(tv.open(), '1x');
    tv.press('1.5x');
    assert.equal(tv.open(), '1.5x');
    assert.equal(tv.buttons().filter(item => item.compactLinkRenderer.title.simpleText === '1x').length, 1);
    tv.press('1x');
    assert.equal(video.playbackRate, 1);
    assert.equal(tv.open(), '1x');
    assert.equal(tv.buttons().filter(item => item.compactLinkRenderer.title.simpleText === '1x').length, 1);
});

test('unsupported speeds are not offered, saved or restored on playback', t => {
    const video = new EventTarget();
    let rate = 1;
    const attempts = [];
    Object.defineProperty(video, 'playbackRate', {
        get: () => rate,
        set(value) {
            attempts.push(value);
            if (value === 0.15) throw new DOMException('Unsupported rate', 'NotSupportedError');
            rate = value;
        }
    });
    const tv = startSpeedMenu(t, video, { videoSpeed: 0.05, speedSettingsIncrement: 0.05 });
    tv.canPlay();
    assert.deepEqual(attempts, []);
    assert.equal(tv.open(), '1x');
    assert.equal(tv.buttons()[0].compactLinkRenderer.title.simpleText, '0.1x');
    tv.press('0.1x');
    assert.equal(tv.saved().videoSpeed, 0.1);
    tv.open();
    tv.press('0.15x');
    assert.equal(tv.saved().videoSpeed, 0.1);
    assert.equal(tv.open(), '0.1x');
    tv.run('SET_PLAYER_SPEED', 0.05);
    assert.deepEqual(attempts, [0.1, 0.15]);
});

test('the native speed label and check mark follow blue-key choices without changing the native commands', t => {
    const video = { playbackRate: 1 };
    const tv = startTV(t, {}, { querySelector: selector => selector === 'video' ? video : null });
    const open = (uniqueId, items) => {
        const overlayPanelItemListRenderer = { items, selectedIndex: 0 };
        const actionPanel = { overlayPanelRenderer: { content: { overlayPanelItemListRenderer } } };
        const popup = { overlaySectionRenderer: { overlay: { overlayTwoPanelRenderer: { actionPanel } } } };
        tv.window._yttv.test.instance.resolveCommand({ openPopupAction: { uniqueId, popup } });
        return tv.panel().content.overlayPanelItemListRenderer;
    };
    const speed = { compactLinkRenderer: { icon: { iconType: 'SPEEDOMETER' }, subtitle: { simpleText: 'Normal' } } };
    const choices = [1, 2].map(rate => ({ compactLinkRenderer: {
        secondaryIcon: { iconType: rate === 1 ? 'CHECK' : 'RADIO_BUTTON_UNCHECKED' },
        serviceEndpoint: { commandExecutorCommand: { commands: [{ setClientSettingEndpoint: {
            settingDatas: [{ clientSettingEnum: { item: 'PLAYBACK_SPEED' }, intValue: String(rate) }]
        } }] } }
    } }));
    const title = () => open('playback-settings', [speed]).items[0].compactLinkRenderer.subtitle.simpleText;
    assert.equal(title(), 'Normal');
    tv.run('TT_SPEED_SETTINGS_SHOW');
    tv.press('2x');
    assert.equal(title(), '2×');
    const menu = open('playback-speed', choices);
    assert.equal(menu.selectedIndex, 1);
    assert.equal(menu.items[1].compactLinkRenderer.secondaryIcon.iconType, 'CHECK');
    assert.equal(menu.items[0].compactLinkRenderer.secondaryIcon.iconType, 'RADIO_BUTTON_UNCHECKED');
    assert.equal(choices[0].compactLinkRenderer.secondaryIcon.iconType, 'CHECK');
    tv.run('TT_SPEED_SETTINGS_SHOW');
    tv.press('2.25x');
    assert.equal(title(), '2.25×');
    assert.ok(open('playback-speed', choices).items.every(item => item.compactLinkRenderer.secondaryIcon.iconType !== 'CHECK'));
    tv.press(choices[0]);
    assert.equal(title(), 'Normal');
});

test('gear actions stay opt-in, keep the speed label current and respect Android PiP support', t => {
    const video = { playbackRate: 1.5 };
    const document = new EventTarget();
    document.querySelector = selector => selector === 'video' ? video : null;
    const tv = startTV(t, {}, document);
    const gear = () => tv.openSettings('Player', 'Player buttons', 'Gear menu');
    const original = { compactLinkRenderer: {
        icon: { iconType: 'SPEEDOMETER' }, subtitle: { simpleText: 'Normal' }, serviceEndpoint: { native: true }
    } };
    const items = [structuredClone(original), { compactLinkRenderer: { title: { simpleText: 'Next' } } }];
    const overlayPanelRenderer = { content: { overlayPanelItemListRenderer: { items } } };
    const overlay = { overlayTwoPanelRenderer: { actionPanel: { overlayPanelRenderer } } };
    function openPlayback() {
        tv.window._yttv.test.instance.resolveCommand({ openPopupAction: {
            uniqueId: 'playback-settings', popup: { overlaySectionRenderer: { overlay } }
        } });
        return Array.from(tv.buttons().slice(2), item =>
            item.compactLinkRenderer.serviceEndpoint.commandExecutorCommand.commands[0].customAction.action);
    }
    assert.deepEqual(openPlayback(), []);
    assert.deepEqual(tv.buttons()[0], original);
    gear();
    assert.equal(tv.buttons().length, 4);
    tv.press('Share');
    assert.deepEqual(openPlayback(), ['SHARE']);
    assert.deepEqual(tv.buttons()[0], original);
    tv.window.h5vcc.tizentube.HasSystemFeature = () => true;
    tv.window.h5vcc.tizentube.EnterPIP = () => {};
    gear();
    for (const name of ['YouTube mini player', 'Android PiP', 'Screen off', 'Custom speed menu']) tv.press(name);
    assert.deepEqual(openPlayback(), ['ENTER_MP', 'ENTER_PIP', 'SCREEN_OFF', 'SHARE']);
    const speed = tv.buttons()[0].compactLinkRenderer;
    assert.equal(speed.subtitle.simpleText, '1.5×');
    assert.equal(speed.serviceEndpoint.signalAction.customAction.action, 'TT_SPEED_SETTINGS_SHOW');

    // YouTube keeps the gear menu mounted while the speed picker is open.
    const row = { props: { data: speed } };
    document.querySelectorAll = () => [{ __instance: row }];
    video.playbackRate = 1;
    document.dispatchEvent(Object.defineProperty(new Event('ratechange'), 'target', { value: video }));
    assert.equal(speed.subtitle.simpleText, '1×');

    tv.window.h5vcc.tizentube.HasSystemFeature = () => false;
    assert.deepEqual(openPlayback(), ['ENTER_MP', 'SCREEN_OFF', 'SHARE']);
    assert.equal(tv.buttons()[0].compactLinkRenderer.subtitle.simpleText, '1×');
    gear();
    for (const name of ['YouTube mini player', 'Screen off', 'Share', 'Custom speed menu']) tv.press(name);
    assert.deepEqual(openPlayback(), []);
    assert.deepEqual(tv.buttons()[0], original);
    assert.equal(items.length, 2, 'the native menu can be used again unchanged');
});

test('SponsorBlock starts off with only sponsors set to auto and the other seven marked', t => {
    const tv = startTV(t);
    tv.openSettings('SponsorBlock');
    for (const name of ['Enable', 'Highlight button', 'Skip notifications']) {
        assert.equal(tv.expectButton(name).compactLinkRenderer.secondaryIcon.iconType, 'CHECK_BOX_OUTLINE_BLANK');
    }
    tv.press('Skip behavior');
    assert.deepEqual(Array.from(tv.buttons(), button => button.compactLinkRenderer.subtitle.simpleText),
        ['Auto skip', ...Array(7).fill('Marker only')]);
});

test('manual skips override both saved switch states and editing one leaves the others alone', t => {
    const tv = startTV(t, { sponsorBlockManualSkips: ['intro', 'filler'], enableSponsorBlockIntro: true });
    const open = category => tv.openSettings('SponsorBlock', 'Skip behavior', category);
    for (const category of ['Intro', 'Tangents and jokes']) {
        open(category);
        assert.deepEqual(checkedRadioLabels(tv), ['Manual skip']);
    }
    tv.press('Auto skip');
    assert.deepEqual(tv.saved().sponsorBlockManualSkips, ['intro']);
    assert.equal(tv.saved().enableSponsorBlockFiller, true);
    tv.press('Marker only');
    assert.equal(tv.saved().enableSponsorBlockFiller, false);
    assert.deepEqual(checkedRadioLabels(tv), ['Marker only']);
    assert.equal(tv.panel().content.overlayPanelItemListRenderer.selectedIndex, 2);
    tv.press('Manual skip');
    open('Tangents and jokes');
    assert.deepEqual(checkedRadioLabels(tv), ['Manual skip']);
    assert.deepEqual(tv.saved().sponsorBlockManualSkips, ['intro', 'filler']);
});

function checkedRadioLabels(tv) {
    return Array.from(tv.buttons(), button => button.compactLinkRenderer)
        .filter(item => item.secondaryIcon?.iconType === 'CHECK')
        .map(item => item.title.simpleText);
}

test('opening preferred quality focuses the checked resolution and returning keeps the parent row', t => {
    const tv = startTV(t, { preferredVideoQuality: '1080p' });
    const focused = () => tv.buttons()[tv.panel().content.overlayPanelItemListRenderer.selectedIndex]
        .compactLinkRenderer.title.simpleText;
    tv.openSettings('Player', 'Preferred quality');
    assert.deepEqual(checkedRadioLabels(tv), ['1080p']);
    assert.equal(focused(), '1080p');
    tv.window._yttv.test.instance.resolveCommand(tv.popups.at(-1).popup.overlaySectionRenderer.dismissalCommand);
    assert.equal(focused(), 'Preferred quality');
    tv.press('Preferred quality');
    assert.equal(focused(), '1080p');
});

test('player settings localize whole and fractional seconds even with fallback text and save numeric values', async t => {
    const i18n = createInstance();
    await i18n.init({ lng: 'fr-FR', fallbackLng: 'en', resources: { en: { translation: en } } });
    const require = createRequire(import.meta.url);
    const tv = startTV(t, {}, {}, { require: id => id === 'i18next' ? i18n : require(id) });
    tv.window.h5vcc.tizentube.SetFrameRate = () => {};

    tv.openSettings('Player', 'Pause on switch');
    tv.expectButton('1 second');
    tv.press('1,5 seconds');
    assert.equal(tv.saved().autoFrameRatePauseVideoFor, 1500);
    assert.deepEqual(checkedRadioLabels(tv), ['1,5 seconds']);

    await i18n.changeLanguage('ar-EG');
    tv.openSettings('Player', 'Pause on switch');
    assert.deepEqual(checkedRadioLabels(tv), ['١٫٥ seconds']);
    tv.expectButton('٠ seconds');
    tv.press('١ second');
    assert.equal(tv.saved().autoFrameRatePauseVideoFor, 1000);
    tv.openSettings('Player');
    assert.equal(tv.expectButton('Seek interval').compactLinkRenderer.subtitle.simpleText, '١٠ seconds per press');
    tv.press('Seek interval');
    assert.deepEqual(checkedRadioLabels(tv), ['١٠ seconds']);
});

test('the seek menu saves seconds as numbers and focuses the checked interval when reopened', t => {
    const tv = startTV(t);
    const player = en.settings.options.videoPlayer;
    const open = () => tv.openSettings(player.title, player.options.seekInterval.title);
    const focus = () => tv.panel().content.overlayPanelItemListRenderer.selectedIndex;

    open();
    assert.deepEqual(checkedRadioLabels(tv), ['10 seconds']);
    assert.equal(focus(), 1);
    for (const [seconds, index] of [[5, 0], [15, 2]]) {
        const label = `${seconds} seconds`;
        tv.press(label);
        assert.equal(tv.saved().seekInterval, seconds);
        assert.equal(focus(), index);
        assert.deepEqual(checkedRadioLabels(tv), [label]);
        open();
        assert.equal(focus(), index);
        assert.deepEqual(checkedRadioLabels(tv), [label]);
    }
});

test('a codec selection marks exactly one choice after reopening', t => {
    const tv = startTV(t);
    const open = () => tv.openSettings('Player', 'Preferred codec');
    open();
    assert.deepEqual(checkedRadioLabels(tv), ['Any']);
    assert.equal(tv.saved().preferredVideoCodec, undefined);
    tv.press('VP9');
    assert.deepEqual(checkedRadioLabels(tv), ['VP9']);
    open();
    assert.deepEqual(checkedRadioLabels(tv), ['VP9']);
    tv.press('Any');
    assert.deepEqual(checkedRadioLabels(tv), ['Any']);
});

test('Hide Shorts offers four independent, initially unchecked pages', t => {
    const tv = startTV(t);
    const open = () => tv.openSettings('Feed', 'Hide Shorts');
    const rows = () => Array.from(tv.buttons(), button => button.compactLinkRenderer);
    const checked = () => rows()
        .filter(row => row.secondaryIcon.iconType === 'CHECK_BOX').map(row => row.title.simpleText);
    open();
    assert.deepEqual(rows().map(row => row.title.simpleText), ['Home', 'Subscriptions', 'Search results', 'Related videos']);
    assert.deepEqual(checked(), []);
    tv.press('Home');
    tv.press('Search results');
    assert.equal(tv.panel().content.overlayPanelItemListRenderer.selectedIndex, 2);
    assert.deepEqual(tv.saved().hideShortsPages, ['home', 'search']);
    open();
    assert.deepEqual(checked(), ['Home', 'Search results']);
    tv.press('Search results');
    const back = tv.popups.at(-1).popup.overlaySectionRenderer.dismissalCommand;
    tv.window._yttv.test.instance.resolveCommand(back);
    assert.equal(tv.expectButton('Hide Shorts').compactLinkRenderer.subtitle.simpleText, 'Home');
    assert.equal(tv.panel().content.overlayPanelItemListRenderer.selectedIndex, 2);
    tv.press('Hide Shorts');
    tv.press('Home');
    tv.press('Subscriptions');
    tv.press('Related videos');
    assert.deepEqual(tv.saved().hideShortsPages, ['subscriptions', 'related']);
    tv.press('Subscriptions');
    tv.press('Related videos');
    open();
    assert.deepEqual(checked(), []);
    assert.deepEqual(tv.saved().hideShortsPages, []);
});

const customizeMenu = 'Customize long-press menu';

function receiveVideoMenu(tv, extra = []) {
    const play = { watchEndpoint: { videoId: 'sample' } };
    const items = [
        { menuNavigationItemRenderer: { text: { simpleText: 'Play' }, navigationEndpoint: play } },
        { menuNavigationItemRenderer: {
            text: { runs: [{ text: 'View ' }, { text: 'channel' }] },
            navigationEndpoint: { browseEndpoint: { browseId: 'UC-sample' } }
        } },
        ...extra
    ];
    const card = { tileRenderer: {
        style: 'TILE_STYLE_YTLR_DEFAULT', onSelectCommand: play,
        onLongPressCommand: { showMenuCommand: { menu: { menuRenderer: { items } } } }
    } };
    const feed = tv.window.JSON.parse(JSON.stringify({ contents: { gridRenderer: { items: [card] } } }));
    return feed.contents.gridRenderer.items[0].tileRenderer.onLongPressCommand;
}

test('long-press checkboxes and order use the names supplied with the video, including split text', t => {
    const tv = startTV(t);
    const open = () => tv.openSettings('Feed', customizeMenu);
    const checked = name => tv.expectButton(name).compactLinkRenderer.secondaryIcon.iconType;
    const titles = () => Array.from(tv.buttons(), button => button.compactLinkRenderer.title.simpleText);
    tv.openSettings('Feed');
    assert.equal(tv.expectButton(customizeMenu).compactLinkRenderer.icon.iconType, 'MORE_HORIZ');
    tv.press(customizeMenu);
    assert.equal(tv.panel().header.overlayPanelHeaderRenderer.title.simpleText, customizeMenu);
    assert.deepEqual(titles(), ['Add to Queue']);
    assert.equal(tv.panel().header.overlayPanelHeaderRenderer.subtitle.simpleText, 'Long-press a video to see its actions here.');
    receiveVideoMenu(tv, [{ menuServiceItemRenderer: {
        text: { simpleText: 'Watch later' },
        serviceEndpoint: { playlistEditEndpoint: { playlistId: 'WL', actions: [{ action: 'ACTION_ADD_VIDEO' }] } }
    } }]);
    open();
    assert.deepEqual(titles(), ['Menu order', 'Play', 'View channel', 'Watch later', 'Add to Queue']);
    assert.equal(tv.panel().header.overlayPanelHeaderRenderer.subtitle.simpleText, 'Show checked items.');
    assert.equal(checked('Play'), 'CHECK_BOX');
    assert.equal(checked('View channel'), 'CHECK_BOX');
    assert.equal(checked('Add to Queue'), 'CHECK_BOX');
    tv.press('View channel');
    const index = tv.panel().content.overlayPanelItemListRenderer.selectedIndex;
    assert.equal(tv.buttons()[index].compactLinkRenderer.title.simpleText, 'View channel');
    assert.deepEqual(tv.saved().hiddenVideoMenuItems, ['goToChannel']);
    assert.deepEqual(tv.saved().videoMenuOrder, []);
    tv.press('Menu order');
    assert.deepEqual(titles(), ['Play', 'View channel', 'Watch later', 'Add to Queue']);
    open();
    assert.equal(checked('View channel'), 'CHECK_BOX_OUTLINE_BLANK');
    assert.equal(checked('Add to Queue'), 'CHECK_BOX');
    tv.press('View channel');
    assert.equal(checked('View channel'), 'CHECK_BOX');
    assert.deepEqual(tv.saved().hiddenVideoMenuItems, []);
});

test('one playlist setting covers the endpoint and the overlay with the same YouTube name', t => {
    const name = 'Save video to playlist';
    const tv = startTV(t);
    const save = serviceEndpoint => ({ menuServiceItemRenderer: { text: { simpleText: name }, serviceEndpoint } });
    receiveVideoMenu(tv, [save({ addToPlaylistEndpoint: {} })]);
    receiveVideoMenu(tv, [save({ authDeterminedCommand: { authenticatedCommand: {
        openClientOverlayAction: { type: 'CLIENT_OVERLAY_TYPE_ADD_TO_PLAYLIST' }
    } } })]);
    receiveVideoMenu(tv, [save({ openPopupAction: {} })]);
    tv.openSettings('Feed', customizeMenu);
    const matches = () => tv.buttons().filter(row => row.compactLinkRenderer.title.simpleText === name);
    assert.equal(matches().length, 1);
    tv.press(name);
    assert.deepEqual(tv.saved().hiddenVideoMenuItems, ['saveToPlaylist']);
    tv.press('Menu order');
    assert.equal(matches().length, 1);
    assert.equal(matches()[0].compactLinkRenderer.subtitle.simpleText, 'Hidden');
});

test('saved playlist duplicates collapse while Hide and history stay independently editable', t => {
    const name = 'Save to playlist';
    const alias = 'native:' + name;
    const tv = startTV(t, {
        videoMenuLabels: { items: {
            [alias]: { name }, 'native:Hide': { name: 'Hide' }, 'native:Back': { name: 'Back' },
            'native:Remove from watch history': { name: 'Remove from watch history' },
            saveToPlaylist: { name }
        } },
        hiddenVideoMenuItems: [alias, 'native:Hide', 'native:Remove from watch history'],
        videoMenuOrder: ['native:Hide', alias, 'native:Back', 'addToQueue', 'saveToPlaylist']
    });
    const titles = () => Array.from(tv.buttons(), row => row.compactLinkRenderer.title.simpleText);
    tv.openSettings('Feed', customizeMenu);
    const expected = ['Hide', name, 'Add to Queue', 'Remove from watch history'];
    assert.deepEqual(titles(), ['Menu order', ...expected]);
    assert.equal(tv.expectButton('Hide').compactLinkRenderer.icon.iconType, 'VISIBILITY_OFF');
    assert.equal(tv.expectButton('Remove from watch history').compactLinkRenderer.icon.iconType, 'TRASH');
    assert.equal(tv.expectButton('Hide').compactLinkRenderer.secondaryIcon.iconType, 'CHECK_BOX_OUTLINE_BLANK');
    tv.press('Hide');
    assert.equal(tv.expectButton('Hide').compactLinkRenderer.secondaryIcon.iconType, 'CHECK_BOX');
    assert.deepEqual(tv.saved().hiddenVideoMenuItems, ['saveToPlaylist', 'native:Remove from watch history']);
    assert.equal(tv.expectButton(name).compactLinkRenderer.secondaryIcon.iconType, 'CHECK_BOX_OUTLINE_BLANK');
    tv.press(name);
    assert.equal(tv.expectButton(name).compactLinkRenderer.secondaryIcon.iconType, 'CHECK_BOX');
    tv.press('Menu order');
    assert.deepEqual(titles(), expected);
    assert.equal(tv.expectButton('Remove from watch history').compactLinkRenderer.subtitle.simpleText, 'Hidden');
    tv.press('Hide');
    tv.press('Move down');
    assert.deepEqual(titles(), [name, 'Hide', 'Add to Queue', 'Remove from watch history']);
});

test('previously saved TV action IDs use the same icons in visibility and order settings', t => {
    const labels = ['非表示', '再生履歴から削除', '興味なし'];
    const items = Object.fromEntries(labels.map(name => ['native:' + name, { name }]));
    const tv = startTV(t, { videoMenuLabels: { language: 'ja', items } });
    tv.window.yt = { config_: { HL: 'ja' } };
    tv.openSettings('Feed', customizeMenu);
    const icons = () => labels.map(name => tv.expectButton(name).compactLinkRenderer.icon.iconType);
    const expected = ['VISIBILITY_OFF', 'TRASH', 'NOT_INTERESTED'];
    assert.deepEqual(icons(), expected);
    tv.press('Menu order');
    assert.deepEqual(icons(), expected);
});

function panelCard(params, playlistId) {
    return { tileRenderer: {
        style: 'TILE_STYLE_YTLR_DEFAULT',
        onSelectCommand: { watchEndpoint: { videoId: params, playlistId } },
        onLongPressCommand: { showEngagementPanelEndpoint: {
            identifier: { tag: 'PAcontext_menu' }, globalConfiguration: { params }
        } }
    } };
}

function receivePanelCards(tv, ...items) {
    return tv.window.JSON.parse(JSON.stringify({ contents: { gridRenderer: { items } } })).contents.gridRenderer.items;
}

function panelResponse(videoId, extra) {
    const action = (content, command) => ({ listItemViewModel: {
        title: { content }, rendererContext: { commandContext: {
            onTap: { innertubeCommand: { commandExecutorCommand: { commands: [command] } } }
        } }
    } });
    const listItems = [action('Play', { watchEndpoint: { videoId } })];
    if (extra) listItems.push(action(...extra));
    return { content: { engagementPanelSectionListRenderer: {
        header: { overlayPanelHeaderRenderer: { style: 'OVERLAY_PANEL_HEADER_STYLE_VIDEO_THUMBNAIL' } },
        content: { listViewModel: { listItems } }
    } } };
}

test('settings can read native video and Watch Later menus before the first long press', async t => {
    const tv = startTV(t);
    const calls = [];
    const client = { fetch: request => ({ subscribe(resolve) {
        calls.push(request);
        const { params } = request.payload;
        const extra = params === 'later'
            ? ['Remove from Watch Later', { playlistEditEndpoint: {
                playlistId: 'WL', actions: [{ action: 'ACTION_REMOVE_VIDEO' }]
            } }]
            : ['Not interested', { feedbackEndpoint: { feedbackToken: 'private-token' } }];
        resolve(panelResponse(params, extra));
    } }) };
    tv.window._yttv.services = { mappings: true, get: () => client };
    receivePanelCards(tv, panelCard('home'), panelCard('home'), panelCard('later', 'WL'));
    assert.equal(calls.length, 0);
    tv.openSettings();
    await setImmediate();
    tv.press('Feed');
    tv.press(customizeMenu);
    tv.expectButton('Not interested');
    tv.press('Remove from Watch Later');
    assert.deepEqual(tv.saved().hiddenVideoMenuItems, ['removeFromWatchLater']);
    assert.equal(JSON.stringify(tv.saved()).includes('private-token'), false);
    tv.openSettings('Feed', customizeMenu);
    assert.deepEqual(calls.map(c => [c.path, c.payload.panelId, c.payload.params]), [
        ['/youtubei/v1/get_panel', 'PAcontext_menu', 'home'],
        ['/youtubei/v1/get_panel', 'PAcontext_menu', 'later']
    ]);
});

test('later cards can supply actions missing from the first menu of the same kind', async t => {
    const tv = startTV(t);
    const calls = [];
    const client = { fetch: ({ payload: { params } }) => ({ subscribe(resolve) {
        calls.push(params);
        const extra = {
            saved: ['Remove from Watch Later', { playlistEditEndpoint: {
                playlistId: 'WL', actions: [{ action: 'ACTION_REMOVE_VIDEO' }]
            } }],
            other: ['Hide', { feedbackEndpoint: {} }],
            history: ['Remove from watch history', { feedbackEndpoint: {} }]
        }[params];
        resolve(panelResponse(params, extra));
    } }) };
    tv.window._yttv.services = { mappings: true, get: () => client };
    receivePanelCards(tv, panelCard('home'), panelCard('other'), panelCard('first', 'WL'));
    tv.openSettings();
    await setImmediate();
    receivePanelCards(tv, panelCard('history'), panelCard('saved', 'WL'));
    tv.openSettings();
    await setImmediate();
    tv.press('Feed');
    tv.press(customizeMenu);
    tv.expectButton('Remove from Watch Later');
    tv.expectButton('Hide');
    tv.expectButton('Remove from watch history');
    assert.equal(new Set(calls).size, calls.length);
});

test('settings retry a failed or empty panel without fetching the same card while it is pending', async t => {
    const tv = startTV(t);
    let attempts = 0;
    const client = { fetch: () => ({ subscribe(resolve, reject) {
        attempts++;
        if (attempts === 1) reject(new Error('offline'));
        else if (attempts === 2) resolve({});
        else resolve(panelResponse('home'));
    } }) };
    tv.window._yttv.services = { mappings: true, get: () => client };
    receivePanelCards(tv, panelCard('home'));
    for (let round = 0; round < 3; round++) {
        tv.openSettings();
        tv.openSettings();
        await setImmediate();
    }
    tv.press('Feed');
    tv.press(customizeMenu);
    tv.expectButton('Play');
    assert.equal(attempts, 3);
});

test('an all-hidden menu keeps its Back button out of settings and can be restored', async t => {
    const card = panelCard('home');
    const element = { tagName: 'YTLR-TILE-RENDERER', __instance: { props: { data: card.tileRenderer } } };
    const tv = startTV(t, { hiddenVideoMenuItems: ['play', 'addToQueue'] }, { querySelectorAll: () => [element] });
    const menu = () => tv.window.JSON.parse(JSON.stringify(panelResponse('home')));
    const labels = () => Array.from(menu().content.engagementPanelSectionListRenderer.content.listViewModel.listItems,
        row => row.listItemViewModel.title.content);
    // This client runs the page's response hook before returning the result of get_panel.
    const client = { fetch: () => ({ subscribe: resolve => resolve(menu()) }) };
    tv.window._yttv.services = { mappings: true, get: () => client };
    receivePanelCards(tv, card);
    tv.openSettings();
    await setImmediate();
    tv.press('Feed');
    tv.press(customizeMenu);
    assert.deepEqual(labels(), ['Back']);
    assert.deepEqual(Array.from(tv.buttons(), row => row.compactLinkRenderer.title.simpleText),
        ['Menu order', 'Play', 'Add to Queue']);
    assert.deepEqual(Object.keys(tv.saved().videoMenuLabels.items), ['play']);
    tv.press('Play');
    assert.deepEqual(labels(), ['Play']);
});

test('a late menu response cannot change which checkbox the viewer presses', t => {
    const tv = startTV(t);
    receiveVideoMenu(tv);
    tv.openSettings('Feed', customizeMenu);
    receiveVideoMenu(tv, [{ menuServiceItemRenderer: {
        text: { simpleText: 'Remove from watch history' }, serviceEndpoint: { feedbackEndpoint: {} }
    } }]);
    tv.press('Add to Queue');
    assert.deepEqual(tv.saved().hiddenVideoMenuItems, ['addToQueue']);
    tv.openSettings('Feed', customizeMenu);
    assert.equal(tv.expectButton('Remove from watch history').compactLinkRenderer.secondaryIcon.iconType, 'CHECK_BOX');
});

test('new Watch Later actions follow the same manual order on long press and in settings', t => {
    const card = panelCard('saved', 'WL');
    const element = { tagName: 'YTLR-TILE-RENDERER', __instance: { props: { data: card.tileRenderer } } };
    const tv = startTV(t, {}, { querySelectorAll: () => [element] });
    receiveVideoMenu(tv);
    tv.openSettings('Feed', customizeMenu, 'Menu order', 'View channel', 'Move up');
    const response = panelResponse('saved', ['Remove from Watch Later', { playlistEditEndpoint: {
        playlistId: 'WL', actions: [{ action: 'ACTION_REMOVE_VIDEO' }]
    } }]);
    const open = () => Array.from(tv.window.JSON.parse(JSON.stringify(response))
        .content.engagementPanelSectionListRenderer.content.listViewModel.listItems, row => row.listItemViewModel.title.content);
    const first = open();
    tv.openSettings('Feed', customizeMenu, 'Menu order');
    const order = Array.from(tv.buttons(), row => row.compactLinkRenderer.title.simpleText);
    assert.deepEqual(order, ['View channel', 'Play', 'Add to Queue', 'Remove from Watch Later']);
    assert.deepEqual(first, order.slice(1));
    assert.deepEqual(open(), first);
});

test('moving visible actions preserves a saved position while its translated title is unavailable', t => {
    const tv = startTV(t, {
        videoMenuLabels: { language: 'en', items: { removeFromWatchLater: { name: 'Remove from Watch Later' } } },
        videoMenuOrder: ['play', 'removeFromWatchLater', 'goToChannel', 'addToQueue']
    });
    tv.window.yt = { config_: { HL: 'ja' } };
    receiveVideoMenu(tv);
    tv.openSettings('Feed', customizeMenu, 'Menu order', 'Play');
    receiveVideoMenu(tv, [{ menuServiceItemRenderer: {
        text: { simpleText: 'Remove later' },
        serviceEndpoint: { playlistEditEndpoint: { playlistId: 'WL', actions: [{ action: 'ACTION_REMOVE_VIDEO' }] } }
    } }]);
    tv.press('Move down');
    const titles = () => Array.from(tv.buttons(), row => row.compactLinkRenderer.title.simpleText);
    assert.deepEqual(titles(), ['View channel', 'Play', 'Add to Queue']);
    assert.equal(tv.panel().content.overlayPanelItemListRenderer.selectedIndex, 1);
    tv.openSettings('Feed', customizeMenu, 'Menu order');
    assert.deepEqual(titles(), ['View channel', 'Remove later', 'Play', 'Add to Queue']);
});

test('the order menu shows only actions and moving one keeps focus and visibility', t => {
    const tv = startTV(t);
    receiveVideoMenu(tv);
    const titles = () => Array.from(tv.buttons(), button => button.compactLinkRenderer.title.simpleText);
    const focus = () => titles()[tv.panel().content.overlayPanelItemListRenderer.selectedIndex];
    tv.openSettings('Feed', customizeMenu);
    tv.press('Play');
    tv.press('Menu order');
    const initial = titles();
    assert.equal(tv.expectButton('Play').compactLinkRenderer.subtitle.simpleText, 'Hidden');
    tv.press('Play');
    assert.deepEqual(titles(), ['Move down']);
    tv.press('Move down');
    assert.equal(focus(), 'Play');
    assert.deepEqual(titles().slice(0, 2), [initial[1], 'Play']);
    assert.equal(tv.saved().videoMenuOrder[1], 'play');

    tv.openSettings('Feed', customizeMenu);
    assert.equal(titles().indexOf('Play'), titles().indexOf(initial[1]) + 1);
    tv.press('Menu order');
    tv.press('Add to Queue');
    assert.deepEqual(titles(), ['Move up']);
    tv.press('Move up');
    assert.equal(focus(), 'Add to Queue');
    assert.deepEqual(titles(), ['View channel', 'Add to Queue', 'Play']);
    assert.deepEqual(tv.saved().videoMenuOrder, ['goToChannel', 'addToQueue', 'play']);
    assert.deepEqual(tv.saved().hiddenVideoMenuItems, ['play']);
});

test('additional YouTube menu actions can be hidden and moved without saving their commands', t => {
    const tv = startTV(t);
    const name = 'Remove this video from history';
    const extra = { menuServiceItemRenderer: {
        text: { runs: [{ text: name }] }, icon: { iconType: 'TRASH' },
        serviceEndpoint: { feedbackEndpoint: { feedbackToken: 'private-token' } }
    } };
    tv.window._yttv.test.instance.resolveCommand(receiveVideoMenu(tv, [extra]));
    tv.openSettings('Feed', customizeMenu);
    assert.equal(tv.expectButton(name).compactLinkRenderer.icon.iconType, 'TRASH');
    assert.equal(tv.expectButton(name).compactLinkRenderer.secondaryIcon.iconType, 'CHECK_BOX');
    tv.press(name);
    tv.press('Menu order');
    tv.press(name);
    tv.press('Move up');
    assert.equal(tv.expectButton(name).compactLinkRenderer.subtitle.simpleText, 'Hidden');
    const saved = tv.saved();
    assert.equal(JSON.stringify(saved).includes('private-token'), false);
    assert.equal(saved.videoMenuOrder[1], saved.hiddenVideoMenuItems[0]);
});

test('each feedback action appears once across menu formats and stays editable after restart', t => {
    const play = { watchEndpoint: { videoId: 'sample' } };
    const data = {
        style: 'TILE_STYLE_YTLR_DEFAULT', onSelectCommand: play,
        onLongPressCommand: { showEngagementPanelEndpoint: { identifier: { tag: 'PAcontext_menu' } } }
    };
    const card = { tagName: 'YTLR-TILE-RENDERER', __instance: { props: { data } } };
    const canvas = {
        getContext: () => ({ translate() {}, scale() {}, fill() {} }),
        toDataURL: () => 'data:image/png;base64,'
    };
    const screen = { querySelectorAll: () => [card], createElement: () => canvas };
    const start = settings => startTV(t, settings, screen, { Path2D: class {} });
    const tv = start({ videoMenuOrder: ['notInterested', 'dontRecommendChannel'] });
    tv.window.yt = { config_: { HL: 'en' } };
    const action = (content, command) => {
        const innertubeCommand = { commandExecutorCommand: { commands: [command] } };
        return { listItemViewModel: {
            title: { content }, rendererContext: { commandContext: { onTap: { innertubeCommand } } }
        } };
    };
    const feedback = 'Stop recommending this channel';
    receiveVideoMenu(tv, [{ menuServiceItemRenderer: {
        text: { runs: [{ text: feedback }] },
        serviceEndpoint: { feedbackEndpoint: { feedbackToken: 'private-token-inline' } }
    } }]);
    const listItems = [
        action('Play video', play),
        action('Not interested', { feedbackEndpoint: { feedbackToken: 'private-token-video' } }),
        action(feedback, { openPopupAction: { popup: { feedbackEndpoint: { feedbackToken: 'private-token-channel' } } } })
    ];
    const menu = { content: { engagementPanelSectionListRenderer: {
        header: { overlayPanelHeaderRenderer: { style: 'OVERLAY_PANEL_HEADER_STYLE_VIDEO_THUMBNAIL' } },
        content: { listViewModel: { listItems } }
    } } };
    const read = () => tv.window.JSON.parse(JSON.stringify(menu))
        .content.engagementPanelSectionListRenderer.content.listViewModel.listItems;
    read();
    tv.openSettings('Feed', customizeMenu);
    const names = ['Play video', 'View channel', feedback, 'Not interested', 'Add to Queue'];
    const titles = screen => Array.from(screen.buttons(), row => row.compactLinkRenderer.title.simpleText);
    assert.deepEqual(titles(tv), ['Menu order', ...names]);
    const icon = (menu, name) => menu.expectButton(name).compactLinkRenderer.thumbnail?.thumbnails[0].url;
    assert.match(icon(tv, feedback) ?? '', /#tce-settings-do_not_disturb_on$/);
    assert.equal(tv.expectButton('Not interested').compactLinkRenderer.icon.iconType, 'NOT_INTERESTED');
    tv.press(feedback);
    assert.deepEqual(Array.from(read(), item => item.listItemViewModel.title.content),
        ['Play video', 'Not interested', 'Add to Queue']);
    const saved = tv.saved();
    assert.equal(JSON.stringify(saved).includes('private-token'), false);
    t.mock.timers.reset();
    const reopened = start(saved);
    reopened.window.yt = tv.window.yt;
    reopened.openSettings('Feed', customizeMenu);
    assert.equal(reopened.expectButton(feedback).compactLinkRenderer.secondaryIcon.iconType, 'CHECK_BOX_OUTLINE_BLANK');
    reopened.press(feedback);
    reopened.press('Menu order');
    assert.deepEqual(titles(reopened), names);
    assert.match(icon(reopened, feedback) ?? '', /#tce-settings-do_not_disturb_on$/);
    reopened.window.yt.config_.HL = 'fr';
    reopened.openSettings('Feed', customizeMenu);
    assert.ok(!reopened.buttons().some(row => row.compactLinkRenderer.title.simpleText === feedback));
});

test('feed switches keep previews native and preselect only Home for watched videos', t => {
    const tv = startTV(t);
    tv.openSettings('Feed');
    tv.press('Hide watched videos');
    assert.equal(tv.expectButton('Enable').compactLinkRenderer.secondaryIcon.iconType, 'CHECK_BOX_OUTLINE_BLANK');
    assert.equal(tv.expectButton('Pages').compactLinkRenderer.subtitle.simpleText, 'Home');
    tv.press('Pages');
    tv.press('Search results');
    assert.deepEqual(tv.saved().hideWatchedVideosPages, ['home', 'search']);
    tv.openSettings('Feed');
    const previews = () => tv.expectButton('Preview more videos').compactLinkRenderer.secondaryIcon.iconType;
    assert.equal(previews(), 'CHECK_BOX_OUTLINE_BLANK');
    tv.press('Preview more videos');
    assert.equal(tv.saved().enablePreviews, true);
    tv.openSettings('Feed');
    assert.equal(previews(), 'CHECK_BOX');
    tv.press('Preview more videos');
    assert.equal(tv.saved().enablePreviews, false);
    assert.equal(previews(), 'CHECK_BOX_OUTLINE_BLANK');
});

test('the watched percentage shows 100% for finished videos and keeps lower thresholds exclusive', t => {
    const tv = startTV(t);
    const open = () => tv.openSettings('Feed', 'Hide watched videos');
    const summary = () => tv.expectButton('Watched percentage').compactLinkRenderer.subtitle.simpleText;
    open();
    assert.equal(summary(), 'Over 80%');
    tv.press('Watched percentage');
    tv.press('100%');
    open();
    assert.equal(summary(), '100%');
});

test('changing an option refreshes the parent summary and returns focus to the selected row', t => {
    const tv = startTV(t);
    tv.openSettings('Player', 'Seek interval', '15 seconds');
    const back = tv.popups.at(-1).popup.overlaySectionRenderer.dismissalCommand;
    tv.window._yttv.test.instance.resolveCommand(back);
    assert.deepEqual(tv.signals, ['POPUP_BACK']);
    assert.equal(tv.expectButton('Seek interval').compactLinkRenderer.subtitle.simpleText, '15 seconds per press');
    assert.equal(tv.panel().content.overlayPanelItemListRenderer.selectedIndex, 1);
});

test('startup choices retain saved destinations and distinguish the native page from Home', t => {
    const tv = startTV(t, { reloadHomeOnStartup: true, launchToOnStartup: '{"browseEndpoint":{"browseId":"FEtopics"}}' });
    tv.openSettings('General', 'Startup page');
    assert.deepEqual(checkedRadioLabels(tv), ['Home']);
    tv.press('Subscriptions');
    assert.equal(JSON.parse(tv.saved().launchToOnStartup).browseEndpoint.browseId, 'FEsubscriptions');
    tv.openSettings('General', 'Startup page');
    assert.deepEqual(checkedRadioLabels(tv), ['Subscriptions']);
    for (const [name, reload] of [['No preference', false], ['Home', true]]) {
        tv.press(name);
        assert.equal(tv.saved().reloadHomeOnStartup, reload);
        assert.equal(tv.saved().launchToOnStartup, null);
        assert.deepEqual(checkedRadioLabels(tv), [name]);
    }
});

test('default profiles and exit stay native until explicitly changed', t => {
    const tv = startTV(t);
    const exit = { requestAccountSelectorCommand: { identityActionContext: { eventTrigger: 'ACCOUNT_EVENT_TRIGGER_ON_EXIT' } } };
    const pressExit = () => tv.window._yttv.test.instance.resolveCommand(exit);
    tv.openSettings('General');
    assert.equal(tv.expectButton('Startup page').compactLinkRenderer.subtitle.simpleText, 'No preference');
    assert.equal(tv.expectButton('Profiles at startup').compactLinkRenderer.subtitle.simpleText, 'Auto');
    pressExit();
    assert.deepEqual(tv.signals, []);
    tv.press('Skip profiles on exit');
    tv.press('Hide sign-in reminder');
    pressExit();
    assert.deepEqual(tv.signals, ['EXIT_APP']);
    assert.equal(tv.saved().enableSigninReminder, false);
    tv.press('Profiles at startup');
    for (const [name, enabled, always] of [["Don't show", false, false], ['Always show', true, true],
        ['Auto', true, false]]) {
        tv.press(name);
        assert.deepEqual(checkedRadioLabels(tv), [name]);
        assert.equal(tv.saved().enableWhoIsWatchingMenu, enabled);
        assert.equal(tv.saved().permanentlyEnableWhoIsWatchingMenu, always);
    }
});

test('DeArrow has one opt-in choice for titles and thumbnails and keeps original content by default', t => {
    const tv = startTV(t);
    tv.openSettings('DeArrow');
    assert.deepEqual(checkedRadioLabels(tv), ['Off']);
    for (const [name, enabled, thumbnails] of [['Titles and thumbnails', true, true], ['Titles only', true, false],
        ['Off', false, false]]) {
        tv.press(name);
        tv.openSettings('DeArrow');
        assert.deepEqual(checkedRadioLabels(tv), [name]);
        assert.equal(tv.saved().enableDeArrow, enabled);
        assert.equal(tv.saved().enableDeArrowThumbnails, thumbnails);
    }
});

test('the mini player button starts off and records a single supported mode', t => {
    const tv = startTV(t, { enablePatchingVideoPlayer: true });
    const open = () => tv.openSettings('Player', 'Player buttons', 'Mini player button');
    open();
    assert.equal(tv.buttons().length, 2);
    assert.deepEqual(checkedRadioLabels(tv), ["Don't add a button"]);
    tv.window.h5vcc.tizentube.HasSystemFeature = () => true;
    tv.window.h5vcc.tizentube.EnterPIP = () => {};
    open();
    for (const [name, enabled, pip] of [['Android PiP', true, true], ['YouTube mini player', true, false],
        ["Don't add a button", false, false]]) {
        tv.press(name);
        assert.deepEqual(checkedRadioLabels(tv), [name]);
        assert.equal(tv.saved().enableMPButton, enabled);
        assert.equal(tv.saved().enableSwapMPWithPIP, pip);
    }
});

test('the theme default differs from fixed dark gray, and reset needs confirmation', t => {
    const tv = startTV(t, { focusContainerColor: '#0f0f0f', routeColor: '#127abc' });
    const open = title => tv.openSettings('Appearance', 'Theme colors', title);
    open('Sidebar');
    assert.deepEqual(checkedRadioLabels(tv), ['Near black']);
    tv.press('Default');
    assert.equal(tv.saved().focusContainerColor, null);
    assert.equal(tv.saved().routeColor, '#127abc');
    tv.press('Navy');
    open('Main screen');
    assert.deepEqual(checkedRadioLabels(tv), ['Custom color']);
    open('Reset colors');
    assert.equal(tv.panel().content.overlayPanelItemListRenderer.selectedIndex, 0);
    tv.press('Cancel');
    assert.equal(tv.saved().focusContainerColor, '#172E50');
    open('Reset colors');
    tv.press('Reset colors');
    assert.equal(tv.saved().routeColor, null);
    assert.equal(tv.saved().focusContainerColor, null);
    assert.equal(tv.expectButton('Sidebar').compactLinkRenderer.subtitle.simpleText, 'Default');
});

function subtitleList(command) {
    const overlay = command.openPopupAction.popup.overlaySectionRenderer.overlay;
    return overlay.overlayTwoPanelRenderer.actionPanel.overlayPanelRenderer.content.overlayPanelItemListRenderer;
}

function subtitleMenu(items) {
    const overlayPanelRenderer = { content: { overlayPanelItemListRenderer: { items } } };
    return { openPopupAction: {
        uniqueId: 'CLIENT_OVERLAY_TYPE_CAPTIONS_AUTO_TRANSLATE',
        popup: { overlaySectionRenderer: { overlay: {
            overlayTwoPanelRenderer: { actionPanel: { overlayPanelRenderer } }
        } } }
    } };
}

test('added subtitle names follow the TV language and keep the original track codes', () => {
    const router = { resolveCommand: subtitleList };
    const { installCommandHandler, configWrite } = startResponses({
        enableShowUserLanguage: true, enableShowOtherLanguages: true
    }, {
        _yttv: { router: { instance: router } }, yt: { config_: { HL: 'ja', GL: 'JP' } },
        TceScript: {
            getLanguageNames(locale, codes) {
                const names = new Intl.DisplayNames(locale, { type: 'language' });
                return JSON.stringify(codes.split(',').map(code => names.of(code)));
            }
        }
    });
    installCommandHandler();
    const menu = subtitleMenu([]);
    const { items } = router.resolveCommand(menu);
    const rows = items.flatMap(item => item.compactLinkRenderer || []);
    assert.equal(rows[0].title.simpleText, '日本語');
    const labels = new Map(rows.map(row => {
        const [command] = row.serviceEndpoint.commandExecutorCommand.commands;
        return [command.selectSubtitlesTrackCommand.translationLanguage.languageCode, row.title.simpleText];
    }));
    assert.equal(labels.get('en'), '英語');
    assert.match(labels.get('zh-TW'), /台湾/);
    assert.notEqual(labels.get('zh-HK'), labels.get('zh-TW'));
    assert.equal(router.resolveCommand(menu).items.filter(item => item.compactLinkRenderer).length, labels.size);

    const heading = simpleText => ({
        overlayMessageRenderer: { subtitle: { simpleText }, style: 'OVERLAY_MESSAGE_STYLE_SUBSECTION_TITLE' }
    });
    const native = router.resolveCommand(subtitleMenu([heading('推奨言語'), heading('その他の言語')])).items;
    assert.equal(native[1].compactLinkRenderer?.title.simpleText, '日本語');
    assert.equal(native.filter(row => row.overlayMessageRenderer).length, 2);

    const otherOnly = router.resolveCommand(subtitleMenu([heading('Other languages')])).items;
    assert.equal(otherOnly[0].compactLinkRenderer?.title.simpleText, '日本語');
    assert.equal(otherOnly.filter(row => row.overlayMessageRenderer).length, 1);

    configWrite('enableShowUserLanguage', false);
    const expanded = router.resolveCommand(menu).items;
    assert.ok(expanded[0].overlayMessageRenderer);
    assert.equal(expanded.filter(row => row.compactLinkRenderer?.title.simpleText === '日本語').length, 1);
    configWrite('enableShowOtherLanguages', false);
    assert.deepEqual(router.resolveCommand(menu).items, []);
});

test('adding the local subtitle language keeps the original choice focused', () => {
    const router = { resolveCommand: subtitleList };
    const { installCommandHandler, configWrite } = startResponses({ enableShowUserLanguage: true }, {
        _yttv: { router: { instance: router } }, yt: { config_: { GL: 'JP' } }
    });
    installCommandHandler();
    const heading = simpleText => ({ overlayMessageRenderer: { subtitle: { simpleText } } });
    const language = languageCode => ({ compactLinkRenderer: { serviceEndpoint: { commandExecutorCommand: {
        commands: [{ selectSubtitlesTrackCommand: { translationLanguage: { languageCode } } }]
    } } } });
    const korean = language('ko');
    for (const index of [2, 0, undefined]) {
        const items = [heading('Recommended'), language('en'), korean, heading('Other languages')];
        const menu = subtitleMenu(items);
        if (index !== undefined) subtitleList(menu).selectedIndex = index;
        configWrite('enableShowUserLanguage', true);
        const shown = router.resolveCommand(menu);
        assert.equal(shown.items[1].compactLinkRenderer.title.simpleText, 'Japanese');
        assert.equal(shown.selectedIndex, index === 2 ? 3 : index);
        if (index === 2) assert.deepEqual(shown.items[shown.selectedIndex], korean);
        assert.equal(router.resolveCommand(menu).items.length, 5);
        assert.equal(items.length, 4);
        assert.equal(subtitleList(menu).selectedIndex, index);
        configWrite('enableShowUserLanguage', false);
        const restored = router.resolveCommand(menu);
        assert.deepEqual(restored.items, items);
        assert.equal(restored.selectedIndex, index);
    }
    const native = subtitleMenu([language('ja'), korean]);
    configWrite('enableShowUserLanguage', true);
    assert.equal(router.resolveCommand(native).items.length, 2);
    configWrite('enableShowUserLanguage', false);
    assert.equal(router.resolveCommand(native).items.length, 2);
});

test('settings and subtitle choices work when YouTube prepares commands after the player', t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const { tv, installCommandHandler, configWrite } = startResponses({}, {
        yt: { config_: { GL: 'JP' } }, setTimeout, clearTimeout
    });
    const received = [];
    const client = {};
    tv._yttv.router = { instance: client };
    installCommandHandler();
    t.mock.timers.tick(1200);
    client.resolveCommand = command => {
        received.push(command.openPopupAction?.uniqueId);
        return command;
    };
    t.mock.timers.tick(250);

    client.resolveCommand({ customAction: { action: 'TT_SETTINGS_SHOW' } });
    assert.deepEqual(received, ['tt-settings']);
    const menu = subtitleMenu([]);
    const open = () => subtitleList(client.resolveCommand(menu)).items;
    assert.deepEqual(open(), []);
    configWrite('enableShowUserLanguage', true);
    assert.deepEqual(open().map(item => item.compactLinkRenderer.title.simpleText), ['Japanese']);
    configWrite('enableShowUserLanguage', false);
    assert.deepEqual(open(), []);
});

test('settings and subtitle choices survive a replacement command router without repeating startup', t => {
    t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
    const router = { instance: { resolveCommand() {} } };
    const other = { instance: { resolveCommand() {} } };
    const { installCommandHandler } = startResponses({ enableShowUserLanguage: true }, {
        _yttv: { router, other }, yt: { config_: { GL: 'JP' } },
        document: { querySelector: () => null }, setTimeout, clearTimeout, setInterval, clearInterval
    });
    const startup = t.mock.fn();
    installCommandHandler(startup);

    router.instance = null;
    t.mock.timers.tick(2000);
    const received = [];
    router.instance = { resolveCommand: command => received.push(command.openPopupAction?.uniqueId) };
    t.mock.timers.tick(2000);
    router.instance.resolveCommand({ customAction: { action: 'TT_SETTINGS_SHOW' } });
    assert.deepEqual(received, ['tt-settings']);

    const forward = t.mock.fn();
    router.instance.resolveCommand = forward;
    t.mock.timers.tick(2000);
    router.instance.resolveCommand(subtitleMenu([]));
    assert.equal(forward.mock.callCount(), 1);
    const shown = subtitleList(forward.mock.calls[0].arguments[0]);
    assert.deepEqual(shown.items.map(item => item.compactLinkRenderer.title.simpleText), ['Japanese']);
    assert.equal(startup.mock.callCount(), 1);
});

test('new routers get settings and subtitle commands while the first router stays active', t => {
    t.mock.timers.enable({ apis: ['setInterval'] });
    const popups = [];
    const first = { resolveCommand: command => popups.push(command.openPopupAction?.uniqueId) };
    const { tv, installCommandHandler } = startResponses({ enableShowUserLanguage: true }, {
        _yttv: { first: { instance: first }, pending: {} }, yt: { config_: { GL: 'JP' } },
        document: { querySelector: () => null }, setInterval, clearInterval
    });
    installCommandHandler();

    const settings = { resolveCommand() {} };
    const subtitles = { resolveCommand: subtitleList };
    tv._yttv.second = { instance: settings };
    tv._yttv.pending.instance = subtitles;
    t.mock.timers.tick(2000);

    settings.resolveCommand({ customAction: { action: 'TT_SETTINGS_SHOW' } });
    assert.deepEqual(popups, ['tt-settings']);
    const { items } = subtitles.resolveCommand(subtitleMenu([]));
    assert.deepEqual(items.map(item => item.compactLinkRenderer.title.simpleText), ['Japanese']);
});

test('the first remote key after a router change can open settings', () => {
    const input = new EventTarget();
    const { tv, installCommandHandler } = startResponses({}, {
        _yttv: { first: { instance: { resolveCommand() {} } } },
        addEventListener: input.addEventListener.bind(input)
    });
    installCommandHandler();

    const received = [];
    const client = { resolveCommand: command => received.push(command.openPopupAction?.uniqueId) };
    tv._yttv = { next: { instance: client } };
    input.addEventListener('keydown', () => client.resolveCommand({ customAction: { action: 'TT_SETTINGS_SHOW' } }));
    input.dispatchEvent(new Event('keydown'));
    assert.deepEqual(received, ['tt-settings']);
});

test('the first confirm key discovers a new router without scanning on every arrow or repeat', () => {
    const input = new EventTarget();
    const popups = [];
    const first = { resolveCommand: command => popups.push(command.openPopupAction?.uniqueId) };
    const { tv, installCommandHandler } = startResponses({}, {
        _yttv: { first: { instance: first } },
        addEventListener: input.addEventListener.bind(input)
    });
    installCommandHandler();

    let lookups = 0;
    const next = { resolveCommand() {} };
    tv._yttv.unrelated = { get instance() { lookups++; return null; } };
    tv._yttv.next = { instance: next };
    function press(keyCode, repeat = false) {
        input.dispatchEvent(Object.assign(new Event('keydown'), { keyCode, repeat }));
    }
    press(40);
    press(40, true);
    assert.equal(lookups, 0);
    press(13);
    next.resolveCommand({ customAction: { action: 'TT_SETTINGS_SHOW' } });
    assert.deepEqual(popups, ['tt-settings']);
    press(13, true);
    press(13);
    assert.equal(lookups, 1);
    input.dispatchEvent(Object.assign(new Event('keyup'), { keyCode: 13 }));
    press(13);
    assert.equal(lookups, 2);
    input.dispatchEvent(new Event('blur'));
    press(13);
    assert.equal(lookups, 3);
});

test('the subtitle menu and nested TV commands reach the intended client once', t => {
    const first = { resolveCommand: t.mock.fn(() => 'first') };
    const second = { resolveCommand: t.mock.fn(() => 'second') };
    const { installCommandHandler } = startResponses({
        enableShowUserLanguage: false, enableShowOtherLanguages: true
    }, { _yttv: { first: { instance: first }, second: { instance: second } } });
    const original = first.resolveCommand;
    installCommandHandler();

    const items = [];
    const subtitle = subtitleMenu(items);
    const context = {};
    const ordinary = { signalAction: { signal: 'POPUP_BACK' } };
    assert.equal(first.resolveCommand({ commandExecutorCommand: { commands: [subtitle, ordinary] } }, context), true);
    const [[shown, receivedContext], rest] = original.mock.calls.map(call => call.arguments);
    assert.equal(subtitleList(shown).items.filter(item => item.overlayMessageRenderer).length, 1);
    assert.equal(receivedContext, context);
    assert.deepEqual(rest, [ordinary, context]);
    assert.deepEqual(items, []);
    assert.equal(second.resolveCommand(ordinary, context), 'second');
    assert.equal(original.mock.callCount(), 2);
});

test('a batch saves each TCE setting once and leaves native TV settings to YouTube', t => {
    const document = {};
    const tv = startTV(t, { sponsorBlockManualSkips: [] }, document);
    const clearCache = t.mock.fn();
    tv.window.h5vcc.tizentube.ClearCache = clearCache;
    const command = (...settingDatas) => tv.window._yttv.test.instance.resolveCommand({
        setClientSettingEndpoint: { settingDatas }
    });
    const setting = (item, value) => ({ clientSettingEnum: { item }, ...value });
    command(
        setting('sponsorBlockManualSkips', { arrayValue: 'intro' }),
        setting('seekInterval', { intValue: '15' }),
        setting('NATIVE_TV_PREFERENCE', { boolValue: true })
    );
    const saved = tv.saved();
    assert.deepEqual(saved.sponsorBlockManualSkips, ['intro']);
    assert.equal(saved.seekInterval, 15);
    assert.equal('NATIVE_TV_PREFERENCE' in saved, false);

    command(setting('I18N_LANGUAGE', { stringValue: 'ja' }));
    assert.match(document.cookie, /^PREF=hl=ja; expires=/);
    assert.deepEqual(tv.signals, ['RELOAD_PAGE']);
    assert.equal(clearCache.mock.callCount(), 0);
    assert.equal('I18N_LANGUAGE' in tv.saved(), false);
});
