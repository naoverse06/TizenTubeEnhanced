// SPDX-License-Identifier: GPL-3.0-only

import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { runInNewContext, Script } from 'node:vm';
import { rollup } from 'rollup';
import { string } from 'rollup-plugin-string';

const bundle = await rollup({
    input: fileURLToPath(new URL('../youtube/jsonHooks.js', import.meta.url)),
    plugins: [string({ include: '**/*.svg' })],
    external: ['i18next', 'qrcode-npm']
});
const { output: [hooks] } = await bundle.generate({ format: 'cjs' });
await bundle.close();
const script = new Script(hooks.code, { filename: 'youtube-json.js' });

function startTV(settings = {}) {
    // The hooks replace JSON methods. Keep each TV's globals isolated from Node and other tests.
    const client = { JSON: { parse: JSON.parse } };
    const tv = {
        _yttv: { client },
        localStorage: { 'ytaf-configuration': JSON.stringify(settings) },
        require: () => ({ t: key => key })
    };
    tv.window = tv;
    tv.JSON = runInNewContext('JSON');
    script.runInNewContext(tv);
    const parse = data => client.JSON.parse(JSON.stringify(data));
    return { tv, parse };
}

test('the ad switch controls player ads without changing normal replies or inline playback', () => {
    for (const enableAdBlock of [false, true]) {
        const { tv, parse } = startTV({ enableAdBlock });
        const ad = { adPlacements: [1], adSlots: [2], playerAds: true, videoDetails: { title: 'clip' } };
        const player = parse(ad);
        assert.equal(player.adPlacements.length, enableAdBlock ? 0 : 1);
        assert.equal(player.adSlots.length, enableAdBlock ? 0 : 1);
        assert.equal(player.playerAds, !enableAdBlock);
        assert.equal(player.videoDetails.title, 'clip');
        assert.equal(JSON.stringify(parse({ contents: {} })), '{"contents":{}}');

        const request = { playbackContext: { contentPlaybackContext: {} } };
        const sent = JSON.parse(tv.JSON.stringify(request));
        assert.equal(sent.playbackContext.contentPlaybackContext.isInlinePlaybackNoAd, true);
        assert.equal(request.playbackContext.contentPlaybackContext.isInlinePlaybackNoAd, undefined);
    }
});

test('Shorts only hide the unsubscribed channel button when player patching is enabled', () => {
    for (const [settings, subscribed, visible] of [
        [{}, false, true],
        [{ hideSubscribeButton: true }, false, false],
        [{ hideSubscribeButton: true }, true, true],
        [{ hideSubscribeButton: true }, undefined, true],
        [{ hideSubscribeButton: true, enablePatchingVideoPlayer: false }, false, true]
    ]) {
        const { parse } = startTV(settings);
        const subscribe = { subscribeButtonRenderer: { subscribed } };
        const overlay = { reelPlayerOverlayRenderer: { subscribeButtonRenderer: subscribe } };
        const result = parse({ overlay }).overlay.reelPlayerOverlayRenderer;
        assert.equal(!!result.subscribeButtonRenderer, visible);
    }
});

test('Shorts respect the Like, Dislike and Ask settings independently', () => {
    function panelButton(tag) {
        const showEngagementPanelEndpoint = { identifier: { surface: 'ENGAGEMENT_PANEL_SURFACE_SHORTS', tag } };
        const buttonViewModel = { onTap: { innertubeCommand: { showEngagementPanelEndpoint } } };
        return { reelActionBarButtonViewModel: { buttonViewModel: { buttonViewModel } } };
    }
    const like = { reelActionBarButtonViewModel: { buttonViewModel: { likeButtonViewModel: {} } } };
    const dislike = { reelActionBarButtonViewModel: { buttonViewModel: { dislikeButtonViewModel: {} } } };
    const comments = panelButton('shorts-comments-panel');
    const ask = panelButton('PAyouchat');
    const remix = panelButton('engagement-panel-shorts-remix-handoff');
    const buttons = [like, dislike, comments, ask, remix];
    const buttonBar = { reelActionBarViewModel: { buttonViewModels: buttons } };
    const response = { overlay: { reelPlayerOverlayRenderer: { buttonBar } } };

    for (const [settings, expected] of [
        [{}, [like, dislike, comments, remix]],
        [{ enableAdBlock: false }, [like, dislike, comments, remix]],
        [{ enableAIAskButton: true }, buttons],
        [{ hideLikeButton: true }, [dislike, comments, remix]],
        [{ hideDislikeButton: true, enableAIAskButton: true }, [like, comments, ask, remix]],
        [{ hideLikeButton: true, hideDislikeButton: true }, [comments, remix]],
        [{ enablePatchingVideoPlayer: false, hideLikeButton: true, hideDislikeButton: true }, buttons]
    ]) {
        const { parse } = startTV(settings);
        const result = parse(response).overlay.reelPlayerOverlayRenderer.buttonBar;
        assert.equal(JSON.stringify(result.reelActionBarViewModel.buttonViewModels), JSON.stringify(expected));
    }
});

test('manual skips target the segment end and highlights target the start, even without ad blocking', () => {
    const { tv, parse } = startTV({ enableAdBlock: false, sponsorBlockManualSkips: ['intro'] });
    tv.sponsorblock = { segments: [
        { category: 'intro', segment: [2, 7] },
        { category: 'sponsor', segment: [9, 14] },
        { category: 'poi_highlight', segment: [16, 17] }
    ] };
    const data = parse({
        playerOverlays: { playerOverlayRenderer: {} },
        transportControls: { transportControlsRenderer: { promotedActions: [] } }
    });
    const actions = data.playerOverlays.playerOverlayRenderer.timelyActionRenderers;
    assert.equal(actions.length, 1);
    const skip = actions[0].timelyActionRenderer;
    assert.equal(skip.triggerTimeMs, 2000);
    assert.equal(skip.timeoutMs, 5000);
    const command = skip.actionButtons[0].buttonRenderer.command;
    assert.equal(command.showEngagementPanelEndpoint.customAction.parameters.time, 7);
    const [highlight] = data.transportControls.transportControlsRenderer.promotedActions;
    assert.equal(highlight.button.buttonRenderer.command.customAction.parameters.time, 16);
});

test('additional rows keep the original menus and add queue actions to both video formats', () => {
    const { parse } = startTV();
    const menu = { showMenuCommand: { menu: { menuRenderer: { items: [{ original: true }] } } } };
    const items = [
        { tileRenderer: { style: 'TILE_STYLE_YTLR_DEFAULT', onLongPressCommand: menu } },
        { lockupViewModel: {
            contentType: 'LOCKUP_CONTENT_TYPE_VIDEO',
            rendererContext: { commandContext: { onLongPress: { innertubeCommand: menu } } }
        } }
    ];
    const data = parse({ continuationContents: { horizontalListContinuation: { items } } });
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

test('long presses on both video formats expose both feedback actions to the TV menu', () => {
    const { parse } = startTV();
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
    const data = parse({ contents: { sectionListRenderer: { contents: [
        { shelfRenderer: { content: { horizontalListRenderer: { items } } } }
    ] } } });
    const [tile, lockup] = data.contents.sectionListRenderer.contents[0].shelfRenderer.content.horizontalListRenderer.items;
    for (const [command, params] of [
        [tile.tileRenderer.onLongPressCommand, 'tile-params'],
        [lockup.lockupViewModel.rendererContext.commandContext.onLongPress.innertubeCommand, 'lockup-params']
    ]) {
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

test('browse rows preserve incomplete tiles and filter ads without removing normal videos', () => {
    for (const enableAdBlock of [false, true]) {
        const { parse } = startTV({ enableAdBlock, enablePreviews: false });
        const video = { tileRenderer: { style: 'TILE_STYLE_YTLR_DEFAULT', contentId: 'regular' } };
        const shelves = [
            { adSlotRenderer: {} },
            { shelfRenderer: { content: { horizontalListRenderer: { items: [video] } } } }
        ];
        const content = { sectionListRenderer: { contents: shelves } };
        const data = parse({ contents: { tvBrowseRenderer: { content: { tvSurfaceContentRenderer: { content } } } } });
        const page = data.contents.tvBrowseRenderer.content.tvSurfaceContentRenderer.content;
        const rows = page.sectionListRenderer.contents;
        assert.equal(rows.length, enableAdBlock ? 1 : 2);
        const items = rows.at(-1).shelfRenderer.content.horizontalListRenderer.items;
        assert.equal(JSON.stringify(items), JSON.stringify([video]));
    }
});

test('Home refreshes and additional sections keep the same ad filtering as the initial page', () => {
    const ad = { adSlotRenderer: {} };
    const video = { tileRenderer: { contentId: 'regular' } };
    const shelf = { shelfRenderer: { content: { horizontalListRenderer: { items: [ad, ad, video] } } } };
    const refresh = { buttonRenderer: { text: 'Refresh' } };
    const contents = [ad, shelf, ad, ad, refresh];
    for (const enableAdBlock of [false, true]) {
        const { parse } = startTV({ enableAdBlock, enablePreviews: false });
        const direct = parse({ contents: { sectionListRenderer: { contents } } });
        const more = parse({ continuationContents: { sectionListContinuation: { contents } } });
        for (const rows of [more.continuationContents.sectionListContinuation, direct.contents.sectionListRenderer]) {
            assert.deepEqual(Array.from(rows.contents, row => Object.keys(row)[0]), enableAdBlock
                ? ['shelfRenderer', 'buttonRenderer']
                : ['adSlotRenderer', 'shelfRenderer', 'adSlotRenderer', 'adSlotRenderer', 'buttonRenderer']);
            if (enableAdBlock) {
                const list = rows.contents[0].shelfRenderer.content.horizontalListRenderer;
                assert.equal(JSON.stringify(list.items), JSON.stringify([video]));
            }
        }
    }
});

test('loading more videos in a Home row removes consecutive ad slots and keeps the next page', () => {
    const { parse } = startTV();
    const video = { tileRenderer: { contentId: 'regular' } };
    const items = [{ adSlotRenderer: {} }, { adSlotRenderer: {} }, video];
    const continuations = [{ nextContinuationData: { continuation: 'next' } }];
    const data = parse({ continuationContents: { horizontalListContinuation: { items, continuations } } });
    const row = data.continuationContents.horizontalListContinuation;
    assert.equal(JSON.stringify(row), JSON.stringify({ items: [video], continuations }));
});
