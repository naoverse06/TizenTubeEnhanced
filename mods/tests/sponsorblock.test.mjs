// SPDX-License-Identifier: GPL-3.0-only

import assert from 'node:assert/strict';
import { getEventListeners } from 'node:events';
import test from 'node:test';
import { setImmediate } from 'node:timers/promises';
import i18next from 'i18next';
import en from '../translations/resources/en.json' with { type: 'json' };
import { startResponses } from './helpers/youtubeResponses.mjs';

await i18next.init({ lng: 'en', resources: { en: { translation: en } } });

async function startVideo(t, videoID, segments, { direct = false } = {}) {
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
    t.mock.method(console, 'info', () => {});
    const video = Object.assign(new EventTarget(), { currentTime: 0, paused: false });
    const toasts = [];
    const player = { resolveCommand: command => toasts.push(command.openPopupAction) };
    const settings = {
        enableSponsorBlock: true, enableSponsorBlockToasts: true, enableSponsorBlockMusicOfftopic: true,
        enableSponsorBlockIntro: true, sponsorBlockManualSkips: ['intro'], enableSponsorBlockFiller: false
    };
    globalThis.window = Object.assign(new EventTarget(), {
        localStorage: { 'ytaf-configuration': JSON.stringify(settings) },
        _yttv: { test: { instance: player } }
    });
    globalThis.document = { querySelector: selector => selector === 'video' ? video : null };
    globalThis.location = new URL('https://www.youtube.com/tv');
    if (direct) location.hash = '#/watch?v=' + videoID;
    const request = t.mock.method(globalThis, 'fetch', async () => Response.json([{ videoID, segments }]));
    await import(`../features/sponsorblock.js?${videoID}`);

    async function navigate(id) {
        location.hash = id ? '#/watch?v=' + id : '#/';
        window.dispatchEvent(new Event('hashchange'));
        await setImmediate();
    }
    function playAt(seconds) {
        video.currentTime = seconds;
        video.dispatchEvent(new Event('timeupdate'));
        t.mock.timers.tick(1);
        return video.currentTime;
    }

    if (direct) await setImmediate();
    else await navigate(videoID);
    video.duration = 60;
    return { video, toasts, request, navigate, playAt };
}

test('opening a video directly loads segments once without waiting for navigation', async t => {
    const id = 'directvideo';
    const { request, video, playAt, navigate } = await startVideo(t, id, [
        { UUID: 'ad', category: 'sponsor', segment: [5, 10] }
    ], { direct: true });
    assert.equal(playAt(5), 10);
    await navigate(id);
    assert.equal(request.mock.callCount(), 1);
    assert.equal(getEventListeners(video, 'timeupdate').length, 1);
});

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

test('a late time update crossing a segment start still skips it once', async t => {
    const { playAt, toasts } = await startVideo(t, 'fffffffffff', [
        { UUID: 'automatic', category: 'sponsor', segment: [21, 36] }
    ]);

    // On a busy TV the next time update can run before the pending timer.
    assert.equal(playAt(18.502), 18.502);
    assert.equal(playAt(21.883), 36);
    t.mock.timers.tick(3000);
    assert.equal(toasts.length, 1);
});

test('manual and disabled segments do not mask an automatic skip in the same update', async t => {
    const { playAt, toasts } = await startVideo(t, 'iiiiiiiiiii', [
        { UUID: 'manual', category: 'intro', segment: [19, 27] },
        { UUID: 'disabled', category: 'filler', segment: [20, 24] },
        { UUID: 'automatic', category: 'sponsor', segment: [21, 36] }
    ]);
    playAt(18);
    assert.equal(playAt(22), 36);
    assert.equal(toasts.length, 1);
});

test('a seek into a segment cancels the old timer without skipping the rest', async t => {
    const { video, playAt, toasts } = await startVideo(t, 'ggggggggggg', [
        { UUID: 'automatic', category: 'sponsor', segment: [21, 36] }
    ]);
    playAt(18);
    video.seeking = true;
    video.currentTime = 25;
    video.dispatchEvent(new Event('seeking'));
    t.mock.timers.tick(3000);
    assert.equal(video.currentTime, 25);

    video.seeking = false;
    video.dispatchEvent(new Event('seeked'));
    assert.equal(playAt(25.5), 25.5);
    assert.equal(toasts.length, 0);
});

test('reloading the same video during a seek resumes automatic skips without another seek', async t => {
    const { video, playAt, toasts } = await startVideo(t, 'reloadseek1', [
        { UUID: 'automatic', category: 'sponsor', segment: [10, 16] }
    ]);
    playAt(3);
    video.seeking = true;
    video.currentTime = 5;
    video.dispatchEvent(new Event('seeking'));

    // Reloading cancels the pending seeked event on the same video element.
    video.paused = true;
    video.seeking = false;
    video.currentTime = 0;
    video.dispatchEvent(new Event('emptied'));
    video.dispatchEvent(new Event('timeupdate'));
    video.paused = false;
    video.dispatchEvent(new Event('play'));

    assert.equal(toasts.length, 0);
    assert.equal(playAt(10), 16);
    assert.equal(toasts.length, 1);
});

test('late skips never rewind past an expired segment or into the final second', async t => {
    const { video, playAt, toasts } = await startVideo(t, 'hhhhhhhhhhh', [
        { UUID: 'expired', category: 'sponsor', segment: [21, 36] },
        { UUID: 'outro', category: 'outro', segment: [55, 60] }
    ]);
    playAt(20);
    video.currentTime = 37;
    t.mock.timers.tick(1000);
    assert.equal(video.currentTime, 37);

    playAt(54);
    assert.equal(playAt(59.5), 59.5);
    assert.equal(toasts.length, 0);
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
    assert.equal(toasts[1].popup.overlayToastRenderer.subtitle.simpleText,
        'Not skipping sponsored segment (previous skips: 1)');
    assert.equal(playAt(20), 25);
    t.mock.timers.tick(1000);
    assert.equal(playAt(10), 15);
    assert.equal(playAt(10), 10);
    assert.equal(toasts.at(-1).popup.overlayToastRenderer.subtitle.simpleText,
        'Not skipping sponsored segment (previous skips: 2)');
});

test('an ignored seek never reports a skip and waits for a new playback event before retrying', async t => {
    const { video, toasts } = await startVideo(t, 'wwwwwwwwwww', [
        { UUID: 'automatic', category: 'sponsor', segment: [21, 36] }
    ]);
    let attempts = 0;
    Object.defineProperty(video, 'currentTime', {
        get: () => 21,
        set: () => { attempts++; }
    });

    video.dispatchEvent(new Event('timeupdate'));
    video.dispatchEvent(new Event('timeupdate'));
    assert.equal(toasts.length, 0);
    t.mock.timers.tick(1000);
    assert.equal(attempts, 1);
    video.dispatchEvent(new Event('timeupdate'));
    assert.equal(attempts, 2);
    assert.equal(toasts.length, 0);
});

function simulateSeeks(video, position) {
    Object.defineProperty(video, 'currentTime', {
        get: () => position,
        set: value => {
            position = value;
            video.seeking = true;
            video.dispatchEvent(new Event('seeking'));
        }
    });
    return function finishAt(seconds, atSeeked = seconds) {
        position = seconds;
        video.seeking = false;
        // Cobalt queues timeupdate before seeked, after clearing the seeking flag.
        video.dispatchEvent(new Event('timeupdate'));
        if (!video.seeking) position = atSeeked;
        video.dispatchEvent(new Event('seeked'));
    };
}

test('an asynchronous skip is reported only after the player lands on its target', async t => {
    const { video, toasts } = await startVideo(t, 'asyncvideo1', [
        { UUID: 'automatic', category: 'sponsor', segment: [10, 16] }
    ]);
    const finishAt = simulateSeeks(video, 10);

    video.dispatchEvent(new Event('timeupdate'));
    assert.equal(toasts.length, 0);
    finishAt(26); // The viewer chose a different position while the skip was pending.
    assert.equal(toasts.length, 0);
    t.mock.timers.tick(1000);
    video.currentTime = 10;
    finishAt(10);
    assert.equal(video.seeking, true);
    assert.equal(toasts.length, 0);
    video.dispatchEvent(new Event('seeked')); // An older seek finished while this one was in progress.
    assert.equal(toasts.length, 0);
    finishAt(16);
    assert.equal(toasts.length, 1);
    video.currentTime = 10;
    finishAt(10);
    assert.equal(toasts[1].popup.overlayToastRenderer.subtitle.simpleText,
        'Not skipping sponsored segment (previous skips: 1)');
});

test('overlapping automatic segments skip in one seek without extending through manual segments', async t => {
    const { video, toasts } = await startVideo(t, 'overlap1234', [
        { UUID: 'second', category: 'intro', segment: [18, 30] },
        { UUID: 'manual', category: 'music_offtopic', segment: [27, 38] },
        { UUID: 'first', category: 'sponsor', segment: [10, 20] }
    ]);
    const { configWrite } = await import('../config.js');
    configWrite('sponsorBlockManualSkips', ['music_offtopic']);
    t.after(() => configWrite('sponsorBlockManualSkips', ['intro']));
    const finishAt = simulateSeeks(video, 10);
    video.dispatchEvent(new Event('timeupdate'));
    assert.equal(video.currentTime, 30);
    assert.equal(toasts.length, 0);
    finishAt(30);
    assert.equal(video.currentTime, 30);
    assert.equal(toasts.length, 1);
});

test('a chain of overlaps reaches the last end even when the TV reports the landing late', async t => {
    const { video, toasts } = await startVideo(t, 'overlaplate', [
        { UUID: 'last', category: 'sponsor', segment: [25, 35] },
        { UUID: 'first', category: 'sponsor', segment: [10, 20] },
        { UUID: 'second', category: 'music_offtopic', segment: [18, 30] },
        { UUID: 'inside', category: 'sponsor', segment: [12, 15] }
    ]);
    const finishAt = simulateSeeks(video, 10);
    video.dispatchEvent(new Event('timeupdate'));
    t.mock.timers.tick(500);
    finishAt(video.currentTime + 0.466);
    assert.equal(video.currentTime, 35.466);
    video.dispatchEvent(new Event('seeked'));
    assert.equal(toasts.length, 1);
    video.currentTime = 10;
    finishAt(10);
    assert.equal(toasts[1].popup.overlayToastRenderer.subtitle.simpleText,
        'Not skipping sponsored segment (previous skips: 1)');
});

test('a delayed first update at double speed still triggers the adjacent skip with toasts disabled', async t => {
    const { video, toasts } = await startVideo(t, 'latefast123', [
        { UUID: 'first', category: 'sponsor', segment: [10, 16] },
        { UUID: 'second', category: 'sponsor', segment: [16, 22] }
    ]);
    const { configWrite } = await import('../config.js');
    configWrite('enableSponsorBlockToasts', false);
    t.after(() => configWrite('enableSponsorBlockToasts', true));
    const finishAt = simulateSeeks(video, 10);
    video.playbackRate = 2;
    video.dispatchEvent(new Event('timeupdate'));
    t.mock.timers.tick(500);
    finishAt(16.94, 17);
    assert.equal(video.currentTime, 22);
    assert.equal(toasts.length, 0);
    assert.equal(window.sponsorblock.skipAttempts.get('first').count, 1);
});

test('a replacement seek near the automatic target does not count as a completed skip', async t => {
    const { video, toasts } = await startVideo(t, 'replace1234', [
        { UUID: 'first', category: 'sponsor', segment: [10, 16] }
    ]);
    const finishAt = simulateSeeks(video, 10);
    video.dispatchEvent(new Event('timeupdate'));
    t.mock.timers.tick(500);
    video.currentTime = 16.2;
    finishAt(16.2);
    assert.equal(toasts.length, 0);
    assert.equal(window.sponsorblock.skipAttempts.get('first').count, 0);
});

test('a late seeked event cannot turn an earlier wrong position into a successful skip', async t => {
    const { video, toasts } = await startVideo(t, 'wrongtime12', [
        { UUID: 'first', category: 'sponsor', segment: [10, 16] }
    ]);
    const finishAt = simulateSeeks(video, 10);
    video.dispatchEvent(new Event('timeupdate'));
    video.addEventListener('timeupdate', () => t.mock.timers.tick(2000), { once: true });
    finishAt(17);
    assert.equal(toasts.length, 0);
    assert.equal(window.sponsorblock.skipAttempts.get('first').count, 0);
});

test('automatic segments starting together skip to the furthest end', async t => {
    const { video } = await startVideo(t, 'samestart12', [
        { UUID: 'short', category: 'sponsor', segment: [10, 20] },
        { UUID: 'long', category: 'music_offtopic', segment: [10, 30] }
    ]);
    simulateSeeks(video, 10);
    video.dispatchEvent(new Event('timeupdate'));
    assert.equal(video.currentTime, 30);
});

test('a viewer seek replacing an automatic skip does not skip the overlapping segment', async t => {
    const { video, toasts } = await startVideo(t, 'redirect123', [
        { UUID: 'first', category: 'sponsor', segment: [10, 20] },
        { UUID: 'second', category: 'music_offtopic', segment: [18, 30] }
    ]);
    const finishAt = simulateSeeks(video, 10);
    video.dispatchEvent(new Event('timeupdate'));
    assert.equal(video.currentTime, 30);
    video.currentTime = 20.2;
    finishAt(20.2);
    assert.equal(video.currentTime, 20.2);
    assert.equal(toasts.length, 0);
});

test('adjacent skips report the completed segment even if the next skip is interrupted', async t => {
    const { video, toasts } = await startVideo(t, 'adjacent123', [
        { UUID: 'first', category: 'music_offtopic', segment: [10, 16] },
        { UUID: 'second', category: 'sponsor', segment: [16, 22] }
    ]);
    const finishAt = simulateSeeks(video, 10);
    video.dispatchEvent(new Event('timeupdate'));
    assert.equal(video.currentTime, 16);
    finishAt(16.04);
    assert.equal(video.currentTime, 22);
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0].popup.overlayToastRenderer.subtitle.simpleText, 'Skipping non-music part');
    finishAt(29);
    assert.equal(toasts.length, 1);
});

test('adjacent skips use the landing position even when playback advances before seeked', async t => {
    const { video, toasts } = await startVideo(t, 'slowseek123', [
        { UUID: 'first', category: 'music_offtopic', segment: [10, 16] },
        { UUID: 'second', category: 'sponsor', segment: [16, 22] }
    ]);
    const finishAt = simulateSeeks(video, 10);
    video.dispatchEvent(new Event('timeupdate'));
    assert.equal(video.currentTime, 16);
    finishAt(16.29, 16.31);
    assert.equal(video.currentTime, 22);
    assert.equal(toasts.length, 1);
    finishAt(22.04);
    assert.deepEqual(toasts.map(toast => toast.popup.overlayToastRenderer.subtitle.simpleText),
        ['Skipping non-music part', 'Skipping sponsored segment']);
});

test('a new seek discards the previous landing position before confirming or scheduling a skip', async t => {
    const { video, toasts } = await startVideo(t, 'newseek1234', [
        { UUID: 'first', category: 'music_offtopic', segment: [10, 16] },
        { UUID: 'second', category: 'sponsor', segment: [16, 22] }
    ]);
    const finishAt = simulateSeeks(video, 10);
    video.dispatchEvent(new Event('timeupdate'));
    video.addEventListener('timeupdate', () => { video.currentTime = 19; }, { once: true });
    finishAt(16.29);
    finishAt(19);
    assert.equal(video.currentTime, 19);
    assert.equal(toasts.length, 0);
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

test('a failed request leaves playback alone and the next video fetches its own segments', async t => {
    const { request, navigate, playAt, toasts } = await startVideo(t, 'jjjjjjjjjjj', [
        { UUID: 'old', category: 'sponsor', segment: [10, 15] }
    ]);
    playAt(9);
    request.mock.mockImplementationOnce(async () => { throw new TypeError('offline'); });
    await navigate('kkkkkkkkkkk');
    assert.equal(playAt(10), 10);
    assert.equal(toasts.length, 0);

    request.mock.mockImplementationOnce(async () => Response.json([{
        videoID: 'lllllllllll', segments: [{ UUID: 'new', category: 'sponsor', segment: [10, 20] }]
    }]));
    await navigate('lllllllllll');
    assert.equal(playAt(10), 20);
});

test('a failed request retries only after leaving and reopening the video', async t => {
    const { request, navigate, playAt } = await startVideo(t, 'rrrrrrrrrrr', []);
    const id = 'sssssssssss';
    request.mock.mockImplementationOnce(async () => new Response('', { status: 503 }));
    await navigate(id);
    await navigate(id);
    assert.equal(request.mock.callCount(), 2);

    await navigate(null);
    request.mock.mockImplementationOnce(async () => Response.json([{
        videoID: id, segments: [{ UUID: 'retried', category: 'sponsor', segment: [5, 10] }]
    }]));
    await navigate(id);
    assert.equal(playAt(5), 10);
});

test('a late response cannot attach to the player after a video change', async t => {
    const { request, navigate, video } = await startVideo(t, 'ttttttttttt', []);
    const pending = Promise.withResolvers();
    request.mock.mockImplementationOnce(() => pending.promise);
    await navigate('uuuuuuuuuuu');
    await navigate('vvvvvvvvvvv');

    pending.resolve(Response.json([{
        videoID: 'uuuuuuuuuuu', segments: [{ UUID: 'stale', category: 'sponsor', segment: [1, 5] }]
    }]));
    await setImmediate();
    assert.equal(getEventListeners(video, 'timeupdate').length, 0);
});

test('HTTP errors and unreadable responses cannot supply skip targets', async t => {
    const { request, navigate, playAt } = await startVideo(t, 'mmmmmmmmmmm', []);
    const failedVideo = {
        videoID: 'nnnnnnnnnnn',
        segments: [{ UUID: 'invalid', category: 'sponsor', segment: [5, 10] }]
    };
    const failures = [
        [failedVideo.videoID, Response.json([failedVideo], { status: 503 })],
        ['ooooooooooo', new Response('not JSON')],
        ['ppppppppppp', Response.json({ error: 'unavailable' })]
    ];
    for (const [videoID, response] of failures) {
        request.mock.mockImplementationOnce(async () => response);
        await navigate(videoID);
        assert.equal(playAt(5), 5);
    }
});

test('a malformed segment cannot break playback or hide valid segments', async t => {
    const { playAt } = await startVideo(t, 'qqqqqqqqqqq', [
        null,
        { category: 'sponsor', segment: [1, '15'] },
        { UUID: 'valid', category: 'sponsor', segment: [5, 10] }
    ]);
    assert.equal(playAt(1), 1);
    assert.equal(playAt(5), 10);
});

test('manual skips target the segment end and highlights target the start, even without ad blocking', () => {
    const { tv, parse } = startResponses({
        enableAdBlock: false, enableSponsorBlock: true, enableSponsorBlockHighlight: true,
        sponsorBlockManualSkips: ['intro', 'poi_highlight']
    });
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

test('a late or replaced slider gets one overlay and leaving cancels all pending draws', async t => {
    const { video, navigate } = await startVideo(t, 'slidertest1', [
        { UUID: 'ad', category: 'sponsor', segment: [6, 18] },
        { UUID: 'point', category: 'poi_highlight', segment: [30, 30] }
    ]);
    function element() {
        return {
            classList: { add() {}, contains: () => true },
            style: { setProperty(name, value) { this[name] = value; } },
            children: new Set(),
            appendChild(child) { this.children.add(child); child.parentNode = this; },
            remove() { this.parentNode?.children.delete(this); this.parentNode = null; }
        };
    }
    const observers = new Set();
    globalThis.MutationObserver = class {
        constructor(render) { this.render = render; }
        observe() { observers.add(this.render); }
        disconnect() { observers.delete(this.render); }
    };
    t.after(() => { delete globalThis.MutationObserver; });
    let slider, host;
    let visible = true;
    document.createElement = element;
    document.querySelector = selector => ({
        video,
        'div[idomkey="slider"]': slider,
        'ytlr-redux-connect-ytlr-progress-bar': host,
        'ytlr-progress-bar': { getAttribute: () => String(visible) },
        'div[idomkey="Metadata-Section"]': {}
    })[selector];

    video.dispatchEvent(new Event('durationchange'));
    t.mock.timers.tick(200);
    slider = element();
    host = element();
    t.mock.timers.tick(500);
    assert.equal(host.children.size, 1);
    assert.equal(observers.size, 1);
    const [overlay] = host.children;
    const [ad, point] = overlay.children;
    assert.deepEqual([ad.style.left, ad.style.width, point.style.width], ['10%', '20%', '1%']);

    const [redraw] = observers;
    overlay.remove();
    visible = false;
    redraw();
    assert.equal(overlay.style.display, 'none');
    assert.equal(host.children.size, 1);

    const old = host;
    host = element();
    slider = element();
    visible = true;
    redraw();
    assert.equal(old.children.size, 0);
    assert.equal(host.children.size, 1);
    assert.equal(observers.size, 1);
    assert.equal(getEventListeners(video, 'timeupdate').length, 1);

    slider = null;
    redraw();
    await navigate(null);
    slider = element();
    t.mock.timers.tick(1000);
    redraw();
    assert.equal(observers.size, 0);
    assert.equal(getEventListeners(video, 'durationchange').length, 0);
    assert.equal(host.children.size, 0);
});

test('a pending automatic skip honors new manual and marker choices without changing video', async t => {
    const { video, playAt } = await startVideo(t, 'skipchanges', [
        { UUID: 'ad', category: 'sponsor', segment: [10, 15] }
    ]);
    const { configWriteMany } = await import('../config.js');
    const change = (enabled, manual) => configWriteMany({
        enableSponsorBlockSponsor: enabled, sponsorBlockManualSkips: manual ? ['sponsor'] : ['intro']
    });
    playAt(9);
    change(true, true);
    video.currentTime = 10;
    t.mock.timers.tick(1000);
    assert.equal(video.currentTime, 10);
    change(false, false);
    assert.equal(playAt(10), 10);
    change(true, false);
    assert.equal(playAt(10), 15);
    configWriteMany({ enableSponsorBlock: false });
    assert.equal(window.sponsorblock, null);
    assert.equal(getEventListeners(video, 'timeupdate').length, 0);
});
