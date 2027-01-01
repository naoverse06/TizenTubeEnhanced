// SPDX-License-Identifier: GPL-3.0-only

import assert from 'node:assert/strict';
import test from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { getRatings } from '../features/returnYouTubeDislike.js';

const first = 'abc123-_XYZ';
const second = '1234567890a';

test('rating lookups send only the video ID and reuse the result for five minutes', async t => {
    t.mock.timers.enable({ apis: ['Date'] });
    const request = t.mock.method(globalThis, 'fetch', async () =>
        Response.json({ id: first, likes: 1234567, dislikes: 0, archivedDislikes: 8 }));
    const expected = { likes: 1234567, dislikes: 0 };
    const results = await Promise.all([getRatings(first), getRatings(first)]);
    assert.deepEqual(results, [expected, expected]);
    const [url, options] = request.mock.calls[0].arguments;
    assert.equal(url, 'https://returnyoutubedislikeapi.com/votes?videoId=' + first);
    assert.equal(options.method ?? 'GET', 'GET');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'error');
    assert.equal(options.referrerPolicy, 'no-referrer');
    t.mock.timers.tick(299999);
    assert.deepEqual(await getRatings(first), expected);
    assert.equal(request.mock.callCount(), 1);
    t.mock.timers.tick(1);
    await getRatings(first);
    assert.equal(request.mock.callCount(), 2);
});

test('invalid IDs, unrelated or deleted results and failures never supply a count', async t => {
    const data = { id: second, likes: 120, dislikes: 7 };
    const request = t.mock.method(globalThis, 'fetch', async () => Response.json(data));
    for (const id of [null, '', 'bad', first + '&x=1', '1234567@abc']) {
        assert.equal(await getRatings(id), null);
    }
    assert.equal(request.mock.callCount(), 0);
    for (const change of [{ id: first }, { deleted: true }, { dislikes: -1 }, { dislikes: '7' }, { dislikes: null }]) {
        request.mock.mockImplementation(async () => Response.json({ ...data, ...change }));
        assert.equal(await getRatings(second), null);
    }
    request.mock.mockImplementation(async () => Response.json(data, { status: 404 }));
    assert.equal(await getRatings(second), null);
    request.mock.mockImplementation(async () => { throw Error('offline'); });
    assert.equal(await getRatings(second), null);
    request.mock.mockImplementation(async () => Response.json({ id: second, dislikes: 7 }));
    assert.deepEqual(await getRatings(second), { likes: null, dislikes: 7 });
});

test('the service cooldown and the per-minute limit also cover different videos', async t => {
    t.mock.timers.enable({ apis: ['Date'] });
    const { getRatings } = await import('../features/returnYouTubeDislike.js?limits');
    const request = t.mock.method(globalThis, 'fetch', async () =>
        new Response(null, { status: 429, headers: { 'Retry-After': '120' } }));
    assert.equal(await getRatings(first), null);
    t.mock.timers.tick(119999);
    assert.equal(await getRatings(second), null);
    assert.equal(request.mock.callCount(), 1);
    t.mock.timers.tick(1);
    request.mock.mockImplementation(async () => new Response(null, { status: 404 }));
    for (let i = 0; i < 101; i++) await getRatings(String(i).padStart(11, '0'));
    assert.equal(request.mock.callCount(), 101);
    t.mock.timers.tick(60000);
    await getRatings(first);
    assert.equal(request.mock.callCount(), 102);
});

test('a stalled request times out and transient errors retry only while still watching', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const { getRatings } = await import('../features/returnYouTubeDislike.js?timeout');
    const request = t.mock.method(globalThis, 'fetch', () => new Promise(() => {}));
    let watching = true;
    const stalled = getRatings(first, () => watching);
    t.mock.timers.tick(8000);
    await setImmediate();
    assert.equal(request.mock.calls[0].arguments[1].signal?.aborted, true);
    watching = false;
    t.mock.timers.tick(1500);
    assert.equal(await stalled, null);
    assert.equal(request.mock.callCount(), 1);

    request.mock.mockImplementation(async () => new Response(null, { status: 503 }));
    const result = getRatings(second, () => true);
    await setImmediate();
    request.mock.mockImplementation(async () => Response.json({ id: second, likes: 27, dislikes: 3 }));
    t.mock.timers.tick(1500);
    assert.deepEqual(await result, { likes: 27, dislikes: 3 });
    assert.equal(request.mock.callCount(), 3);
});

test('only the current watch video gets inline counts, including after replacing the controls', async t => {
    const a = 'aaaaaaaaaaa', b = 'bbbbbbbbbbb';
    let video = a;
    const player = Object.assign(new EventTarget(), {
        getVideoData: () => ({ video_id: video }),
        getPlayerStateObject: () => ({ isPaused: true })
    });
    const button = () => ({
        isConnected: true,
        setAttribute(key, value) { this[key] = value; },
        removeAttribute(key) { delete this[key]; },
        hasAttribute(key) { return key in this; }
    });
    let up = button(), down;
    const actions = {
        querySelector: selector => selector.includes('dislike-button') ? down : up
    };
    globalThis.window = Object.assign(new EventTarget(), {
        localStorage: { 'ytaf-configuration': '{"enablePatchingVideoPlayer":true}' }, yt: { config_: { HL: 'en-US' } }
    });
    globalThis.location = { hash: '#/' };
    globalThis.document = {
        body: {},
        querySelector: selector => selector === '.html5-video-player' ? player : actions
    };
    let repaint;
    globalThis.MutationObserver = class {
        constructor(callback) { this.callback = callback; }
        observe(target) { if (target === document.body) repaint = this.callback; }
        disconnect() { if (repaint === this.callback) repaint = null; }
    };
    const late = Promise.withResolvers();
    const request = t.mock.method(globalThis, 'fetch', async url =>
        url.endsWith(a) ? late.promise : Response.json({ id: b, likes: 1234567, dislikes: 3456 }));
    const { configWrite } = await import('../config.js');
    await import('../ui/ratingCounts.js');
    const navigate = hash => {
        location.hash = hash;
        window.dispatchEvent(new Event('hashchange'));
    };
    const labels = () => [up?.['data-tce-count'], down?.['data-tce-count']];
    navigate('#/watch?v=' + a);
    configWrite('fullDislikeCount', false);
    assert.equal(request.mock.callCount(), 0);
    navigate('#/');
    configWrite('enableReturnYouTubeDislike', true);
    player.dispatchEvent(new Event('onStateChange'));
    assert.equal(request.mock.callCount(), 0, 'home previews are private');
    navigate('#/watch?v=' + a);
    navigate('#/watch?v=' + b);
    assert.equal(request.mock.callCount(), 1, 'the player still has the old video');
    video = b;
    player.dispatchEvent(new Event('onPlaybackStartExternal'));
    await setImmediate();
    late.resolve(Response.json({ id: a, likes: 1, dislikes: 2 }));
    await setImmediate();
    assert.deepEqual(labels(), ['1.2M', undefined]);
    down = button();
    repaint();
    assert.deepEqual(labels(), ['1.2M', '3.5K']);
    up.isConnected = false;
    up = undefined;
    repaint();
    assert.deepEqual(labels(), [undefined, '3.5K']);
    up = button();
    repaint();
    assert.deepEqual(labels(), ['1.2M', '3.5K']);
    assert.equal(request.mock.callCount(), 2, 'late controls reuse the counts for the current video');
    configWrite('fullDislikeCount', true);
    assert.deepEqual(labels(), ['1,234,567', '3,456']);
    up.isConnected = down.isConnected = false;
    up = button();
    down = button();
    repaint();
    assert.deepEqual(labels(), ['1,234,567', '3,456']);
    configWrite('hideLikeButton', true);
    assert.deepEqual(labels(), [undefined, '3,456']);
    configWrite('hideLikeButton', false);
    configWrite('hideDislikeButton', true);
    assert.deepEqual(labels(), ['1,234,567', undefined]);

    // Switching the master setting does not uninstall the current player's button filters.
    configWrite('hideLikeButton', true);
    configWrite('enablePatchingVideoPlayer', false);
    video = 'ccccccccccc';
    navigate('#/watch?v=' + video);
    assert.equal(request.mock.callCount(), 2, 'no lookup while both buttons are still hidden');
    video = b;
    navigate('#/watch?v=' + b);
    configWrite('hideLikeButton', false);
    await setImmediate();
    assert.deepEqual(labels(), ['1,234,567', undefined]);
    configWrite('enableReturnYouTubeDislike', false);
    assert.deepEqual(labels(), [undefined, undefined]);
    assert.equal(repaint, null);
});
