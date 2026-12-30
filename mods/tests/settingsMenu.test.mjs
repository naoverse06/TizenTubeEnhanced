// SPDX-License-Identifier: GPL-3.0-only

import assert from 'node:assert/strict';
import test from 'node:test';
import { setImmediate } from 'node:timers/promises';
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

test('Hide Previous and Next starts unchecked and saves the switch when the menu reopens', t => {
    const tv = startTV(t, { enablePreviousNextButtons: true });
    const player = en.settings.options.videoPlayer;
    const open = () => tv.openSettings(player.label, player.options.patching.title);
    const title = 'Hide Previous and Next Buttons';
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

test('saved empty manual skips stay empty and disabling a category keeps its manual choice', t => {
    const tv = startTV(t, { sponsorBlockManualSkips: [], enableSponsorBlockIntro: false });
    const sb = en.settings.options.sponsorblock;
    tv.openSettings(sb.label, sb.options.manualSkip);
    assert.ok(tv.buttons().every(button => button.compactLinkRenderer.secondaryIcon.iconType === 'CHECK_BOX_OUTLINE_BLANK'));
    tv.press(sb.options.categories.intro);
    assert.deepEqual(tv.saved().sponsorBlockManualSkips, ['intro']);
    assert.equal(tv.saved().enableSponsorBlockIntro, false);
    tv.openSettings(sb.label, sb.options.segments);
    tv.press(sb.options.categories.intro);
    assert.equal(tv.saved().enableSponsorBlockIntro, true);
    assert.deepEqual(tv.saved().sponsorBlockManualSkips, ['intro']);
});

function subtitleMenu(items) {
    const overlayPanelRenderer = { content: { overlayPanelItemListRenderer: { items } } };
    return { openPopupAction: {
        uniqueId: 'CLIENT_OVERLAY_TYPE_CAPTIONS_AUTO_TRANSLATE',
        popup: { overlaySectionRenderer: { overlay: {
            overlayTwoPanelRenderer: { actionPanel: { overlayPanelRenderer } }
        } } }
    } };
}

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
    client.resolveCommand = command => received.push(command.openPopupAction?.uniqueId);
    t.mock.timers.tick(250);

    client.resolveCommand({ customAction: { action: 'TT_SETTINGS_SHOW' } });
    assert.deepEqual(received, ['tt-settings']);
    const items = [];
    client.resolveCommand(subtitleMenu(items));
    assert.deepEqual(items.map(item => item.compactLinkRenderer.title.simpleText), ['Japanese']);
    client.resolveCommand(subtitleMenu(items));
    assert.equal(items.length, 1);
    configWrite('enableShowUserLanguage', false);
    const disabled = [];
    client.resolveCommand(subtitleMenu(disabled));
    assert.deepEqual(disabled, []);
});

test('settings and subtitle choices survive a replacement command router without repeating startup', t => {
    t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
    const router = { instance: { resolveCommand() {} } };
    const other = { instance: { resolveCommand() {} } };
    const { installCommandHandler } = startResponses({}, {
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
    const items = [];
    const menu = subtitleMenu(items);
    router.instance.resolveCommand(menu);
    assert.deepEqual(items.map(item => item.compactLinkRenderer.title.simpleText), ['Japanese']);
    assert.deepEqual(forward.mock.calls.map(call => call.arguments), [[menu]]);
    assert.equal(startup.mock.callCount(), 1);
});

test('new routers get settings and subtitle commands while the first router stays active', t => {
    t.mock.timers.enable({ apis: ['setInterval'] });
    const popups = [];
    const first = { resolveCommand: command => popups.push(command.openPopupAction?.uniqueId) };
    const { tv, installCommandHandler } = startResponses({}, {
        _yttv: { first: { instance: first }, pending: {} }, yt: { config_: { GL: 'JP' } },
        document: { querySelector: () => null }, setInterval, clearInterval
    });
    installCommandHandler();

    const settings = { resolveCommand() {} };
    const subtitles = { resolveCommand() {} };
    tv._yttv.second = { instance: settings };
    tv._yttv.pending.instance = subtitles;
    t.mock.timers.tick(2000);

    settings.resolveCommand({ customAction: { action: 'TT_SETTINGS_SHOW' } });
    assert.deepEqual(popups, ['tt-settings']);
    const items = [];
    subtitles.resolveCommand(subtitleMenu(items));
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
    assert.equal(items.filter(item => item.overlayMessageRenderer).length, 1);
    assert.deepEqual(original.mock.calls.map(call => call.arguments), [[subtitle, context], [ordinary, context]]);
    assert.equal(second.resolveCommand(ordinary, context), 'second');
    assert.equal(original.mock.callCount(), 2);
});

test('a batch saves each TCE setting once and leaves native TV settings to YouTube', t => {
    const document = {};
    const tv = startTV(t, { sponsorBlockManualSkips: [] }, document);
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
    assert.equal('I18N_LANGUAGE' in tv.saved(), false);
});
