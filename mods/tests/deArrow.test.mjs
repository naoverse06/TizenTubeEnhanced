// SPDX-License-Identifier: GPL-3.0-only

import assert from 'node:assert/strict';
import test from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { startResponses } from './helpers/youtubeResponses.mjs';

test('DeArrow sends video IDs only when enabled and keeps community thumbnails optional', async t => {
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
    const row = settings => startResponses(settings, { fetch, setTimeout, clearTimeout }).parse({
        continuationContents: { horizontalListContinuation: { items } }
    }).continuationContents.horizontalListContinuation.items;
    row({});
    row({ enableDeArrowThumbnails: true });
    await setImmediate();
    assert.equal(fetch.mock.callCount(), 0);
    const titles = row({ enableDeArrow: true });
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
    const images = row({ enableDeArrow: true, enableDeArrowThumbnails: true });
    await setImmediate();
    assert.equal(images[1].lockupViewModel.contentImage.thumbnailViewModel.image.sources[0].url,
        'https://dearrow-thumb.ajay.app/api/v1/getThumbnail?videoID=other_vid02&time=0');
    row({ enableDeArrow: false, enableDeArrowThumbnails: true });
    await setImmediate();
    assert.equal(fetch.mock.callCount(), 4);
});

test('DeArrow updates search sections and appended cards after filtering, reusing requests', async t => {
    const fetch = t.mock.fn(async () => Response.json({ titles: [{ title: 'Community', votes: 1 }] }));
    const { parse } = startResponses({
        enableDeArrow: true, enableHideWatchedVideos: true, hideWatchedVideosPages: ['search']
    }, { location: { hash: '#/search?q=test' }, fetch });
    const tile = { tileRenderer: {
        contentType: 'TILE_CONTENT_TYPE_VIDEO', contentId: 'a-b_1234567',
        metadata: { tileMetadataRenderer: { title: { simpleText: 'Original' } } }
    } };
    const watched = { tileRenderer: { ...tile.tileRenderer, contentId: 'watched_123',
        header: { tileHeaderRenderer: { thumbnailOverlays: [
            { thumbnailOverlayResumePlaybackRenderer: { percentDurationWatched: 100 } }
        ] } }
    } };
    const section = { itemSectionRenderer: { contents: [watched, tile] } };
    const list = { contents: [section] };
    const first = parse({ contents: { sectionListRenderer: list } }).contents.sectionListRenderer;
    const more = parse({ continuationContents: { sectionListContinuation: list } }).continuationContents.sectionListContinuation;
    const append = { appendContinuationItemsAction: { continuationItems: [section, tile] } };
    const [action] = parse({ onResponseReceivedActions: [append] }).onResponseReceivedActions;
    const [nested, direct] = action.appendContinuationItemsAction.continuationItems;
    await setImmediate();
    assert.deepEqual(fetch.mock.calls.map(call => call.arguments[0]), ['https://sponsor.ajay.app/api/branding?videoID=a-b_1234567']);
    for (const item of [first.contents[0], more.contents[0], nested]) {
        assert.equal(item.itemSectionRenderer.contents[0].tileRenderer.metadata.tileMetadataRenderer.title.simpleText, 'Community');
    }
    assert.equal(direct.tileRenderer.metadata.tileMetadataRenderer.title.simpleText, 'Community');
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
    const { parse } = startResponses({ enableDeArrow: true }, {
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
    const { parse } = startResponses({ enableDeArrow: true, enableDeArrowThumbnails: true }, {
        document: { querySelectorAll: selector => selector.includes('yt-lockup-view-model') ? [card] : [] },
        fetch: async () => Response.json({ titles: [{ title: 'New', votes: 1 }], thumbnails: [{ timestamp: 12, votes: 2 }] })
    });
    parse({ contents: { gridRenderer: { items: [{ lockupViewModel }] } } });
    await setImmediate();
    assert.equal(title.textContent, 'New');
    assert.match(image.style.backgroundImage, /getThumbnail\?videoID=a-b_1234567&time=12/);
});
