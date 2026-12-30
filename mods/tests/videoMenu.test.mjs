// SPDX-License-Identifier: GPL-3.0-only

import assert from 'node:assert/strict';
import test from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { en, startTV } from './helpers/tvCommands.mjs';
import { startResponses } from './helpers/youtubeResponses.mjs';

test('additional rows add queue actions to existing menus only when long-press actions are enabled', () => {
    const { parse, configWrite } = startResponses();
    const menu = { showMenuCommand: { menu: { menuRenderer: { items: [{ original: true }] } } } };
    const items = [
        { tileRenderer: { style: 'TILE_STYLE_YTLR_DEFAULT', onLongPressCommand: menu } },
        { lockupViewModel: {
            contentType: 'LOCKUP_CONTENT_TYPE_VIDEO',
            rendererContext: { commandContext: { onLongPress: { innertubeCommand: menu } } }
        } }
    ];
    const row = { continuationContents: { horizontalListContinuation: { items } } };
    assert.deepEqual(structuredClone(parse(row)), row);
    configWrite('enableLongPress', true);
    const data = parse(row);
    const [tile, result] = data.continuationContents.horizontalListContinuation.items;
    const menus = [
        tile.tileRenderer.onLongPressCommand,
        result.lockupViewModel.rendererContext.commandContext.onLongPress.innertubeCommand
    ];
    for (const entry of menus) {
        const [original, queue] = entry.showMenuCommand.menu.menuRenderer.items;
        assert.equal(original.original, true);
        const endpoint = queue.menuServiceItemRenderer.serviceEndpoint;
        assert.equal(endpoint.playlistEditEndpoint.customAction.action, 'ADD_TO_QUEUE');
    }
});

test('long presses keep YouTube panels by default and expose both feedback actions when enabled', () => {
    const panel = params => ({ showEngagementPanelEndpoint: {
        identifier: { tag: 'PAcontext_menu' }, globalConfiguration: { params }
    } });
    const items = [
        { tileRenderer: {
            style: 'TILE_STYLE_YTLR_DEFAULT', contentId: 'tile',
            metadata: { tileMetadataRenderer: {
                lines: [{ lineRenderer: { items: [{ lineItemRenderer: { text: { simpleText: 'Channel' } } }] } }]
            } },
            header: { tileHeaderRenderer: { thumbnail: { thumbnails: [] } } },
            onSelectCommand: { watchEndpoint: { videoId: 'tile' } },
            onLongPressCommand: panel('tile-params')
        } },
        { lockupViewModel: {
            contentType: 'LOCKUP_CONTENT_TYPE_VIDEO', contentId: 'lockup',
            metadata: { lockupMetadataViewModel: { metadata: { contentMetadataViewModel: {
                metadataRows: [{ metadataParts: [{ text: { content: 'Channel' } }] }]
            } } } },
            contentImage: { thumbnailViewModel: { image: { sources: [] } } },
            rendererContext: { commandContext: {
                onTap: { innertubeCommand: { watchEndpoint: { videoId: 'lockup' } } },
                onLongPress: { innertubeCommand: panel('lockup-params') }
            } }
        } }
    ];
    function menus(settings) {
        const data = startResponses(settings).parse({ contents: { sectionListRenderer: { contents: [
            { shelfRenderer: { content: { horizontalListRenderer: { items } } } }
        ] } } });
        const [tile, lockup] = data.contents.sectionListRenderer.contents[0].shelfRenderer.content.horizontalListRenderer.items;
        return [
            [tile.tileRenderer.onLongPressCommand, 'tile-params'],
            [lockup.lockupViewModel.rendererContext.commandContext.onLongPress.innertubeCommand, 'lockup-params']
        ];
    }
    for (const [command, params] of menus()) {
        assert.deepEqual(structuredClone(command), panel(params));
    }
    items[1].lockupViewModel.rendererContext.commandContext.onTap.innertubeCommand.watchEndpoint.playlistId = 'WL';
    for (const [command, params] of menus({ enableLongPress: true })) {
        const { contentId, menu } = command.showMenuCommand;
        const inWatchLater = contentId === 'lockup';
        const labels = Array.from(menu.menuRenderer.items, item =>
            (item.menuServiceItemRenderer ?? item.menuNavigationItemRenderer).text.runs[0].text);
        assert.deepEqual(labels, [
            'videoMenu.play', inWatchLater ? 'videoMenu.removeFromWatchLater' : 'videoMenu.saveToWatchLater',
            'videoMenu.saveToPlaylist', 'videoMenu.addToQueue', 'videoMenu.goToChannel',
            'videoMenu.notInterested', 'videoMenu.dontRecommendChannel'
        ]);
        const edit = menu.menuRenderer.items[1].menuServiceItemRenderer.serviceEndpoint.playlistEditEndpoint;
        assert.equal(edit.playlistId, 'WL');
        assert.deepEqual(structuredClone(edit.actions), inWatchLater
            ? [{ removedVideoId: contentId, action: 'ACTION_REMOVE_VIDEO_BY_VIDEO_ID' }]
            : [{ addedVideoId: contentId, action: 'ACTION_ADD_VIDEO' }]);

        // Android TV skips service items with only a top-level customAction.
        const actions = Array.from(command.showMenuCommand.menu.menuRenderer.items, item => {
            const service = item.menuServiceItemRenderer;
            const custom = service?.serviceEndpoint?.playlistEditEndpoint?.customAction;
            if (!custom?.parameters?.panelId) return;
            return [service.text.runs[0].text, custom.action, custom.parameters.panelId, custom.parameters.params];
        }).filter(Boolean);
        assert.deepEqual(actions, [
            ['videoMenu.notInterested', 'NOT_INTERESTED', 'PAcontext_menu', params],
            ['videoMenu.dontRecommendChannel', 'DONT_RECOMMEND_CHANNEL', 'PAcontext_menu', params]
        ]);
    }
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

test('Go to channel uses the active identity and both card formats, even after a failed request', async () => {
    const requests = [];
    const opened = [];
    const channel = { browseEndpoint: { browseId: 'channel' } };
    const owner = { videoOwnerRenderer: { navigationEndpoint: channel } };
    const section = { itemSectionRenderer: { contents: [{ videoMetadataRenderer: { owner } }] } };
    const reply = { contents: { singleColumnWatchNextResults: { results: { results: { contents: [section] } } } } };
    function services(identity) {
        const client = { fetch(request) {
            requests.push([request.identity, request.path, request.payload.videoId, request.payload.params]);
            return { subscribe(resolve, reject) {
                if (requests.length === 1) reject(new Error('offline'));
                else resolve(reply);
            } };
        } };
        return { mappings: true, get: key => key === 'CurrentIdentityService' ? { get: () => identity } : client };
    }
    const player = { resolveCommand: command => opened.push(command) };
    const { tv, installCommandHandler } = startResponses({}, {
        _yttv: { player: { instance: player }, services: services('first') }
    });
    installCommandHandler();
    async function open(parameters) {
        player.resolveCommand({ customAction: { action: 'GO_TO_CHANNEL', parameters } });
        await setImmediate();
    }
    const tile = { tileRenderer: {
        contentId: 'tile', onSelectCommand: { watchEndpoint: { params: 'tile-params' } }
    } };
    await open({ tileRenderer: { contentId: 'incomplete' } });
    await open(tile);
    assert.deepEqual(opened, []);
    tv._yttv.services = services('second');
    await open(tile);
    const onTap = { innertubeCommand: { watchEndpoint: { params: 'lockup-params' } } };
    await open({ lockupViewModel: { contentId: 'lockup', rendererContext: { commandContext: { onTap } } } });
    assert.deepEqual(requests, [
        ['first', '/youtubei/v1/next', 'tile', 'tile-params'],
        ['second', '/youtubei/v1/next', 'tile', 'tile-params'],
        ['second', '/youtubei/v1/next', 'lockup', 'lockup-params']
    ]);
    assert.deepEqual(opened, [channel, channel]);
});
