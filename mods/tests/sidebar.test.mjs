// SPDX-License-Identifier: GPL-3.0-only

import assert from 'node:assert/strict';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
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
const guide = JSON.stringify({ items: [{ guideSectionRenderer: { items } }] });

test('the sidebar parser preserves other responses and applies the guide settings', async () => {
    const menu = Promise.withResolvers();
    const client = { fetch: () => ({ subscribe: receive => receive(tv.JSON.parse(guide)) }) };
    const { tv, configWrite, showGuideSettings } = startResponses({ disabledSidebarContents: ['search'] }, {
        _yttv: {
            services: { mappings: true, get: () => client },
            router: { instance: { resolveCommand: menu.resolve } }
        }
    });
    const { parse } = tv.JSON;

    for (const value of [null, { items: [] }, { items: [null] }, { items: [{ guideSectionRenderer: {} }] }]) {
        assert.deepEqual(structuredClone(parse(JSON.stringify(value))), value);
    }
    assert.equal(parse('{"n":1}', (key, value) => key === 'n' ? 2 : value).n, 2);
    assert.throws(() => parse('{'), { name: 'SyntaxError' });

    showGuideSettings('disabledSidebarContents');
    const { popup } = (await menu.promise).openPopupAction;
    const panel = popup.overlaySectionRenderer.overlay.overlayTwoPanelRenderer.actionPanel;
    const buttons = panel.overlayPanelRenderer.content.overlayPanelItemListRenderer.items.map(item => item.compactLinkRenderer);
    const checked = buttons.filter(button => button.secondaryIcon.iconType === 'CHECK_BOX');
    assert.deepEqual(Array.from(checked, button => button.title.simpleText), ['Search']);

    for (const [selected, visible] of [
        ['Shorts', ['Search', 'Home', 'Kids']],
        ['Search', ['Home', 'Shorts', 'Kids']],
        ['Home', ['Search', 'Shorts', 'Kids']]
    ]) {
        const button = buttons.find(button => button.title.simpleText === selected);
        const [command] = button.serviceEndpoint.commandExecutorCommand.commands;
        const [setting] = command.setClientSettingEndpoint.settingDatas;
        configWrite(setting.clientSettingEnum.item, [setting.arrayValue]);

        const section = parse(guide).items[0].guideSectionRenderer;
        assert.deepEqual(Array.from(section.items, item => item.guideEntryRenderer.formattedTitle.simpleText), visible);
    }

    configWrite('disabledSidebarContents', []);
    const move = direction => {
        showGuideSettings('MOVE_GUIDE_BUTTON', { item: items[2], direction });
        const section = parse(guide).items[0].guideSectionRenderer;
        return Array.from(section.items, item => item.guideEntryRenderer.formattedTitle.simpleText);
    };
    assert.deepEqual(move('up'), ['Search', 'Shorts', 'Home', 'Kids']);
    assert.deepEqual(move('up'), ['Shorts', 'Search', 'Home', 'Kids']);
    assert.deepEqual(move('down'), ['Search', 'Shorts', 'Home', 'Kids']);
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
    assert.equal(pageSection.items.length, 3);
    assert.equal(pageSection.originalItems.length, 4);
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
    router.resolveCommand(buttons()[1].compactLinkRenderer.serviceEndpoint);
    assert.equal(popups.at(-1).uniqueId, 'tt-move-guide-button-modal');
    const directions = Array.from(buttons(), ({ compactLinkRenderer }) => {
        const [move, back] = compactLinkRenderer.serviceEndpoint.commandExecutorCommand.commands;
        assert.equal(move.customAction.action, 'MOVE_GUIDE_BUTTON');
        assert.equal(back.signalAction.signal, 'POPUP_BACK');
        return move.customAction.parameters.direction;
    });
    assert.deepEqual(directions, ['up', 'down']);
});
