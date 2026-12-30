// SPDX-License-Identifier: GPL-3.0-only

import assert from 'node:assert/strict';
import test from 'node:test';
import { startResponses } from './helpers/youtubeResponses.mjs';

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
        const { parse } = startResponses({ enableShorts, enablePreviews: false });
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
        const { parse } = startResponses({ enableShorts });
        const result = parse({ onResponseReceivedActions: actions });
        const filtered = [other, append([video, next]), append([section([video]), next])];
        assert.equal(JSON.stringify(result.onResponseReceivedActions), JSON.stringify(enableShorts ? actions : filtered));
    }
});

test('hiding Shorts keeps the same video selected in rows, grids and appended shelves', () => {
    const short = { tileRenderer: { contentType: 'TILE_CONTENT_TYPE_SHORTS' } };
    const [a, b, c] = ['A', 'B', 'C'].map(contentId => ({ tileRenderer: { contentId } }));
    const { parse } = startResponses({ enableShorts: false });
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
        const { parse } = startResponses({ enablePatchingVideoPlayer: true, ...settings });
        const result = parse(response).overlay.reelPlayerOverlayRenderer.buttonBar;
        assert.equal(JSON.stringify(result.reelActionBarViewModel.buttonViewModels), JSON.stringify(expected));
    }
});
