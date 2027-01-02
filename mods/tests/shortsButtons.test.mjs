// SPDX-License-Identifier: GPL-3.0-only

import assert from 'node:assert/strict';
import test from 'node:test';
import { startResponses } from './helpers/youtubeResponses.mjs';

test('Home can arrive before the script starts, either pending or already on screen', async () => {
    const short = { shelfRenderer: { tvhtml5ShelfRendererType: 'TVHTML5_SHELF_RENDERER_TYPE_SHORTS' } };
    const video = { tileRenderer: { contentId: 'selected' } };
    const row = { shelfRenderer: { content: { horizontalListRenderer: { items: [video] } } } };
    const sections = () => ({ contents: [short, row], selectedIndex: 1 });
    for (const [settings, hide] of [[{}, false], [{ hideShortsPages: ['home'] }, true], [{ hideShortsPages: ['search'] }, false]]) {
        const location = { hash: '#/' };
        const pending = sections();
        const response = { contents: { tvBrowseRenderer: { content: { tvSurfaceContentRenderer: {
            content: { sectionListRenderer: pending }
        } } } } };
        const { tv } = startResponses(settings, { location, pendingEarlyBrowse: Promise.resolve({ response }) });
        await tv.pendingEarlyBrowse;
        const visible = sections();
        let refreshed = 0;
        class List {
            props = { data: visible };
            refresh() { refreshed++; return { nextState: this.state }; }
        }
        const list = { __instance: new List() };
        const document = { querySelector: selector => selector.includes('ytlr-section-list-renderer') ? list : null };
        startResponses(settings, { location, document });
        for (const page of [pending, visible]) {
            assert.deepEqual(page.contents, hide ? [row] : [short, row]);
            assert.equal(page.contents[page.selectedIndex], row);
        }
        assert.equal(refreshed, hide ? 1 : 0);
    }
});

test('a pending startup response uses the page selected when it arrives', async () => {
    const short = { tileRenderer: { contentType: 'TILE_CONTENT_TYPE_SHORTS' } };
    const video = { tileRenderer: { contentId: 'selected' } };
    for (const [start, destination, expected] of [
        ['', '#/', [video]],
        ['', '#/browse?c=FEwhat_to_watch', [video]],
        ['#/', '#/browse?c=FEsubscriptions', [short, video]]
    ]) {
        const location = { hash: start };
        const pending = Promise.withResolvers();
        const { tv } = startResponses({ hideShortsPages: ['home'] }, { location, pendingEarlyBrowse: pending.promise });
        const gridRenderer = { items: [short, video], selectedIndex: 1 };
        location.hash = destination;
        pending.resolve({ response: { contents: { gridRenderer } } });
        await tv.pendingEarlyBrowse;
        assert.deepEqual(gridRenderer.items, expected, destination);
        assert.equal(gridRenderer.items[gridRenderer.selectedIndex], video);
    }
});

test('Shorts are hidden only on selected pages, including refreshes, grids and appended rows', () => {
    const short = { tileRenderer: { contentType: 'TILE_CONTENT_TYPE_SHORTS' } };
    const video = { tileRenderer: { contentId: 'video' } };
    const shelf = { shelfRenderer: { tvhtml5ShelfRendererType: 'TVHTML5_SHELF_RENDERER_TYPE_SHORTS' } };
    const gridRenderer = { items: [short, video], selectedIndex: 1 };
    const grid = { shelfRenderer: { content: { gridRenderer } } };
    const sectionListRenderer = { contents: [shelf, grid] };
    const content = { sectionListRenderer };
    const more = { continuationContents: {
        tvSurfaceContentContinuation: { content }, sectionListContinuation: sectionListRenderer,
        horizontalListContinuation: gridRenderer, gridContinuation: gridRenderer
    }, onResponseReceivedActions: [{ appendContinuationItemsAction: { continuationItems: [shelf, grid] } }] };
    const location = { hash: '#/' };
    const { parse, configWrite } = startResponses({}, { location });
    for (const [hash, page] of [
        ['#/', 'home'], ['#/browse?c=FEtopics&tab=home', 'home'], ['#/browse?c=FEwhat_to_watch', 'home'],
        ['#/browse?c=FEsubscriptions', 'subscriptions'], ['#/search?q=example', 'search'],
        ['#/watch?v=example', 'related'], ['#/browse?c=FEtopics_gaming'], ['#/browse?c=FElibrary'], ['']
    ]) {
        location.hash = hash;
        for (const selected of ['home', 'subscriptions', 'search', 'related']) {
            configWrite('hideShortsPages', [selected]);
            const hide = selected === page;
            const expected = hide ? { items: [video], selectedIndex: 0 } : gridRenderer;
            const result = parse(more);
            const rows = result.continuationContents;
            for (const contents of [
                rows.tvSurfaceContentContinuation.content.sectionListRenderer.contents,
                rows.sectionListContinuation.contents,
                result.onResponseReceivedActions[0].appendContinuationItemsAction.continuationItems
            ]) {
                assert.equal(contents.length, hide ? 1 : 2, hash + ' / ' + selected);
                assert.deepEqual(structuredClone(contents.at(-1).shelfRenderer.content.gridRenderer), expected);
            }
            assert.deepEqual(structuredClone(rows.horizontalListContinuation), expected);
            assert.deepEqual(structuredClone(rows.gridContinuation), expected);
        }
    }
});

test('Search sections and subscription tabs respect separate Shorts selections', () => {
    const short = { lockupViewModel: { contentType: 'LOCKUP_CONTENT_TYPE_SHORT' } };
    const video = { tileRenderer: { contentId: 'video' } };
    const items = [short, video];
    const search = { contents: { sectionListRenderer: { contents: [{ itemSectionRenderer: { contents: items } }] } } };
    const surface = { content: { gridRenderer: { items } } };
    const tabs = [{ tabRenderer: { content: { tvSurfaceContentRenderer: surface } } }];
    const sections = [{ tvSecondaryNavSectionRenderer: { tabs } }];
    const subscriptions = { contents: { tvBrowseRenderer: { content: { tvSecondaryNavRenderer: { sections } } } } };
    const location = { hash: '#/search' };
    const { parse, configWrite } = startResponses({}, { location });
    for (const selected of [['subscriptions'], ['search'], [], ['subscriptions', 'search']]) {
        configWrite('hideShortsPages', selected);
        location.hash = '#/search?q=videos';
        const [section] = parse(search).contents.sectionListRenderer.contents;
        assert.deepEqual(structuredClone(section.itemSectionRenderer.contents), selected.includes('search') ? [video] : items);
        location.hash = '#/browse?c=FEsubscriptions';
        const [nav] = parse(subscriptions).contents.tvBrowseRenderer.content.tvSecondaryNavRenderer.sections;
        const tab = nav.tvSecondaryNavSectionRenderer.tabs[0].tabRenderer.content.tvSurfaceContentRenderer;
        assert.deepEqual(structuredClone(tab.content.gridRenderer.items), selected.includes('subscriptions') ? [video] : items);
    }
});

test('the first related shelves use their own setting before navigation and leave the queue and playlist intact', () => {
    const short = { tileRenderer: { onSelectCommand: { reelWatchEndpoint: { videoId: 'short' } } } };
    const video = { tileRenderer: { contentId: 'video' } };
    const shorts = { shelfRenderer: { tvhtml5ShelfRendererType: 'TVHTML5_SHELF_RENDERER_TYPE_SHORTS' } };
    const mixed = { shelfRenderer: { content: { horizontalListRenderer: { items: [short, video] } } } };
    const watch = { pivot: { sectionListRenderer: { contents: [shorts, mixed] } }, playlist: { contents: [short] } };
    const { parse, configWrite } = startResponses({}, {
        location: { hash: '#/' }, queuedVideos: { videos: [short], index: 0 }
    });
    for (const selected of ['home', 'related']) {
        configWrite('hideShortsPages', [selected]);
        const result = parse({ contents: { singleColumnWatchNextResults: watch } }).contents.singleColumnWatchNextResults;
        const rows = result.pivot.sectionListRenderer.contents;
        assert.equal(rows.length, selected === 'related' ? 2 : 3);
        const queue = rows[0].shelfRenderer.content.horizontalListRenderer;
        assert.deepEqual(structuredClone(queue.items[queue.selectedIndex]), short);
        assert.deepEqual(structuredClone(result.playlist), watch.playlist);
        assert.deepEqual(structuredClone(rows.at(-1).shelfRenderer.content.horizontalListRenderer.items),
            selected === 'related' ? [video] : [short, video]);
    }
});

test('hiding Shorts on Home skips consecutive shelves and filters initial and additional videos alike', () => {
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
    for (const hide of [false, true]) {
        const { parse } = startResponses({ hideShortsPages: hide ? ['home'] : [] }, { location: { hash: '#/' } });
        const initial = parse({ contents: { sectionListRenderer: { contents } } });
        const rows = initial.contents.sectionListRenderer.contents;
        assert.equal(rows.length, hide ? 1 : 3);
        const more = parse({ continuationContents: { horizontalListContinuation: { items, continuations: ['next'] } } });
        const row = more.continuationContents.horizontalListContinuation;
        assert.equal(row.continuations[0], 'next');
        const grid = parse({ continuationContents: { gridContinuation: { items } } });
        for (const list of [rows.at(-1).shelfRenderer.content.horizontalListRenderer, row, grid.continuationContents.gridContinuation]) {
            assert.equal(JSON.stringify(list.items), JSON.stringify(hide ? [video, next] : items));
        }
    }
});

test('appended search results respect the Shorts selection and keep other actions and continuation tokens', () => {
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
    for (const hide of [false, true]) {
        const { parse } = startResponses({ hideShortsPages: hide ? ['search'] : [] }, { location: { hash: '#/search' } });
        const result = parse({ onResponseReceivedActions: actions });
        const filtered = [other, append([video, next]), append([section([video]), next])];
        assert.equal(JSON.stringify(result.onResponseReceivedActions), JSON.stringify(hide ? filtered : actions));
    }
});

test('hiding Shorts keeps the same video selected in rows, grids and appended shelves', () => {
    const short = { tileRenderer: { contentType: 'TILE_CONTENT_TYPE_SHORTS' } };
    const [a, b, c] = ['A', 'B', 'C'].map(contentId => ({ tileRenderer: { contentId } }));
    const { parse } = startResponses({ hideShortsPages: ['home'] }, { location: { hash: '#/' } });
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

test('Shorts only hide the unsubscribed channel button when player patching is enabled', () => {
    for (const [settings, subscribed, visible] of [
        [{}, false, true],
        [{ hideSubscribeButton: true }, false, false],
        [{ hideSubscribeButton: true }, true, true],
        [{ hideSubscribeButton: true }, undefined, true],
        [{ hideSubscribeButton: true, enablePatchingVideoPlayer: false }, false, true]
    ]) {
        const { parse } = startResponses({ enablePatchingVideoPlayer: true, ...settings });
        const subscribe = { subscribeButtonRenderer: { subscribed } };
        const overlay = { reelPlayerOverlayRenderer: { subscribeButtonRenderer: subscribe } };
        const result = parse({ overlay }).overlay.reelPlayerOverlayRenderer;
        assert.equal(!!result.subscribeButtonRenderer, visible);
    }
});

test('Shorts respect the Like, Dislike, Save, Ask and Remix settings independently', () => {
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
    const hideAll = {
        hideLikeButton: true, hideDislikeButton: true, hideSaveButton: true, hideAIAskButton: true, hideRemixButton: true
    };

    for (const [settings, expected] of [
        [{}, buttons],
        [{ hideAIAskButton: true }, [like, dislike, comments, save, remix]],
        [{ enableAdBlock: false, hideAIAskButton: true }, [like, dislike, comments, save, remix]],
        [{ hideLikeButton: true }, [dislike, comments, ask, save, remix]],
        [{ hideDislikeButton: true }, [like, comments, ask, save, remix]],
        [{ hideSaveButton: true }, [like, dislike, comments, ask, remix]],
        [{ hideRemixButton: true }, [like, dislike, comments, ask, save]],
        [hideAll, [comments]],
        [{ ...hideAll, enablePatchingVideoPlayer: false }, buttons]
    ]) {
        const { parse } = startResponses({ enablePatchingVideoPlayer: true, ...settings });
        const result = parse(response).overlay.reelPlayerOverlayRenderer.buttonBar;
        assert.equal(JSON.stringify(result.reelActionBarViewModel.buttonViewModels), JSON.stringify(expected));
    }
});
