// SPDX-License-Identifier: GPL-3.0-only

import assert from 'node:assert/strict';
import test from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { runInNewContext } from 'node:vm';
import { en, startTV } from './helpers/tvCommands.mjs';
import { startResponses } from './helpers/youtubeResponses.mjs';

const entry = (simpleText, navigationEndpoint) => ({
    guideEntryRenderer: { formattedTitle: { simpleText }, navigationEndpoint }
});
const items = [
    entry('Search', { searchEndpoint: {} }),
    entry('Home', { browseEndpoint: { browseId: 'FEtopics' } }),
    entry('Shorts', { reelWatchEndpoint: {} }),
    entry('Kids', { otherEndpoint: {} })
];
const guideWith = items => JSON.stringify({ items: [{ guideSectionRenderer: { items } }] });
const guide = guideWith(items);
const titles = entries => Array.from(entries, item => item.guideEntryRenderer.formattedTitle.simpleText);

function startSidebar(t, settings, source = guide, document = {}) {
    const tv = startTV(t, settings, document);
    const read = () => tv.window.JSON.parse(source);
    const client = { fetch: () => ({ subscribe: receive => receive(read()) }) };
    tv.window._yttv.services = { mappings: true, get: () => client };
    return { ...tv, section: () => read().items[0].guideSectionRenderer };
}

test('Sidebar items checks visible entries and restores hidden ones without changing other choices', async t => {
    const tv = startSidebar(t, { disabledSidebarContents: ['search'] });
    const { section } = tv;
    tv.openSettings(en.settings.options.navigation.title, 'Sidebar items');
    await setImmediate();

    const checked = () => Array.from(tv.buttons(), item => item.compactLinkRenderer)
        .filter(button => button.secondaryIcon.iconType === 'CHECK_BOX')
        .map(button => button.title.simpleText);
    assert.equal(tv.panel().header.overlayPanelHeaderRenderer.title.simpleText, 'Sidebar items');
    assert.deepEqual(checked(), ['Home', 'Shorts']);
    tv.press('Shorts');
    await setImmediate();
    assert.deepEqual(checked(), ['Home']);
    assert.deepEqual(tv.saved().disabledSidebarContents, ['search', 'shorts']);
    tv.press('Search');
    await setImmediate();
    assert.deepEqual(checked(), ['Search', 'Home']);
    assert.deepEqual(tv.saved().disabledSidebarContents, ['shorts']);
    assert.deepEqual(titles(section().items), ['Search', 'Home', 'Kids']);

    tv.press('Refresh Home');
    await setImmediate();
    assert.deepEqual(checked(), ['Search', 'Home', 'Refresh Home']);
    assert.deepEqual(titles(section().items), ['Search', 'Home', 'Refresh Home', 'Kids']);
    const refresh = section().items[2].guideEntryRenderer;
    tv.window._yttv.test.instance.resolveCommand(refresh.navigationEndpoint);
    assert.deepEqual(tv.signals, [], 'moving focus onto Refresh must not reload the page');
    tv.press('Refresh Home');
    await setImmediate();
    assert.deepEqual(checked(), ['Search', 'Home']);
    assert.deepEqual(titles(section().items), ['Search', 'Home', 'Kids']);
});

test('hiding all channels removes their checkboxes but preserves individual choices and pinned entries', async t => {
    const channel = entry('Channel', { browseEndpoint: { browseId: 'UCexample' } });
    channel.guideEntryRenderer.thumbnail = {};
    const tv = startSidebar(t, {
        disableChannelsOnSidebar: true,
        disabledSidebarContents: ['UCexample'],
        sidebarContentsOrder: ['FEtopics', 'UCexample', { browseId: 'UCpinned', title: 'Pinned' }]
    }, guideWith([items[1], channel]));
    const customize = async () => {
        tv.openSettings(en.settings.options.navigation.title, 'Sidebar items');
        await setImmediate();
    };
    await customize();
    assert.deepEqual(Array.from(tv.buttons(), button => button.compactLinkRenderer.title.simpleText),
        ['Home', 'Refresh Home', 'Pinned']);
    assert.deepEqual(titles(tv.section().items), ['Home', 'Pinned']);
    tv.openSettings(en.settings.options.navigation.title, 'Hide channels');
    await customize();
    assert.equal(tv.expectButton('Channel').compactLinkRenderer.secondaryIcon.iconType, 'CHECK_BOX_OUTLINE_BLANK');
    assert.deepEqual(tv.saved().disabledSidebarContents, ['UCexample']);
    tv.press('Channel');
    await setImmediate();
    assert.deepEqual(titles(tv.section().items), ['Home', 'Channel', 'Pinned']);
});

test('the sidebar parser preserves other responses and applies the guide settings', () => {
    const { tv, configWrite } = startResponses();
    const { parse } = tv.JSON;

    for (const value of [null, { items: [] }, { items: [null] }, { items: [{ guideSectionRenderer: {} }] }]) {
        assert.deepEqual(structuredClone(parse(JSON.stringify(value))), value);
    }
    assert.equal(parse('{"n":1}', (key, value) => key === 'n' ? 2 : value).n, 2);
    assert.throws(() => parse('{'), { name: 'SyntaxError' });

    for (const [selected, visible] of [
        ['shorts', ['Search', 'Home', 'Kids']],
        ['search', ['Home', 'Shorts', 'Kids']],
        ['FEtopics', ['Search', 'Shorts', 'Kids']]
    ]) {
        configWrite('disabledSidebarContents', [selected]);

        const section = parse(guide).items[0].guideSectionRenderer;
        assert.deepEqual(titles(section.items), visible);
    }

    configWrite('showRefreshButtonOnSidebar', true);
    assert.deepEqual(titles(parse(guide).items[0].guideSectionRenderer.items),
        ['Search', 'Shorts', 'Kids', 'sidebar.refresh']);
});

test('the sort menu keeps hidden Refresh available when moving other entries', async t => {
    const listView = { state: {} };
    const panel = {
        get __instance() { return { props: { data: tv.panel() } }; },
        querySelector: () => ({ __instance: listView }),
        querySelectorAll: () => []
    };
    const tv = startSidebar(t, {}, guide, { querySelectorAll: () => [panel] });
    tv.window.requestAnimationFrame = callback => callback();
    tv.openSettings(en.settings.options.navigation.title, 'Sidebar order');
    await setImmediate();
    assert.equal(tv.expectButton('Refresh Home').compactLinkRenderer.subtitle.simpleText, 'Hidden');
    const move = async direction => {
        listView.state.selectedIndex = tv.buttons().indexOf(tv.expectButton('Shorts'));
        tv.press('Shorts');
        tv.press(direction);
        await setImmediate();
        const list = tv.panel().content.overlayPanelItemListRenderer;
        assert.equal(list.items[list.selectedIndex].compactLinkRenderer.title.simpleText, 'Shorts');
        assert.equal(listView.state.selectedIndex, list.selectedIndex);
        assert.ok(tv.popups.at(-1).updateAction);
        return titles(tv.section().items);
    };
    assert.deepEqual(await move('Move up'), ['Search', 'Home', 'Shorts', 'Kids']);
    assert.deepEqual(await move('Move up'), ['Search', 'Shorts', 'Home', 'Kids']);
    assert.deepEqual(await move('Move up'), ['Shorts', 'Search', 'Home', 'Kids']);
    assert.deepEqual(await move('Move down'), ['Search', 'Shorts', 'Home', 'Kids']);
});

test('Refresh follows the current Home and moves past an unavailable profile entry in one step', async t => {
    const tv = startSidebar(t, {
        showRefreshButtonOnSidebar: true,
        sidebarContentsOrder: ['search', 'FEwhat_to_watch', 'FEtopics', 'FEtopics_music', 'shorts']
    });
    const { section } = tv;
    assert.deepEqual(titles(section().items), ['Search', 'Home', 'Refresh Home', 'Shorts', 'Kids']);

    tv.openSettings(en.settings.options.navigation.title, 'Sidebar order');
    await setImmediate();
    tv.press('Refresh Home');
    tv.press('Move down');
    await setImmediate();
    assert.deepEqual(titles(section().items), ['Search', 'Home', 'Shorts', 'Refresh Home', 'Kids']);
    assert.deepEqual(tv.saved().sidebarContentsOrder,
        ['search', 'FEwhat_to_watch', 'FEtopics', 'shorts', 'FEtopics_music', 'refresh']);
    tv.press('Refresh Home');
    tv.press('Move up');
    await setImmediate();
    assert.deepEqual(titles(section().items), ['Search', 'Home', 'Refresh Home', 'Shorts', 'Kids']);
});

test('a cached guide keeps one Refresh after Home or at the end when Home is hidden', () => {
    const home = entry('Home', { browseEndpoint: { browseId: 'FEwhat_to_watch' } });
    const channel = entry('Channel', { browseEndpoint: { browseId: 'UCexample' } });
    channel.guideEntryRenderer.thumbnail = {};
    const source = { items: [{ guideSectionRenderer: { items: [items[0], home, channel, items[2]] } }] };
    const { tv, configWrite } = startResponses({
        sidebarContentsOrder: ['shorts', 'FEwhat_to_watch', 'search'],
        showRefreshButtonOnSidebar: true,
        disableChannelsOnSidebar: true
    });
    const parse = data => tv.JSON.parse(JSON.stringify(data));
    const cached = parse(source);
    const section = parse(cached).items[0].guideSectionRenderer;
    assert.deepEqual(titles(section.items), ['Shorts', 'Home', 'sidebar.refresh', 'Search']);
    assert.deepEqual(titles(section.originalItems), ['Shorts', 'Home', 'sidebar.refresh', 'Search', 'Channel']);
    assert.deepEqual(JSON.parse(tv.localStorage['ytaf-configuration']).sidebarContentsOrder,
        ['shorts', 'FEwhat_to_watch', 'search', 'UCexample']);

    configWrite('disabledSidebarContents', ['FEwhat_to_watch']);
    assert.deepEqual(titles(parse(cached).items[0].guideSectionRenderer.items), ['Shorts', 'Search', 'sidebar.refresh']);
    configWrite('showRefreshButtonOnSidebar', false);
    assert.deepEqual(titles(parse(cached).items[0].guideSectionRenderer.items), ['Shorts', 'Search']);
});

test('only the page parser filters guide entries, including when a client shares its JSON', () => {
    const pageJson = runInNewContext('JSON');
    const { tv, parse } = startResponses({ disabledSidebarContents: ['search'] }, {
        JSON: pageJson, _yttv: { shared: { JSON: pageJson } }
    });
    assert.equal(tv._yttv.shared.JSON.parse, tv.JSON.parse);
    const clientSection = parse(JSON.parse(guide)).items[0].guideSectionRenderer;
    assert.equal(clientSection.items.length, 4);
    assert.equal(clientSection.originalItems, undefined);

    const pageSection = tv.JSON.parse(guide).items[0].guideSectionRenderer;
    assert.deepEqual(titles(pageSection.items), ['Home', 'Shorts', 'Kids']);
    assert.equal(pageSection.originalItems.length, 5);
});

test('a separate client can show and sort Refresh without changing the raw guide', async t => {
    const tv = startTV(t);
    const raw = JSON.parse(guide);
    const client = { fetch: () => ({ subscribe: receive => receive(raw) }) };
    tv.window._yttv.services = { mappings: true, get: () => client };
    tv.openSettings(en.settings.options.navigation.title, 'Sidebar items');
    await setImmediate();
    tv.press('Refresh Home');
    await setImmediate();
    tv.openSettings(en.settings.options.navigation.title, 'Sidebar order');
    await setImmediate();
    tv.press('Refresh Home');
    tv.press('Move up');
    await setImmediate();
    const expected = ['Search', 'Refresh Home', 'Home', 'Shorts', 'Kids'];
    assert.deepEqual(Array.from(tv.buttons(), item => item.compactLinkRenderer.title.simpleText), expected);
    assert.deepEqual(titles(tv.window.JSON.parse(guide).items[0].guideSectionRenderer.items), expected);
    assert.deepEqual(raw, JSON.parse(guide));
});

test('guide options recover after a failed or incomplete response and preserve the move commands', async () => {
    const popups = [];
    let attempts = 0;
    const client = { fetch({ path }) {
        assert.equal(path, '/youtubei/v1/guide');
        return { subscribe(resolve, reject) {
            attempts++;
            if (attempts === 1) reject(new Error('offline'));
            else resolve(attempts === 2 ? { items: [] } : tv.JSON.parse(guide));
        } };
    } };
    const router = { resolveCommand(command) {
        if (command.openPopupAction) popups.push(command.openPopupAction);
    } };
    const { tv, showGuideSettings, installCommandHandler } = startResponses({}, {
        _yttv: { router: { instance: router }, services: { mappings: true, get: () => client } }
    });
    installCommandHandler();
    for (let i = 0; i < 3; i++) await showGuideSettings('sortSidebarContents');
    assert.equal(popups.length, 1);
    const buttons = () => popups.at(-1).popup.overlaySectionRenderer.overlay.overlayTwoPanelRenderer
        .actionPanel.overlayPanelRenderer.content.overlayPanelItemListRenderer.items;
    assert.deepEqual(Array.from(buttons(), item => item.compactLinkRenderer.title.simpleText),
        ['Search', 'Home', 'sidebar.refresh', 'Shorts', 'Kids']);
    router.resolveCommand(buttons()[2].compactLinkRenderer.serviceEndpoint);
    assert.equal(popups.at(-1).uniqueId, 'tt-move-guide-button-modal');
    const directions = Array.from(buttons(), ({ compactLinkRenderer }) => {
        const [move, back] = compactLinkRenderer.serviceEndpoint.commandExecutorCommand.commands;
        assert.equal(move.customAction.action, 'MOVE_GUIDE_BUTTON');
        assert.equal(back.signalAction.signal, 'POPUP_BACK');
        return move.customAction.parameters.direction;
    });
    assert.deepEqual(directions, ['up', 'down']);

    router.resolveCommand(buttons()[1].compactLinkRenderer.serviceEndpoint);
    await setImmediate();
    assert.deepEqual(Array.from(buttons(), item => item.compactLinkRenderer.title.simpleText),
        ['Search', 'Home', 'Shorts', 'sidebar.refresh', 'Kids']);
    const saved = JSON.parse(tv.localStorage['ytaf-configuration']);
    const reopened = startResponses({ ...saved, showRefreshButtonOnSidebar: true });
    assert.deepEqual(titles(reopened.tv.JSON.parse(guide).items[0].guideSectionRenderer.items),
        ['Search', 'Home', 'Shorts', 'sidebar.refresh', 'Kids']);
});

test('the sidebar follows each profile without saving a sort before a manual move', () => {
    const { tv } = startResponses();
    const read = entries => titles(tv.JSON.parse(guideWith(entries)).items[0].guideSectionRenderer.items);
    assert.deepEqual(read([items[1], items[3], items[0]]), ['Home', 'Kids', 'Search']);
    assert.deepEqual(read([items[2], items[0], items[1]]), ['Shorts', 'Search', 'Home']);
    assert.equal(JSON.parse(tv.localStorage['ytaf-configuration']).sidebarContentsOrder, undefined);
});

test('a manually pinned channel stays visible when YouTube also lists it automatically', () => {
    const channel = entry('Channel', { browseEndpoint: { browseId: 'UCexample' } });
    channel.guideEntryRenderer.thumbnail = {};
    const { tv } = startResponses({
        disableChannelsOnSidebar: true,
        sidebarContentsOrder: [{ browseId: 'UCexample', title: 'Channel' }]
    });
    const read = entries => titles(tv.JSON.parse(guideWith(entries)).items[0].guideSectionRenderer.items);
    assert.deepEqual(read([items[1], channel, items[3]]), ['Home', 'Channel', 'Kids']);
    assert.deepEqual(read([items[3], items[1]]), ['Kids', 'Home', 'Channel']);
});

test('unpinning an automatic channel keeps a position chosen after pinning', async t => {
    const channel = entry('Channel', { browseEndpoint: { browseId: 'UCexample' } });
    channel.guideEntryRenderer.thumbnail = {};
    const tv = startSidebar(t, { showChannelSidebarButton: true }, guideWith([items[1], items[2], channel]));
    const toggle = () => tv.run('ADD_OR_REMOVE_CHANNEL_TO_SIDEBAR', { browseId: 'UCexample', title: 'Channel' });
    toggle();
    tv.openSettings('Navigation', 'Sidebar order');
    await setImmediate();
    tv.press('Channel');
    tv.press('Move up');
    await setImmediate();
    assert.deepEqual(titles(tv.section().items), ['Home', 'Channel', 'Shorts']);
    toggle();
    assert.deepEqual(titles(tv.section().items), ['Home', 'Channel', 'Shorts']);
    assert.ok(tv.saved().sidebarContentsOrder.includes('UCexample'));
});

test('a new pin in a sorted sidebar keeps its place if YouTube lists the channel later', async t => {
    const tv = startSidebar(t, {
        showChannelSidebarButton: true, sidebarContentsOrder: ['FEtopics', 'refresh', 'shorts']
    }, guideWith([items[1], items[2]]));
    const toggle = () => tv.run('ADD_OR_REMOVE_CHANNEL_TO_SIDEBAR', { browseId: 'UCexample', title: 'Channel' });
    toggle();
    tv.openSettings('Navigation', 'Sidebar order');
    await setImmediate();
    tv.press('Channel');
    tv.press('Move up');
    await setImmediate();

    const channel = entry('Channel', { browseEndpoint: { browseId: 'UCexample' } });
    channel.guideEntryRenderer.thumbnail = {};
    const automatic = guideWith([items[1], items[2], channel]);
    const read = () => titles(tv.window.JSON.parse(automatic).items[0].guideSectionRenderer.items);
    assert.deepEqual(read(), ['Home', 'Channel', 'Shorts']);
    assert.equal(tv.saved().sidebarContentsOrder.find(item => item.browseId === 'UCexample').ordered, true);
    toggle();
    assert.deepEqual(read(), ['Home', 'Channel', 'Shorts']);
    assert.deepEqual(titles(tv.section().items), ['Home', 'Shorts']);
});

test('channel page actions are opt-in and distinguish manual pins from automatic entries', t => {
    const tv = startTV(t, { sidebarContentsOrder: ['FEtopics', 'UCexample'] });
    const response = {
        contents: { tvBrowseRenderer: { content: { tvSurfaceContentRenderer: {
            header: { channelHeaderRenderer: { title: { simpleText: 'Channel' }, buttons: [] } }
        } } } },
        responseContext: { serviceTrackingParams: [{ params: [{ key: 'browse_id', value: 'UCexample' }] }] }
    };
    const buttons = () => tv.window.JSON.parse(JSON.stringify(response)).contents.tvBrowseRenderer.content
        .tvSurfaceContentRenderer.header.channelHeaderRenderer.buttons;
    assert.equal(buttons().length, 0);
    tv.openSettings('Navigation', 'Add to sidebar button');
    const button = () => buttons()[0].buttonRenderer;
    const toggle = () => tv.window._yttv.test.instance.resolveCommand(button().command);
    assert.equal(button().icon.iconType, 'ADD');
    toggle();
    assert.equal(button().icon.iconType, 'REMOVE');
    assert.deepEqual(tv.saved().sidebarContentsOrder, ['FEtopics', { browseId: 'UCexample', title: 'Channel', ordered: true }]);
    const withPin = tv.window.JSON.parse(guideWith([items[1]]));
    assert.ok(titles(withPin.items[0].guideSectionRenderer.items).includes('Channel'));
    toggle();
    assert.deepEqual(tv.saved().sidebarContentsOrder, ['FEtopics', 'UCexample']);
    const withoutPin = tv.window.JSON.parse(JSON.stringify(withPin));
    assert.ok(!titles(withoutPin.items[0].guideSectionRenderer.items).includes('Channel'));
    assert.equal(button().icon.iconType, 'ADD');
    tv.openSettings('Navigation', 'Add to sidebar button');
    assert.equal(buttons().length, 0);
});
