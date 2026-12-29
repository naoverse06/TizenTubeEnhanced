// SPDX-License-Identifier: GPL-3.0-only

import assert from 'node:assert/strict';
import test from 'node:test';
import { setImmediate } from 'node:timers/promises';

async function startVideo(t, videoID, segments) {
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
    t.mock.method(console, 'info', () => {});
    const video = Object.assign(new EventTarget(), { currentTime: 0, paused: false });
    const toasts = [];
    const player = { resolveCommand: command => toasts.push(command.openPopupAction) };
    // The default manual list also includes filler, which would mask a broken category switch.
    const settings = { sponsorBlockManualSkips: ['intro'], enableSponsorBlockFiller: false };
    globalThis.window = Object.assign(new EventTarget(), {
        localStorage: { 'ytaf-configuration': JSON.stringify(settings) },
        _yttv: { test: { instance: player } }
    });
    globalThis.document = { querySelector: selector => selector === 'video' ? video : null };
    globalThis.location = new URL('https://www.youtube.com/tv');
    const request = t.mock.method(globalThis, 'fetch', async () => Response.json([{ videoID, segments }]));
    await import(`../features/sponsorblock.js?${videoID}`);

    async function navigate(id) {
        location.hash = '#/watch?v=' + id;
        window.dispatchEvent(new Event('hashchange'));
        await setImmediate();
    }
    function playAt(seconds) {
        video.currentTime = seconds;
        video.dispatchEvent(new Event('timeupdate'));
        t.mock.timers.tick(1);
        return video.currentTime;
    }

    await navigate(videoID);
    video.duration = 60;
    return { video, toasts, request, navigate, playAt };
}

test('only enabled automatic categories seek, leaving the last second of a video playable', async t => {
    const { playAt, request } = await startVideo(t, 'aaaaaaaaaaa', [
        { UUID: 'manual', category: 'intro', segment: [2, 4] },
        { UUID: 'disabled', category: 'filler', segment: [6, 8] },
        { UUID: 'marker', category: 'poi_highlight', segment: [10, 11] },
        { UUID: 'enabled', category: 'music_offtopic', segment: [45, 60] }
    ]);
    const url = new URL(request.mock.calls[0].arguments[0]);
    assert.deepEqual(JSON.parse(url.searchParams.get('categories')), [
        'sponsor', 'intro', 'outro', 'interaction', 'selfpromo', 'preview', 'filler', 'music_offtopic', 'poi_highlight'
    ]);
    assert.equal(playAt(2), 2);
    assert.equal(playAt(6), 6);
    assert.equal(playAt(10), 10);
    assert.equal(playAt(45), 59);
});

test('a scheduled skip runs at the segment start without another time update', async t => {
    const { video } = await startVideo(t, 'eeeeeeeeeee', [
        { UUID: 'automatic', category: 'sponsor', segment: [21, 36] }
    ]);
    video.currentTime = 20;
    video.dispatchEvent(new Event('timeupdate'));
    t.mock.timers.tick(999);
    assert.equal(video.currentTime, 20);

    video.currentTime = 21;
    t.mock.timers.tick(1);
    assert.equal(video.currentTime, 36);
});

test('repeat protection applies per segment, with one warning during the first second', async t => {
    const { playAt, toasts } = await startVideo(t, 'bbbbbbbbbbb', [
        { UUID: 'second', category: 'sponsor', segment: [20, 25] },
        { UUID: 'first', category: 'sponsor', segment: [10, 15] }
    ]);
    assert.equal(playAt(10.1), 15);
    assert.equal(toasts.length, 1);
    assert.equal(playAt(10), 10);
    assert.equal(playAt(10), 10);
    assert.equal(toasts.length, 2);
    assert.equal(playAt(20), 25);
    t.mock.timers.tick(1000);
    assert.equal(playAt(10), 15);
});

test('pausing or moving to a video without segments cancels a pending skip', async t => {
    const { video, navigate, playAt } = await startVideo(t, 'ccccccccccc', [
        { UUID: 'ad', category: 'sponsor', segment: [10, 15] }
    ]);
    playAt(9);
    video.paused = true;
    video.dispatchEvent(new Event('pause'));
    t.mock.timers.tick(1000);
    assert.equal(video.currentTime, 9);

    video.paused = false;
    video.dispatchEvent(new Event('play'));
    await navigate('ddddddddddd');
    t.mock.timers.tick(1000);
    assert.equal(video.currentTime, 9);
});
