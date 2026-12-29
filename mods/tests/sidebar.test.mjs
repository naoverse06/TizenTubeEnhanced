// SPDX-License-Identifier: GPL-3.0-only

import assert from 'node:assert/strict';
import test from 'node:test';

const entry = (simpleText, navigationEndpoint) => ({
    guideEntryRenderer: { formattedTitle: { simpleText }, navigationEndpoint }
});
const items = [
    entry('Search', { searchEndpoint: {} }),
    entry('Home', { browseEndpoint: { browseId: 'FEtopics' } }),
    entry('Shorts', { reelWatchEndpoint: {} }),
    entry('Kids', { otherEndpoint: {} })
];
const guide = JSON.stringify({ items: [{ guideSectionRenderer: { items } }] });

test('the sidebar parser preserves other responses and applies the guide settings', async t => {
    const { parse } = JSON;
    t.after(() => {
        JSON.parse = parse;
        delete globalThis.window;
    });
    const menu = Promise.withResolvers();
    const client = { fetch: () => ({ subscribe: receive => receive(JSON.parse(guide)) }) };
    globalThis.window = {
        localStorage: { 'ytaf-configuration': JSON.stringify({ disabledSidebarContents: ['search'] }) },
        _yttv: {
            services: { mappings: true, get: () => client },
            router: { instance: { resolveCommand: menu.resolve } }
        }
    };
    const { configWrite } = await import('../config.js');
    const { default: showGuideSettings } = await import('../ui/sidebarModification.js');
    await import('../ui/customGuideAction.js');

    for (const value of [null, { items: [] }, { items: [null] }, { items: [{ guideSectionRenderer: {} }] }]) {
        assert.deepEqual(JSON.parse(JSON.stringify(value)), value);
    }
    assert.equal(JSON.parse('{"n":1}', (key, value) => key === 'n' ? 2 : value).n, 2);
    assert.throws(() => JSON.parse('{'), SyntaxError);

    showGuideSettings('disabledSidebarContents');
    const { popup } = (await menu.promise).openPopupAction;
    const panel = popup.overlaySectionRenderer.overlay.overlayTwoPanelRenderer.actionPanel;
    const buttons = panel.overlayPanelRenderer.content.overlayPanelItemListRenderer.items.map(item => item.compactLinkRenderer);
    const checked = buttons.filter(button => button.secondaryIcon.iconType === 'CHECK_BOX');
    assert.deepEqual(checked.map(button => button.title.simpleText), ['Search']);

    for (const [selected, visible] of [
        ['Shorts', ['Search', 'Home', 'Kids']],
        ['Search', ['Home', 'Shorts', 'Kids']],
        ['Home', ['Search', 'Shorts', 'Kids']]
    ]) {
        const button = buttons.find(button => button.title.simpleText === selected);
        const [command] = button.serviceEndpoint.commandExecutorCommand.commands;
        const [setting] = command.setClientSettingEndpoint.settingDatas;
        configWrite(setting.clientSettingEnum.item, [setting.arrayValue]);

        const section = JSON.parse(guide).items[0].guideSectionRenderer;
        assert.deepEqual(section.items.map(item => item.guideEntryRenderer.formattedTitle.simpleText), visible);
    }

    configWrite('disabledSidebarContents', []);
    const move = direction => {
        showGuideSettings('MOVE_GUIDE_BUTTON', { item: items[2], direction });
        const section = JSON.parse(guide).items[0].guideSectionRenderer;
        return section.items.map(item => item.guideEntryRenderer.formattedTitle.simpleText);
    };
    assert.deepEqual(move('up'), ['Search', 'Shorts', 'Home', 'Kids']);
    assert.deepEqual(move('up'), ['Shorts', 'Search', 'Home', 'Kids']);
    assert.deepEqual(move('down'), ['Search', 'Shorts', 'Home', 'Kids']);
});
