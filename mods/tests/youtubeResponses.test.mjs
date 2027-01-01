// SPDX-License-Identifier: GPL-3.0-only

import assert from 'node:assert/strict';
import test from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { startResponses } from './helpers/youtubeResponses.mjs';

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
    assert.equal(startResponses({}, globals).parse(more).continuationContents.gridContinuation.items.length, 3);
    assert.equal(fetch.mock.callCount(), 0);
    const { parse } = startResponses({
        enableAiChannelFilter: true, aiChannelIncludeWarnlist: true, aiChannelWarnSearch: false,
        enableAdBlock: false, enablePreviews: false
    }, globals);
    await setImmediate();
    const grid = parse(more).continuationContents.gridContinuation;
    assert.equal(JSON.stringify(grid.items), JSON.stringify(items.slice(1)));
    assert.equal(grid.selectedIndex, 0);
    for (const hash of ['#/browse?c=FEsubscriptions', '#/browse?c=FEtopics_music']) {
        location.hash = hash;
        assert.equal(parse(more).continuationContents.gridContinuation.items.length, 3);
    }
    const append = { appendContinuationItemsAction: { continuationItems: items } };
    for (const hash of ['#/browse?c=FEwhat_to_watch', '#/browse?c=FEtopics&tab=home']) {
        location.hash = hash;
        const [filtered] = parse({ onResponseReceivedActions: [append] }).onResponseReceivedActions;
        const remaining = filtered.appendContinuationItemsAction.continuationItems;
        assert.equal(remaining.length, 1, hash);
        assert.equal(remaining[0].continuationItemRenderer.token, 'more');
    }
    const home = { content: { gridRenderer: { items } } };
    const refreshed = parse({ continuationContents: { tvSurfaceContentContinuation: home } });
    const remaining = refreshed.continuationContents.tvSurfaceContentContinuation.content.gridRenderer.items;
    assert.equal(JSON.stringify(remaining), JSON.stringify(items.slice(2)));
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
        const { tv, parse } = startResponses({ enableAdBlock });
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
        [{ enableHideWatchedVideos: true, hideWatchedVideosThreshold: 100 }, '#/', [a, b, c]],
        [{ enableHideWatchedVideos: true }, '#/browse?c=FEwhat_to_watch', [a, b, c]],
        [{ enableHideWatchedVideos: true }, '#/browse?c=FEtopics', [a, b, c]],
        [{ enableHideWatchedVideos: true }, '#/browse?c=FEtopics_gaming', [short, watched, a, b, c]],
        [{ enableHideWatchedVideos: true, enableAdBlock: false }, '#/', [a, b, c]],
        [{ enableHideWatchedVideos: true }, '#/search', [watched, a, b, c]]
    ]) {
        const { parse } = startResponses({ hideShortsPages: ['home', 'search'], hideWatchedVideosPages: ['home'], ...settings },
            { location: { hash } });
        const row = { items: [ad, short, watched, a, b, c], selectedIndex: 4 };
        const result = parse({ continuationContents: { horizontalListContinuation: row } });
        const list = result.continuationContents.horizontalListContinuation;
        assert.equal(JSON.stringify(list.items), JSON.stringify(expected));
        assert.equal(list.items[list.selectedIndex]?.tileRenderer.contentId, 'B');

        const shelf = { shelfRenderer: { content: { horizontalListRenderer: row } } };
        const home = { content: { sectionListRenderer: { contents: [shelf] } } };
        const refreshed = parse({ continuationContents: { tvSurfaceContentContinuation: home } });
        const rows = refreshed.continuationContents.tvSurfaceContentContinuation.content.sectionListRenderer;
        assert.equal(JSON.stringify(rows.contents[0].shelfRenderer.content.horizontalListRenderer), JSON.stringify(list));
    }
});

test('HQ thumbnails upgrade small cards in rows and grids without discarding larger sources', () => {
    const small = { url: 'default.jpg?test', width: 320, height: 180 };
    const large = { url: 'original.jpg', width: 1280, height: 720 };
    const tile = thumbnails => ({ tileRenderer: {
        style: 'TILE_STYLE_YTLR_DEFAULT',
        onSelectCommand: { watchEndpoint: { videoId: 'a-b_1234567' } },
        header: { tileHeaderRenderer: { thumbnail: { thumbnails } } }
    } });
    const lockup = sources => ({ lockupViewModel: {
        contentType: 'LOCKUP_CONTENT_TYPE_VIDEO', contentId: 'other_vid02',
        contentImage: { thumbnailViewModel: { image: { sources } } }
    } });
    const items = [tile([small, large]), lockup([large]), tile([small]), lockup([small]), tile([{ url: 'maxresdefault.jpg' }])];
    items[2].tileRenderer.onLongPressCommand = { showMenuCommand: { menu: { menuRenderer: { items: [] } } } };
    const { parse, configWrite } = startResponses();
    const grid = { contents: { gridRenderer: { items } } };
    const original = parse(grid).contents.gridRenderer.items[2].tileRenderer;
    assert.deepEqual(structuredClone(original.header.tileHeaderRenderer.thumbnail.thumbnails), [small]);
    configWrite('enableHqThumbnails', true);
    for (const cards of [
        parse({ continuationContents: { horizontalListContinuation: { items } } }).continuationContents.horizontalListContinuation.items,
        parse(grid).contents.gridRenderer.items,
        parse({ continuationContents: { gridContinuation: { items } } }).continuationContents.gridContinuation.items
    ]) {
        assert.deepEqual(structuredClone(cards.slice(0, 2)), items.slice(0, 2));
        assert.deepEqual(structuredClone(cards[4]), items[4]);
        const tileImage = cards[2].tileRenderer.header.tileHeaderRenderer.thumbnail.thumbnails[0];
        const lockupImage = cards[3].lockupViewModel.contentImage.thumbnailViewModel.image.sources[0];
        assert.equal(tileImage.url, 'https://i.ytimg.com/vi/a-b_1234567/sddefault.jpg?test');
        assert.equal(lockupImage.url, 'https://i.ytimg.com/vi/other_vid02/sddefault.jpg?test');
        const [queue] = cards[2].tileRenderer.onLongPressCommand.showMenuCommand.menu.menuRenderer.items;
        const queued = queue.menuServiceItemRenderer.serviceEndpoint.playlistEditEndpoint.customAction.parameters;
        assert.equal(queued.tileRenderer.header.tileHeaderRenderer.thumbnail.thumbnails[0].url, tileImage.url);
    }
});

test('search filters watched videos in initial sections and both continuation formats', () => {
    const { parse, configWrite } = startResponses({
        enableHideWatchedVideos: true, hideWatchedVideosPages: ['search'], hideShortsPages: []
    }, { location: { hash: '#/search?q=videos' } });
    const watched = { tileRenderer: { header: { tileHeaderRenderer: { thumbnailOverlays: [
        { thumbnailOverlayResumePlaybackRenderer: { percentDurationWatched: 100 } }
    ] } } } };
    const video = { tileRenderer: { contentId: 'selected' } };
    const next = { continuationItemRenderer: { token: 'more' } };
    const section = { itemSectionRenderer: { contents: [watched, video, next], selectedIndex: 1 } };
    const list = { contents: [section] };
    const initial = { contents: { sectionListRenderer: list } };
    const more = { continuationContents: { sectionListContinuation: list } };
    const append = { onResponseReceivedActions: [{ appendContinuationItemsAction: { continuationItems: [section] } }] };
    for (const [row] of [
        parse(initial).contents.sectionListRenderer.contents,
        parse(more).continuationContents.sectionListContinuation.contents,
        parse(append).onResponseReceivedActions[0].appendContinuationItemsAction.continuationItems
    ]) {
        assert.deepEqual(structuredClone(row.itemSectionRenderer), { contents: [video, next], selectedIndex: 0 });
    }
    configWrite('hideWatchedVideosPages', ['home']);
    assert.deepEqual(structuredClone(parse(initial)), initial);
});

test('Home grids and appended results hide watched videos without losing selection or the next page', () => {
    const tile = (contentId, percentDurationWatched) => ({ tileRenderer: {
        contentId, header: { tileHeaderRenderer: { thumbnailOverlays: [
            { thumbnailOverlayResumePlaybackRenderer: { percentDurationWatched } }
        ] } }
    } });
    const watched = tile('watched', 100);
    const partial = tile('partial', 80);
    const next = { continuationItemRenderer: { token: 'more' } };
    const grid = { items: [watched, partial, next], selectedIndex: 1 };
    const shelf = { shelfRenderer: { content: { gridRenderer: grid } } };
    const append = { appendContinuationItemsAction: { continuationItems: [watched, shelf, next] } };
    const location = { hash: '#/' };
    const { parse } = startResponses({
        enableHideWatchedVideos: true, hideWatchedVideosPages: ['home'], hideWatchedVideosThreshold: 80
    }, { location });
    const page = { contents: { gridRenderer: grid }, continuationContents: { gridContinuation: grid },
        onResponseReceivedActions: [append] };
    const response = parse(page);
    const added = response.onResponseReceivedActions[0].appendContinuationItemsAction.continuationItems;
    assert.equal(added.length, 2);
    assert.equal(added[1].continuationItemRenderer.token, 'more');
    for (const list of [response.contents.gridRenderer, response.continuationContents.gridContinuation,
        added[0].shelfRenderer.content.gridRenderer]) {
        assert.equal(JSON.stringify(list.items), JSON.stringify([partial, next]));
        assert.equal(list.items[list.selectedIndex].tileRenderer.contentId, 'partial');
    }
    location.hash = '#/browse?c=FEsubscriptions';
    assert.equal(JSON.stringify(parse(page)), JSON.stringify(page));
});

test('Library and More filter watched playlist entries on the first and subsequent pages', () => {
    const video = (contentId, percentDurationWatched) => ({ tileRenderer: { contentId,
        header: { tileHeaderRenderer: { thumbnailOverlays: [
            { thumbnailOverlayResumePlaybackRenderer: { percentDurationWatched } }
        ] } }
    } });
    const partial = video('partial', 80);
    const unseen = { tileRenderer: { contentId: 'new' } };
    const list = {
        contents: [video('finished', 100), partial, video('almost', 81), unseen],
        selectedIndex: 1,
        continuations: [{ nextContinuationData: { continuation: 'next' } }]
    };
    const columns = { rightColumn: { playlistVideoListRenderer: list }, leftColumn: { gridRenderer: { items: list.contents } } };
    const surface = { content: { twoColumnRenderer: columns } };
    const initial = { contents: { tvBrowseRenderer: { content: { tvSurfaceContentRenderer: surface } } } };
    const more = { continuationContents: { playlistVideoListContinuation: list } };
    const location = { hash: '#/browse?c=VLPLexample' };
    for (const [enabled, pages, hide] of [
        [true, ['library'], true], [true, ['more'], true], [true, ['home'], false],
        [false, ['library', 'more'], false]
    ]) {
        const { parse } = startResponses({
            enableHideWatchedVideos: enabled, hideWatchedVideosPages: pages, hideWatchedVideosThreshold: 80
        }, { location });
        const result = parse(initial).contents.tvBrowseRenderer.content.tvSurfaceContentRenderer.content.twoColumnRenderer;
        const expected = hide ? { ...list, contents: [partial, unseen], selectedIndex: 0 } : list;
        assert.deepEqual(structuredClone(result.rightColumn.playlistVideoListRenderer), expected);
        assert.deepEqual(structuredClone(result.leftColumn), columns.leftColumn);
        assert.deepEqual(structuredClone(parse(more).continuationContents.playlistVideoListContinuation), expected);
    }
});

test('browse rows preserve incomplete tiles and filter ads without removing normal videos', () => {
    for (const enableAdBlock of [false, true]) {
        const { parse } = startResponses({ enableAdBlock, enablePreviews: false });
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

test('refreshing Home from the bottom filters the masthead and keeps the selected shelf', () => {
    const masthead = { adSlotRenderer: { adSlotMetadata: { slotType: 'SLOT_TYPE_PAGE_TOP' } } };
    const shelf = { shelfRenderer: { content: { horizontalListRenderer: { items: [
        { tileRenderer: { contentId: 'regular' } }
    ] } } } };
    const continuations = [{ nextContinuationData: { continuation: 'next' } }];
    const sectionListRenderer = { contents: [masthead, shelf], selectedIndex: 1, continuations };
    const surface = { content: { sectionListRenderer } };
    const refresh = { continuationContents: { tvSurfaceContentContinuation: surface } };
    for (const enableAdBlock of [true, false]) {
        const { parse } = startResponses({ enableAdBlock });
        const initial = parse({ contents: { tvBrowseRenderer: { content: { tvSurfaceContentRenderer: surface } } } });
        const rows = parse(refresh).continuationContents.tvSurfaceContentContinuation.content.sectionListRenderer;
        assert.deepEqual(rows, initial.contents.tvBrowseRenderer.content.tvSurfaceContentRenderer.content.sectionListRenderer);
        assert.equal(rows.contents.length, enableAdBlock ? 1 : 2);
        assert.equal(rows.selectedIndex, enableAdBlock ? 0 : 1);
        assert.equal(JSON.stringify(rows.contents[rows.selectedIndex].shelfRenderer.content), JSON.stringify(shelf.shelfRenderer.content));
        assert.equal(JSON.stringify(rows.continuations), JSON.stringify(continuations));
    }
});

test('direct and additional sections keep the same ad filtering as the initial page', () => {
    const ad = { adSlotRenderer: {} };
    const video = { tileRenderer: { contentId: 'regular' } };
    const shelf = { shelfRenderer: { content: { horizontalListRenderer: { items: [ad, ad, video] } } } };
    const refresh = { buttonRenderer: { text: 'Refresh' } };
    const contents = [ad, shelf, ad, ad, refresh];
    for (const enableAdBlock of [false, true]) {
        const { parse } = startResponses({ enableAdBlock, enablePreviews: false });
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
    const { parse } = startResponses();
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
    const { parse } = startResponses({ enableAiChannelFilter: true }, {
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
    const { tv, parse } = startResponses({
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

test('a loaded video follows both preview switches without reloading the feed', () => {
    let enabled = true;
    const settings = { isEnabled: key => key === 'ENABLE_PREVIEWS_WITH_SOUND' && enabled };
    const services = { mappings: {}, get: name => name === 'ClientSettingService' && settings };
    const { parse, configWrite } = startResponses({}, { _yttv: { services } });
    const tile = { tileRenderer: { onSelectCommand: { watchEndpoint: { videoId: 'example' } } } };
    const shelf = { content: { horizontalListRenderer: { items: [tile] } } };
    const input = { contents: { sectionListRenderer: { contents: [{ shelfRenderer: shelf }] } } };
    const firstTile = response => response.contents.sectionListRenderer.contents[0]
        .shelfRenderer.content.horizontalListRenderer.items[0].tileRenderer;
    const loaded = parse(input);
    const video = firstTile(loaded);
    assert.deepEqual(structuredClone(loaded), input);
    assert.equal(video.onFocusCommand, undefined);
    configWrite('enablePreviews', null);
    assert.equal(video.onFocusCommand, undefined);
    configWrite('enablePreviews', true);
    assert.equal(video.onFocusCommand.startInlinePlaybackCommand.playbackEndpoint.watchEndpoint.videoId, 'example');
    const cached = parse(loaded);
    configWrite('enablePreviews', false);
    assert.equal(video.onFocusCommand, undefined);
    assert.equal(firstTile(cached).onFocusCommand, undefined);
    enabled = false;
    assert.equal(video.onFocusCommand, undefined);
    configWrite('enablePreviews', true);
    assert.equal(video.onFocusCommand, undefined);
    enabled = true;
    assert.ok(video.onFocusCommand.startInlinePlaybackCommand);
    enabled = false;
    assert.equal(video.onFocusCommand, undefined);
    enabled = true;
    services.get = () => { throw Error('Settings unavailable'); };
    assert.equal(video.onFocusCommand, undefined);
    const missing = startResponses({ enablePreviews: true });
    assert.equal(firstTile(missing.parse(input)).onFocusCommand, undefined);
});

test('additional related rows never start a preview over the playing video', () => {
    const location = { hash: '#/' };
    const settings = { isEnabled: key => key === 'ENABLE_PREVIEWS_WITH_SOUND' };
    const services = { mappings: {}, get: name => name === 'ClientSettingService' && settings };
    const { parse } = startResponses({ enablePreviews: true }, { location, _yttv: { services } });
    const video = { onSelectCommand: { watchEndpoint: { videoId: 'suggestion' } } };
    const native = { commandExecutorCommand: { commands: [] } };
    const items = [{ tileRenderer: video }, { tileRenderer: { ...video, onFocusCommand: native } }];
    const shelf = { shelfRenderer: { content: { horizontalListRenderer: { items } } } };
    const more = () => parse({ continuationContents: { sectionListContinuation: { contents: [shelf] } } })
        .continuationContents.sectionListContinuation.contents[0].shelfRenderer.content.horizontalListRenderer.items;
    const [home] = more();
    assert.ok(home.tileRenderer.onFocusCommand.startInlinePlaybackCommand);
    location.hash = '#/watch?v=original&list=example';
    const [related, existing] = more();
    assert.equal(related.tileRenderer.onFocusCommand, undefined);
    assert.deepEqual(structuredClone(existing.tileRenderer.onFocusCommand), native);
    assert.deepEqual(structuredClone(related.tileRenderer.onSelectCommand), video.onSelectCommand);
    assert.equal(home.tileRenderer.onFocusCommand, undefined);
    location.hash = '#/browse?c=FEwhat_to_watch';
    assert.ok(home.tileRenderer.onFocusCommand.startInlinePlaybackCommand);
});

test('extra previews preserve existing actions and only extend ordinary video tiles', () => {
    const settings = { isEnabled: key => key === 'ENABLE_PREVIEWS_WITH_SOUND' };
    const services = { mappings: {}, get: name => name === 'ClientSettingService' && settings };
    const { parse, configWrite } = startResponses({ enablePreviews: true }, { _yttv: { services } });
    const video = { onSelectCommand: { watchEndpoint: { videoId: 'example' } } };
    const row = { items: [
        { tileRenderer: { ...video, onFocusCommand: { startInlinePlaybackCommand: { muted: true } } } },
        { tileRenderer: { ...video, onFocusCommand: { commandExecutorCommand: { commands: [] } } } },
        { tileRenderer: { ...video, contentType: 'TILE_CONTENT_TYPE_SHORTS' } },
        { tileRenderer: { ...video, contentType: 'TILE_CONTENT_TYPE_PLAYLIST' } },
        { tileRenderer: { onSelectCommand: { browseEndpoint: { browseId: 'channel' } } } },
        { tileRenderer: { ...video, contentType: 'TILE_CONTENT_TYPE_VIDEO' } }
    ] };
    const shelf = { content: { horizontalListRenderer: row } };
    const shorts = { ...shelf, tvhtml5ShelfRendererType: 'TVHTML5_SHELF_RENDERER_TYPE_SHORTS' };
    const contents = [{ shelfRenderer: shelf }, { shelfRenderer: shorts }];
    const [regular, short] = parse({ contents: { sectionListRenderer: { contents } } }).contents.sectionListRenderer.contents;
    assert.deepEqual(structuredClone(short.shelfRenderer), shorts);
    const items = regular.shelfRenderer.content.horizontalListRenderer.items;
    assert.deepEqual(structuredClone(items.slice(0, -1)), row.items.slice(0, -1));
    for (const item of items.slice(2, -1)) {
        assert.equal(item.tileRenderer.onFocusCommand, undefined);
    }
    assert.equal(short.shelfRenderer.content.horizontalListRenderer.items.at(-1).tileRenderer.onFocusCommand, undefined);
    const tile = items.at(-1).tileRenderer;
    const preview = tile.onFocusCommand.startInlinePlaybackCommand;
    assert.deepEqual(structuredClone(preview.playbackEndpoint), video.onSelectCommand);
    assert.notEqual(preview.playbackEndpoint.watchEndpoint, tile.onSelectCommand.watchEndpoint);
    configWrite('enablePreviews', false);
    assert.equal(tile.onFocusCommand, undefined);
    assert.deepEqual(structuredClone(items.slice(0, 2)), row.items.slice(0, 2));
    const native = { commandExecutorCommand: { commands: [] } };
    tile.onFocusCommand = native;
    configWrite('enablePreviews', true);
    assert.equal(tile.onFocusCommand, native);
});

test('shopping, watermark, end cards, paid labels and prompts survive on a fresh install', () => {
    const { parse, configWrite } = startResponses();
    const actions = ['SHOPPING', 'NFL_WATERMARK', 'CUSTOM'].map(type => ({
        timelyActionRenderer: { type: 'TIMELY_ACTION_TYPE_' + type }
    }));
    const input = {
        playerOverlays: { playerOverlayRenderer: { timelyActionRenderers: actions } },
        endscreen: { cards: [] }, paidContentOverlay: { show: true }, messages: [{ youThereRenderer: {} }]
    };
    assert.deepEqual(structuredClone(parse(input)), input);
    configWrite('hideSuperThanksButton', true);
    assert.deepEqual(structuredClone(parse(input)), input);
    configWrite('enablePatchingVideoPlayer', true);
    const output = parse(input);
    assert.deepEqual(structuredClone(output.playerOverlays.playerOverlayRenderer.timelyActionRenderers), actions.slice(1));
});

test('sign-in reminders stay in Home and related videos until explicitly hidden', () => {
    const { parse, configWrite } = startResponses({}, { queuedVideos: { videos: [] } });
    const home = { contents: { tvBrowseRenderer: { content: { tvSurfaceContentRenderer: {
        content: { sectionListRenderer: { contents: [{ feedNudgeRenderer: {} }] } }
    } } } } };
    const related = { contents: { singleColumnWatchNextResults: { pivot: {
        sectionListRenderer: { contents: [{ alertWithActionsRenderer: {} }] }
    } } } };
    for (const input of [home, related]) assert.deepEqual(structuredClone(parse(input)), input);
    configWrite('enableSigninReminder', false);
    assert.equal(parse(home).contents.tvBrowseRenderer.content.tvSurfaceContentRenderer.content.sectionListRenderer.contents.length, 0);
    assert.equal(parse(related).contents.singleColumnWatchNextResults.pivot.sectionListRenderer.contents.length, 0);
});
