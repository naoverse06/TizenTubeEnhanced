// SPDX-License-Identifier: GPL-3.0-only

import assert from 'node:assert/strict';
import test from 'node:test';
import { setImmediate } from 'node:timers/promises';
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

function startTV(settings = {}, globals = {}) {
    // The hooks replace JSON methods. Keep each TV's globals isolated from Node and other tests.
    const client = { JSON: { parse: JSON.parse } };
    const tv = {
        localStorage: { 'ytaf-configuration': JSON.stringify(settings) },
        require: () => ({ t: key => key }),
        ...globals,
        _yttv: { client, ...globals._yttv }
    };
    tv.window = tv;
    tv.JSON = runInNewContext('JSON');
    script.runInNewContext(tv);
    const parse = data => client.JSON.parse(JSON.stringify(data));
    return { tv, parse };
}

test('AiSList filters before the queue is added and respects per-page switches and continuations', async t => {
    const high = 'UC' + 'a'.repeat(22);
    const moderate = 'UC' + 'b'.repeat(22);
    const tile = channelId => ({ tileRenderer: { channelId, contentId: 'a-b_1234567' } });
    const queue = { videos: [tile(high)] };
    const items = [tile(high), tile(moderate), { continuationItemRenderer: { token: 'more' } }];
    const location = { hash: '#/search?q=private' };
    const fetch = t.mock.fn(async url => {
        const id = url.includes('warnlist') ? moderate : high;
        return new Response(url.includes('channelids') ? id : '@example');
    });
    const globals = { location, fetch, queuedVideos: queue, setTimeout: () => 0, clearTimeout() {} };
    const more = { continuationContents: { gridContinuation: { items, selectedIndex: 2 } } };
    assert.equal(startTV({}, globals).parse(more).continuationContents.gridContinuation.items.length, 3);
    assert.equal(fetch.mock.callCount(), 0);
    const { parse } = startTV({
        enableAiChannelFilter: true, aiChannelIncludeWarnlist: true, aiChannelWarnSearch: false,
        enableAdBlock: false, enablePreviews: false
    }, globals);
    await setImmediate();
    const grid = parse(more).continuationContents.gridContinuation;
    assert.equal(JSON.stringify(grid.items), JSON.stringify(items.slice(1)));
    assert.equal(grid.selectedIndex, 0);
    location.hash = '#/browse?c=FEsubscriptions';
    assert.equal(parse(more).continuationContents.gridContinuation.items.length, 3);
    location.hash = '#/browse?c=FEwhat_to_watch';
    const append = { appendContinuationItemsAction: { continuationItems: items } };
    const [filtered] = parse({ onResponseReceivedActions: [append] }).onResponseReceivedActions;
    assert.equal(filtered.appendContinuationItemsAction.continuationItems[0].continuationItemRenderer.token, 'more');
    location.hash = '#/watch?v=a-b_1234567';
    const shelf = { shelfRenderer: { content: { horizontalListRenderer: { items: [tile(high)] } } } };
    const watch = { pivot: { sectionListRenderer: { contents: [shelf] } }, playlist: { contents: [tile(high)] } };
    const results = parse({ contents: { singleColumnWatchNextResults: watch } }).contents.singleColumnWatchNextResults;
    assert.equal(results.playlist.contents.length, 1);
    const rows = results.pivot.sectionListRenderer.contents;
    assert.equal(rows.length, 1);
    assert.equal(rows[0].shelfRenderer.content.horizontalListRenderer.items[1].tileRenderer.channelId, high);
    assert.equal(fetch.mock.callCount(), 4);
    for (const { arguments: [url, options] } of fetch.mock.calls) {
        assert.match(url, /^https:\/\/raw\.githubusercontent\.com\/Override92\/AiSList\/main\/AiSList\/aislist_(block|warn)list(_channelids)?\.txt$/);
        assert.equal(options.credentials, 'omit');
        assert.equal(options.redirect, 'error');
        assert.equal(options.referrerPolicy, 'no-referrer');
    }
});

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

test('DeArrow requires a new opt-in even when the old default was saved', async t => {
    const localStorage = { 'ytaf-configuration': '{"enableDeArrow":true,"enableShorts":false}' };
    globalThis.window = { localStorage };
    t.after(() => { delete globalThis.window; });
    const { configRead, configWrite } = await import('../config.js');
    assert.equal(configRead('enableDeArrow'), false);
    assert.equal(configRead('enableShorts'), false);
    const fetch = t.mock.fn(async () => Response.json({
        titles: [{ title: 'Community title', votes: 5 }], thumbnails: [{ timestamp: 0, votes: 1 }]
    }));
    const tileRenderer = {
        style: 'TILE_STYLE_YTLR_DEFAULT', contentType: 'TILE_CONTENT_TYPE_VIDEO', contentId: 'a-b_1234567',
        metadata: { tileMetadataRenderer: { title: { simpleText: 'Original' } } },
        header: { tileHeaderRenderer: { thumbnail: { thumbnails: [{ url: 'original.jpg' }] } } }
    };
    const lockupViewModel = {
        contentType: 'LOCKUP_CONTENT_TYPE_VIDEO', contentId: 'other_vid02',
        metadata: { lockupMetadataViewModel: { title: { content: 'Original' } } },
        contentImage: { thumbnailViewModel: { image: { sources: [{ url: 'original.jpg' }] } } }
    };
    const items = [
        { tileRenderer }, { lockupViewModel }, { tileRenderer },
        { lockupViewModel: { ...lockupViewModel, contentType: 'LOCKUP_CONTENT_TYPE_PLAYLIST' } },
        { tileRenderer: { ...tileRenderer, contentType: 'TILE_CONTENT_TYPE_SHORTS' } },
        { tileRenderer: { ...tileRenderer, contentId: 'invalid&id' } }
    ];
    const row = settings => startTV(settings, { fetch, setTimeout, clearTimeout }).parse({
        continuationContents: { horizontalListContinuation: { items } }
    }).continuationContents.horizontalListContinuation.items;
    row({});
    row({ enableDeArrow: true, enableDeArrowThumbnails: true });
    await setImmediate();
    assert.equal(fetch.mock.callCount(), 0);
    configWrite('enableDeArrow', true);
    const titles = row(JSON.parse(localStorage['ytaf-configuration']));
    await setImmediate();
    assert.deepEqual(fetch.mock.calls.map(call => call.arguments[0]), [
        'https://sponsor.ajay.app/api/branding?videoID=a-b_1234567',
        'https://sponsor.ajay.app/api/branding?videoID=other_vid02'
    ]);
    for (const { arguments: [, options] } of fetch.mock.calls) {
        assert.equal(options.credentials, 'omit');
        assert.equal(options.referrerPolicy, 'no-referrer');
    }
    assert.equal(titles[0].tileRenderer.metadata.tileMetadataRenderer.title.simpleText, 'Community title');
    assert.equal(titles[1].lockupViewModel.metadata.lockupMetadataViewModel.title.content, 'Community title');
    assert.equal(titles[2].tileRenderer.header.tileHeaderRenderer.thumbnail.thumbnails[0].url, 'original.jpg');
    assert.equal(titles[3].lockupViewModel.metadata.lockupMetadataViewModel.title.content, 'Original');
    configWrite('enableDeArrowThumbnails', true);
    const images = row(JSON.parse(localStorage['ytaf-configuration']));
    await setImmediate();
    assert.equal(images[1].lockupViewModel.contentImage.thumbnailViewModel.image.sources[0].url,
        'https://dearrow-thumb.ajay.app/api/v1/getThumbnail?videoID=other_vid02&time=0');
    configWrite('enableDeArrow', false);
    row(JSON.parse(localStorage['ytaf-configuration']));
    await setImmediate();
    assert.equal(fetch.mock.callCount(), 4);
});

test('a late DeArrow title updates the matching TV card without changing a recycled card', async () => {
    const tileRenderer = {
        contentType: 'TILE_CONTENT_TYPE_VIDEO', contentId: 'a-b_1234567',
        metadata: { tileMetadataRenderer: { title: { simpleText: 'Original' } } }
    };
    const titles = ['Original', 'Original', 'Different', 'Original', 'Original'].map(textContent => ({ textContent }));
    const cards = titles.map((title, i) => ({
        data: i === 3 ? undefined : i === 1 ? { contentId: 'other_vid02' } : tileRenderer,
        querySelector(selector) {
            if (selector.includes('yt-formatted-string')) return title;
            if (i === 3 || i === 4) {
                const id = i === 3 ? 'a-b_1234567' : 'other_vid02';
                return { style: { backgroundImage: 'url("https://i.ytimg.com/vi/' + id + '/default.jpg")' } };
            }
        }
    }));
    const request = Promise.withResolvers();
    const { parse } = startTV({ enableDeArrow: true, deArrowOptIn: true }, {
        fetch: () => request.promise, document: { querySelectorAll: () => cards }, setTimeout, clearTimeout
    });
    const response = parse({ contents: { gridRenderer: { items: [{ tileRenderer }] } } });
    const tile = response.contents.gridRenderer.items[0].tileRenderer;
    assert.equal(tile.metadata.tileMetadataRenderer.title.simpleText, 'Original');
    request.resolve(Response.json({ titles: [{ title: 'Replacement', locked: true }] }));
    await setImmediate();
    assert.equal(tile.metadata.tileMetadataRenderer.title.simpleText, 'Replacement');
    assert.deepEqual(titles.map(t => t.textContent), ['Replacement', 'Original', 'Different', 'Replacement', 'Original']);
});

test('DeArrow updates an already rendered search result using its thumbnail video ID', async () => {
    const title = { textContent: 'Original' };
    const image = { style: { backgroundImage: 'url("https://i.ytimg.com/vi_webp/a-b_1234567/default.webp")' } };
    const card = {
        tagName: 'YT-LOCKUP-VIEW-MODEL',
        querySelector(selector) {
            if (selector.includes('yt-core-attributed-string')) return title;
            if (selector.includes('thumbnail image')) return image;
        }
    };
    const lockupViewModel = {
        contentType: 'LOCKUP_CONTENT_TYPE_VIDEO', contentId: 'a-b_1234567',
        metadata: { lockupMetadataViewModel: { title: { content: 'Original' } } },
        contentImage: { thumbnailViewModel: { image: { sources: [] } } }
    };
    const { parse } = startTV({ enableDeArrow: true, deArrowOptIn: true, enableDeArrowThumbnails: true }, {
        document: { querySelectorAll: selector => selector.includes('yt-lockup-view-model') ? [card] : [] },
        fetch: async () => Response.json({ titles: [{ title: 'New', votes: 1 }], thumbnails: [{ timestamp: 12, votes: 2 }] })
    });
    parse({ contents: { gridRenderer: { items: [{ lockupViewModel }] } } });
    await setImmediate();
    assert.equal(title.textContent, 'New');
    assert.match(image.style.backgroundImage, /getThumbnail\?videoID=a-b_1234567&time=12/);
});

test('disabling Shorts skips consecutive shelves and filters initial and additional videos alike', () => {
    const video = { tileRenderer: { contentType: 'TILE_CONTENT_TYPE_VIDEO', contentId: 'normal' } };
    const next = { continuationItemRenderer: { token: 'more' } };
    const items = [
        { lockupViewModel: { contentType: 'LOCKUP_CONTENT_TYPE_SHORT' } },
        { tileRenderer: { tvhtml5ShelfRendererType: 'TVHTML5_TILE_RENDERER_TYPE_SHORTS' } },
        video,
        { tileRenderer: { onSelectCommand: { reelWatchEndpoint: {} } } },
        { tileRenderer: { contentType: 'TILE_CONTENT_TYPE_SHORTS' } }, next
    ];
    const shelf = { content: { horizontalListRenderer: { items } } };
    const shorts = { shelfRenderer: { ...shelf, tvhtml5ShelfRendererType: 'TVHTML5_SHELF_RENDERER_TYPE_SHORTS' } };
    const contents = [shorts, shorts, { shelfRenderer: shelf }];
    for (const enableShorts of [false, true]) {
        const { parse } = startTV({ enableShorts, enablePreviews: false });
        const initial = parse({ contents: { sectionListRenderer: { contents } } });
        const rows = initial.contents.sectionListRenderer.contents;
        assert.equal(rows.length, enableShorts ? 3 : 1);
        const more = parse({ continuationContents: { horizontalListContinuation: { items, continuations: ['next'] } } });
        const row = more.continuationContents.horizontalListContinuation;
        assert.equal(row.continuations[0], 'next');
        const grid = parse({ continuationContents: { gridContinuation: { items } } });
        for (const list of [rows.at(-1).shelfRenderer.content.horizontalListRenderer, row, grid.continuationContents.gridContinuation]) {
            assert.equal(JSON.stringify(list.items), JSON.stringify(enableShorts ? items : [video, next]));
        }
    }
});

test('appended results respect the Shorts switch and keep other actions and continuation tokens', () => {
    const video = { tileRenderer: { contentType: 'TILE_CONTENT_TYPE_VIDEO', contentId: 'normal' } };
    const short = { lockupViewModel: { contentType: 'LOCKUP_CONTENT_TYPE_SHORT' } };
    const next = { continuationItemRenderer: { token: 'more' } };
    const shelf = { shelfRenderer: { tvhtml5ShelfRendererType: 'TVHTML5_SHELF_RENDERER_TYPE_SHORTS' } };
    const section = items => ({ itemSectionRenderer: { contents: [
        { shelfRenderer: { content: { horizontalListRenderer: { items } } } }
    ] } });
    const append = continuationItems => ({ appendContinuationItemsAction: { targetId: 'results', continuationItems } });
    const other = { unrelatedAction: { items: [short] } };
    const actions = [other, append([short, video, next]), append([shelf, section([short, video]), next])];
    for (const enableShorts of [false, true]) {
        const { parse } = startTV({ enableShorts });
        const result = parse({ onResponseReceivedActions: actions });
        const filtered = [other, append([video, next]), append([section([video]), next])];
        assert.equal(JSON.stringify(result.onResponseReceivedActions), JSON.stringify(enableShorts ? actions : filtered));
    }
});

test('hiding Shorts keeps the same video selected in rows, grids and appended shelves', () => {
    const short = { tileRenderer: { contentType: 'TILE_CONTENT_TYPE_SHORTS' } };
    const [a, b, c] = ['A', 'B', 'C'].map(contentId => ({ tileRenderer: { contentId } }));
    const { parse } = startTV({ enableShorts: false });
    const list = { items: [short, a, b, c], selectedIndex: 2 };
    const shelf = { shelfRenderer: { content: { horizontalListRenderer: list } } };
    const response = parse({
        contents: { gridRenderer: list },
        continuationContents: { horizontalListContinuation: list },
        onResponseReceivedActions: [{ appendContinuationItemsAction: { continuationItems: [shelf] } }]
    });
    const [appended] = response.onResponseReceivedActions[0].appendContinuationItemsAction.continuationItems;
    for (const row of [response.contents.gridRenderer, response.continuationContents.horizontalListContinuation,
        appended.shelfRenderer.content.horizontalListRenderer]) {
        assert.equal(row.items[row.selectedIndex].tileRenderer.contentId, 'B');
    }
    const empty = parse({ contents: { gridRenderer: { items: [short], selectedIndex: 0 } } });
    assert.equal(empty.contents.gridRenderer.selectedIndex, 0);
});

test('watched videos are hidden only when enabled on the current page and selection is preserved', () => {
    const ad = { adSlotRenderer: {} };
    const short = { tileRenderer: { contentType: 'TILE_CONTENT_TYPE_SHORTS' } };
    const watched = { tileRenderer: { header: { tileHeaderRenderer: { thumbnailOverlays: [
        { thumbnailOverlayResumePlaybackRenderer: { percentDurationWatched: 100 } }
    ] } } } };
    const [a, b, c] = ['A', 'B', 'C'].map(contentId => ({ tileRenderer: { contentId } }));
    for (const [settings, hash, expected] of [
        [{}, '#/', [watched, a, b, c]],
        [{ enableHideWatchedVideos: false }, '#/', [watched, a, b, c]],
        [{ enableHideWatchedVideos: true }, '#/', [a, b, c]],
        [{ enableHideWatchedVideos: true, enableAdBlock: false }, '#/', [a, b, c]],
        [{ enableHideWatchedVideos: true }, '#/search', [watched, a, b, c]]
    ]) {
        const { parse } = startTV({ enableShorts: false, hideWatchedVideosPages: ['home'], ...settings },
            { location: { hash } });
        const row = { items: [ad, short, watched, a, b, c], selectedIndex: 4 };
        const result = parse({ continuationContents: { horizontalListContinuation: row } });
        const list = result.continuationContents.horizontalListContinuation;
        assert.equal(JSON.stringify(list.items), JSON.stringify(expected));
        assert.equal(list.items[list.selectedIndex]?.tileRenderer.contentId, 'B');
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

test('Shorts respect the Like, Dislike, Save and Ask settings independently', () => {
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
    const innertubeCommand = { openClientOverlayAction: { type: 'CLIENT_OVERLAY_TYPE_ADD_TO_PLAYLIST' } };
    const save = { reelActionBarButtonViewModel: { buttonViewModel: { buttonViewModel: { onTap: { innertubeCommand } } } } };
    const buttons = [like, dislike, comments, ask, save, remix];
    const buttonBar = { reelActionBarViewModel: { buttonViewModels: buttons } };
    const response = { overlay: { reelPlayerOverlayRenderer: { buttonBar } } };
    const hideAll = { hideLikeButton: true, hideDislikeButton: true, hideSaveButton: true, hideAIAskButton: true };

    for (const [settings, expected] of [
        [{}, buttons],
        [{ hideAIAskButton: true }, [like, dislike, comments, save, remix]],
        [{ enableAdBlock: false, hideAIAskButton: true }, [like, dislike, comments, save, remix]],
        [{ hideLikeButton: true }, [dislike, comments, ask, save, remix]],
        [{ hideDislikeButton: true }, [like, comments, ask, save, remix]],
        [{ hideSaveButton: true }, [like, dislike, comments, ask, remix]],
        [hideAll, [comments, remix]],
        [{ ...hideAll, enablePatchingVideoPlayer: false }, buttons]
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
        const data = startTV(settings).parse({ contents: { sectionListRenderer: { contents: [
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
    for (const [command, params] of menus({ enableLongPress: true })) {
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

test('AiSList shares twelve uploader requests across unnamed Shorts and overlapping Home responses', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const ids = Array.from({ length: 40 }, (_, i) => 'UC' + String(i).padStart(22, '0'));
    const requests = [];
    const fetch = async url => {
        if (url.includes('raw.githubusercontent.com')) return new Response(url.includes('channelids') ? ids.join('\n') : '@Example');
        const request = Promise.withResolvers();
        requests.push(request);
        return request.promise;
    };
    const client = {
        fetch({ response }) {
            return { subscribe(observer) { observer.next(response); observer.complete(); } };
        }
    };
    const { parse } = startTV({ enableAiChannelFilter: true }, {
        fetch, location: { hash: '#/' }, setTimeout, clearTimeout,
        _yttv: { app: { mappings: new Map([['KabukiInnerTubeClient', client]]) } }
    });
    await setImmediate();
    const items = ids.map((channelId, i) => ({ tileRenderer: {
        contentType: 'TILE_CONTENT_TYPE_SHORTS', contentId: String(i).padStart(11, '0'), channelId
    } }));
    const shorts = parse({ contents: { gridRenderer: { items } } });
    assert.equal(shorts.contents.gridRenderer.items.length, 0);
    assert.equal(requests.length, 12);
    const response = { contents: { gridRenderer: { items: [{ tileRenderer: { contentId: 'anothervid1' } }] } } };
    const shown = [];
    client.fetch({ path: '/youtubei/v1/browse', response }).subscribe(value => shown.push(value));
    assert.equal(requests.length, 12);
    requests[0].resolve(new Response('', { status: 404 }));
    await setImmediate();
    assert.equal(requests.length, 13);
    t.mock.timers.tick(1500);
    await setImmediate();
    assert.deepEqual(shown, [response]);
    // Even a TV without AbortController can start a new page after the requests expire.
    t.mock.timers.tick(6500);
    await setImmediate();
    assert.equal(requests.length, 13);
    client.fetch({ path: '/youtubei/v1/browse', response }).subscribe(value => shown.push(value));
    assert.equal(requests.length, 14);
    for (const request of requests) request.resolve(new Response('', { status: 404 }));
    await setImmediate();
    assert.deepEqual(shown, [response, response]);
    assert.equal(requests.length, 14);
});

test('Home resolves missing uploaders once, waits at most 1.5 seconds and skips unrelated pages', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const tile = contentId => ({ tileRenderer: { contentType: 'TILE_CONTENT_TYPE_VIDEO', contentId } });
    const page = (...ids) => ({ contents: { gridRenderer: { items: ids.map(tile) } } });
    const shown = response => response.contents.gridRenderer.items.map(row => row.tileRenderer.contentId);
    const sent = [];
    let finish;
    const fetch = async (url, options) => {
        if (url.includes('raw.githubusercontent.com')) return new Response(url.includes('channelids') ? 'UC' + 'a'.repeat(22) : '@Listed\n@Allowed');
        const target = new URL(url);
        const videoId = new URL(target.searchParams.get('url')).searchParams.get('v');
        sent.push([target.origin + target.pathname, videoId, options.credentials, options.referrerPolicy]);
        if (videoId === 'slowvideo01') await new Promise(resolve => { finish = resolve; });
        if (videoId === 'missing0001') return new Response('', { status: 404 });
        if (videoId === 'limited0001') return new Response('', { status: 429 });
        const handle = videoId === 'allowed0001' ? '@Allowed' : '@Listed';
        return Response.json({ author_url: 'https://www.youtube.com/' + handle, author_name: 'Sample' });
    };
    const client = {
        fetch({ response }) {
            return { subscribe(observer) {
                observer.next(response);
                observer.complete();
                return { unsubscribe() {} };
            } };
        }
    };
    const early = page('earlyvid001', 'missing0001');
    const pendingEarlyBrowse = Promise.resolve({ response: early });
    const location = { hash: '#/' };
    const { tv, parse } = startTV({
        enableAiChannelFilter: true, aiAllowedUploaders: [{ key: '@allowed', label: 'Allowed' }]
    }, {
        fetch, location, setTimeout, clearTimeout, pendingEarlyBrowse, CustomEvent,
        _yttv: { app: { mappings: new Map([['KabukiInnerTubeClient', { value: client }]]) } }
    });
    function browse(...ids) {
        const events = [];
        client.fetch({ path: '/youtubei/v1/browse', response: page(...ids) }).subscribe({
            next: response => events.push(...shown(response)),
            complete: () => events.push('complete')
        });
        return events;
    }
    await tv.pendingEarlyBrowse;
    assert.deepEqual(shown(early), ['missing0001']);
    assert.deepEqual(sent[0], ['https://www.youtube.com/oembed', 'earlyvid001', 'omit', 'no-referrer']);
    const events = browse('earlyvid001', 'missing0001', 'slowvideo01');
    await setImmediate();
    assert.deepEqual(events, []);
    t.mock.timers.tick(1500);
    await setImmediate();
    assert.deepEqual(events, ['missing0001', 'slowvideo01', 'complete']);
    finish();
    await setImmediate();
    assert.deepEqual(browse('slowvideo01'), ['complete']);
    assert.equal(sent.length, 3);
    const allowed = browse('allowed0001');
    await setImmediate();
    assert.deepEqual(allowed, ['allowed0001', 'complete']);
    location.hash = '#/search';
    const search = page('allowed0001');
    const channelId = 'UC' + 'a'.repeat(22);
    search.contents.gridRenderer.items[0].tileRenderer.channelId = channelId;
    assert.deepEqual(Array.from(shown(parse(search))), ['allowed0001']);
    assert.equal(JSON.parse(tv.localStorage['ytaf-configuration']).aiAllowedUploaders[0].alias, channelId);
    location.hash = '#/browse?c=FEsubscriptions';
    assert.deepEqual(browse('unasked0001'), ['unasked0001', 'complete']);
    location.hash = '#/';
    browse('limited0001');
    await setImmediate();
    browse('unasked0002');
    await setImmediate();
    assert.equal(sent.length, 5);
});
