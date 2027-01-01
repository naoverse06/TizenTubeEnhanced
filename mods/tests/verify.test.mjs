// SPDX-License-Identifier: GPL-3.0-only

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import { once } from 'node:events';
import test from 'node:test';
import { runInNewContext, Script } from 'node:vm';
import { verifyDelivery } from '../delivery/verify.mjs';

const root = new URL('../dist/tce-pages/', import.meta.url);
const bytes = await readFile(new URL('v1/userScript.js', root));
const manifest = JSON.parse(await readFile(new URL('v1/manifest.json', root)));
const hash = createHash('sha256').update(bytes).digest('hex');

test('the Pages directory contains only the intended script, release data and attribution', async () => {
    assert.deepEqual((await readdir(root)).sort(), ['LICENSE.txt', 'index.html', 'v1']);
    const index = await readFile(new URL('index.html', root), 'utf8');
    assert.match(index, /<html lang="en">/);
    assert.doesNotMatch(index, /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u);
    assert.deepEqual((await readdir(new URL('v1/', root))).sort(), ['manifest.json', 'userScript.js']);
    assert.equal(manifest.version, JSON.parse(await readFile(new URL('../../package.json', import.meta.url))).version);
    assert.equal(manifest.sha256, hash);
    assert.equal(manifest.bytes, bytes.length);
    assert.match(bytes.toString(), /naoverse06\/TizenTubeCobaltEnhanced/);
    assert.match(bytes.toString(), /TceUpdater/);
    assert.doesNotMatch(bytes.toString(), /reisxd\/TizenTubeCobalt|InstallAppFromURL|__APK_UPDATES_ENABLED__/);
    assert.ok(!bytes.includes('localhost:8099'), 'The TV script must not include the standalone proxy');
});

test('a late network response cannot initialize a second copy over the bundled script', () => {
    const window = { __tceStarted: true };
    runInNewContext(bytes.toString(), { window }, { timeout: 2000 });
    assert.deepEqual(window, { __tceStarted: true });
});

function tvProfileSession() {
    const script = new Script(bytes.toString(), { filename: 'userScript.js' });
    function storage() {
        const data = new Map();
        return {
            getItem: key => data.get(key) ?? null,
            setItem: (key, value) => data.set(key, String(value)),
            removeItem: key => data.delete(key)
        };
    }
    let sessionStorage = storage();
    const localStorage = storage();
    const confirmed = [];
    let resets = 0;

    // Reloads create a new page, but Cobalt can keep reporting the original user agent.
    function visit(blocked, userAgent = 'Cobalt', tvReady = !blocked) {
        const attempts = [];
        let reloads = 0;
        const window = {
            sessionStorage, localStorage, navigator: { userAgent, language: 'en' },
            tectonicConfig: tvReady ? {} : undefined,
            document: {
                readyState: 'complete', currentScript: { id: 'tce-userscript' },
                querySelector: selector => blocked && selector === '.content-container' ? {} : null,
                addEventListener() {}, getElementById() {}, createElement() { return {}; }, head: { appendChild() {} }
            },
            addEventListener() {}, setTimeout() {}, clearTimeout() {}, setInterval() {}, clearInterval() {},
            MutationObserver: class { observe() {} },
            TceScript: { load() {} },
            h5vcc: { tizentube: { SetUserAgent(ua, accepted) {
                if (accepted) confirmed.push(ua);
                else if (ua === '') resets++;
                else attempts.push(ua);
                return true;
            } } },
            location: { hash: '', reload() { reloads++; } }
        };
        window.window = window;
        script.runInNewContext(window, { timeout: 2000 });
        assert.equal(window.__tceStarted, true);
        assert.ok(attempts.length <= reloads);
        assert.ok(reloads <= 1);
        return reloads ? attempts[0] ?? '' : undefined;
    }

    return {
        visit, localStorage, confirmed,
        get resets() { return resets; },
        restart() { sessionStorage = storage(); }
    };
}

test('the TV script tries each profile once on a blocked page without YouTube player services', () => {
    const session = tvProfileSession();
    const { visit, localStorage, confirmed } = session;
    const first = visit(true);
    assert.equal(localStorage.getItem('userAgent'), null, 'a trial must not survive a restart');
    assert.deepEqual(confirmed, []);
    assert.equal(visit(false), undefined);
    assert.deepEqual(confirmed, [first]);
    assert.equal(localStorage.getItem('userAgent'), first);
    session.restart();
    assert.equal(visit(true), first, 'reuse the saved profile after an older APK restarts on the default');
    const second = visit(true);
    assert.ok(first && second);
    assert.notEqual(second, first);
    assert.equal(visit(true), undefined, 'both profiles failed');
    assert.equal(localStorage.getItem('userAgent'), null);
    assert.equal(session.resets, 1, 'discard a failed profile before the next cold start');
    assert.equal(visit(true), undefined, 'another error page must not restart retries');
    assert.equal(session.resets, 1);
    assert.equal(visit(false), undefined);
    session.restart();
    assert.equal(visit(true, first), second, 'skip the profile already used by the failed page');
    assert.equal(visit(true, first), '', 'retry the device default when startup used a TV profile');
    assert.equal(session.resets, 2);
    assert.equal(visit(true, first), undefined, 'do not retry the default twice');
    assert.equal(session.resets, 2);
    assert.equal(visit(false, first), undefined);
    assert.deepEqual(confirmed, [first], 'returning to the default must not save a rejected profile');
    assert.deepEqual(new Set([visit(true, first), visit(true, first)]), new Set([first, second]),
        'after restoring the default, both TV profiles are available again');

    session.restart();
    assert.equal(visit(true, first), second);
    assert.equal(visit(false, first, false), undefined, 'a page without the TV app is not a success');
    assert.deepEqual(confirmed, [first]);
    assert.equal(localStorage.getItem('userAgent'), null);
    session.restart();
    assert.equal(visit(true, first), second);
    assert.equal(visit(false, first), undefined);
    assert.deepEqual(confirmed, [first, second], 'confirm the request profile even if navigator is stale');
});

test('a second rejection skips the active TV profile and can return to the device default', () => {
    const { visit, confirmed, localStorage } = tvProfileSession();
    const first = visit(true);
    visit(false);
    visit(false);
    const second = visit(true);
    assert.ok(second && second !== first, 'do not retry the profile that just failed');
    assert.equal(visit(true), '', 'the startup value in navigator is not the current request profile');
    visit(false);
    assert.deepEqual(confirmed, [first]);
    assert.equal(localStorage.getItem('userAgent'), null);
});

test('a second rejection can retry the startup profile even when navigator never changed', () => {
    const session = tvProfileSession();
    const { visit, confirmed } = session;
    const first = visit(true);
    visit(false);
    session.restart();
    const second = visit(true, first);
    assert.ok(second && second !== first);
    visit(false, first);
    assert.equal(visit(true, first), first, 'retry the startup profile after switching to another one');
    visit(false, first);
    assert.deepEqual(confirmed, [first, second, first]);
});

test('a late player applies quality per video and respects manual pauses during frame rate changes', t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const qualities = [], rates = [], playback = [];
    const settings = { preferredVideoQuality: '720p', autoFrameRate: true, autoFrameRatePauseVideoFor: 500 };
    let player, video;
    const window = {
        localStorage: { 'ytaf-configuration': JSON.stringify(settings) },
        navigator: { language: 'en' }, location: { hash: '', href: 'https://www.youtube.com/tv#/watch' },
        document: {
            querySelector: selector => selector === '.html5-video-player' ? player : selector === 'video' ? video : null,
            getElementById() {}, addEventListener() {}, createElement() { return {}; }, head: { appendChild() {} }
        },
        addEventListener() {}, setTimeout, clearTimeout, setInterval() {}, clearInterval() {},
        MutationObserver: class { observe() {} },
        h5vcc: { tizentube: { SetFrameRate: fps => rates.push(fps) } }
    };
    window.window = window;
    runInNewContext(bytes.toString(), window, { timeout: 2000 });

    // The player element can appear before its methods or video are available.
    player = new EventTarget();
    t.mock.timers.tick(500);
    let id = 'first';
    Object.assign(player, {
        getPlayerStateObject: () => ({ isPlaying: true }),
        getVideoData: () => ({ video_id: id }),
        getVideoStats: () => ({ page: id === 'short' ? 'shortspage' : 'watch' }),
        getAvailableQualityData: () => [{ qualityLabel: '720p', quality: 'hd720' }],
        setPlaybackQualityRange: (low, high) => qualities.push([id, low, high]),
        getStatsForNerds: () => ({ resolution: '1280x720@23.976' })
    });
    for (id of ['first', 'first', 'short', 'second']) player.dispatchEvent(new Event('onStateChange'));
    assert.deepEqual(qualities, [['first', 'hd720', 'hd720'], ['second', 'hd720', 'hd720']]);

    id = 'large';
    player.getAvailableQualityData = () => [];
    player.dispatchEvent(new Event('onStateChange'));
    assert.equal(qualities.length, 2, 'wait until the player has quality options');
    const lower = { qualityLabel: '480p', quality: 'large' };
    const higher = { qualityLabel: '1080p60', quality: 'hd1080' };
    for (const [available, expected] of [
        [[higher, lower, { quality: 'auto' }], 'large'],
        [[{ qualityLabel: '144p', quality: 'tiny' }, higher], 'hd1080'],
        [[higher, { qualityLabel: '360p', quality: 'medium' }], 'medium']
    ]) {
        id = expected;
        player.getAvailableQualityData = () => available;
        player.dispatchEvent(new Event('onStateChange'));
        assert.deepEqual(qualities.at(-1), [id, expected, expected]);
    }

    video = Object.assign(new EventTarget(), {
        pause() {
            playback.push('pause');
            this.paused = true;
            this.dispatchEvent(new Event('pause'));
        },
        play() {
            playback.push('play');
            this.paused = false;
            this.dispatchEvent(new Event('play'));
        }
    });
    player.dispatchEvent(new Event('onPlaybackStartExternal'));
    assert.deepEqual(rates, [23.976]);
    assert.deepEqual(playback, ['pause']);
    t.mock.timers.tick(500);
    assert.deepEqual(playback, ['pause', 'play']);

    playback.length = 0;
    player.dispatchEvent(new Event('onPlaybackStartExternal'));
    t.mock.timers.tick(100);
    video.play();
    t.mock.timers.tick(100);
    video.pause();
    t.mock.timers.tick(300);
    assert.deepEqual(playback, ['pause', 'play', 'pause']);
});

test('frame rate matching releases the display on exit, playback end and disabling the setting', async t => {
    const rates = [];
    let ended = false;
    const player = Object.assign(new EventTarget(), {
        getStatsForNerds: () => ({ resolution: '1920x1080@25' }),
        getPlayerStateObject: () => ({ isEnded: ended })
    });
    globalThis.window = Object.assign(new EventTarget(), {
        localStorage: { 'ytaf-configuration': '{}' },
        location: new URL('https://www.youtube.com/tv#/watch?v=first'),
        h5vcc: { tizentube: { SetFrameRate: rate => rates.push(rate) } }
    });
    globalThis.document = { querySelector: () => player };
    t.after(() => { delete globalThis.document; delete globalThis.window; });
    const { configWrite } = await import('../config.js');
    configWrite('autoFrameRate', true);
    configWrite('autoFrameRatePauseVideoFor', 0);
    await import('../features/autoFrameRate.js');
    const play = () => player.dispatchEvent(new Event('onPlaybackStartExternal'));
    function navigate(hash) {
        window.location.hash = hash;
        window.dispatchEvent(new Event('hashchange'));
    }
    play();
    navigate('#/watch?v=first&t=20');
    player.dispatchEvent(new Event('onStateChange'));
    assert.deepEqual(rates, [25]);
    navigate('#/');
    assert.deepEqual(rates, [25, 0]);
    navigate('#/watch?v=second');
    play();
    ended = true;
    player.dispatchEvent(new Event('onStateChange'));
    assert.deepEqual(rates, [25, 0, 25, 0]);
    ended = false;
    play();
    configWrite('autoFrameRate', false);
    play();
    navigate('#/');
    assert.deepEqual(rates, [25, 0, 25, 0, 25, 0]);
});

test('quality changes retry on the same video, release a fixed range and skip Shorts', async t => {
    const requests = [];
    const player = Object.assign(new EventTarget(), {
        getPlayerStateObject: () => ({ isPlaying: true }),
        getVideoData: () => ({ video_id: 'same-video' }),
        getVideoStats: () => ({ page: 'watch' }),
        getAvailableQualityData: () => [],
        setPlaybackQualityRange: (low, high) => requests.push([low, high])
    });
    globalThis.window = { localStorage: { 'ytaf-configuration': JSON.stringify({ preferredVideoQuality: 'auto' }) } };
    globalThis.document = { querySelector: () => player };
    t.after(() => { delete globalThis.document; delete globalThis.window; });
    const { configWrite } = await import('../config.js');
    await import('../features/preferredVideoQuality.js');

    assert.deepEqual(requests, [], 'leave the native quality alone on startup');
    configWrite('preferredVideoQuality', '480p');
    assert.deepEqual(requests, []);
    player.getAvailableQualityData = () => [{ qualityLabel: '360p', quality: 'medium' }];
    player.dispatchEvent(new Event('onStateChange'));
    player.dispatchEvent(new Event('onStateChange'));
    assert.deepEqual(requests, [['medium', 'medium']]);

    player.getAvailableQualityData = () => [{ qualityLabel: '480p', quality: 'large' }];
    player.dispatchEvent(new Event('onStateChange'));
    assert.equal(requests.length, 1);
    configWrite('preferredVideoQuality', '480p');
    assert.deepEqual(requests[1], ['large', 'large'], 'an explicit selection checks available qualities again');
    configWrite('preferredVideoQuality', 'auto');
    configWrite('preferredVideoQuality', 'auto');
    player.dispatchEvent(new Event('onStateChange'));
    assert.deepEqual(requests.slice(2), [['auto', 'auto']]);

    player.getVideoStats = () => ({ page: 'shortspage' });
    player.getVideoData = () => ({ video_id: 'short' });
    player.dispatchEvent(new Event('onStateChange'));
    configWrite('preferredVideoQuality', '720p');
    assert.equal(requests.length, 3);
    player.getVideoStats = () => ({ page: 'watch' });
    player.getVideoData = () => ({ video_id: 'next' });
    player.getAvailableQualityData = () => [{ qualityLabel: '720p', quality: 'hd720' }];
    player.dispatchEvent(new Event('onStateChange'));
    assert.deepEqual(requests[3], ['hd720', 'hd720']);
});

test('saved caption style survives video changes, track resets and edits made while paused', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const saved = { fontSizeIncrement: 2, color: '#0ff' };
    let id = 'first';
    let style = {};
    const applied = [];
    const player = Object.assign(new EventTarget(), {
        getVideoData: () => ({ video_id: id }),
        getPlayerStateObject: () => ({ isPlaying: true }),
        getSubtitlesUserSettings: () => style,
        updateSubtitlesUserSettings(settings) {
            style = settings;
            applied.push(id);
        }
    });
    globalThis.localStorage = { 'ytaf-configuration': '{}' };
    globalThis.window = { localStorage };
    globalThis.document = { querySelector: () => player };
    t.after(() => { delete globalThis.localStorage; delete globalThis.document; delete globalThis.window; });
    const { configRead, configWrite } = await import('../config.js');
    configWrite('captionStyleSettings', saved);
    configWrite('enableCaptionStylePersistence', true);
    await import('../features/captionStylePersistence.js');
    const emit = type => player.dispatchEvent(new Event(type));
    emit('onStateChange');
    assert.deepEqual(style, saved);

    id = 'second';
    style = { fontSizeIncrement: 0, color: '#fff' };
    emit('captionssettingschanged');
    emit('onCaptionsTrackListChanged');
    emit('onStateChange');
    t.mock.timers.tick(500);
    assert.deepEqual(applied, ['first', 'second']);
    assert.deepEqual(style, saved);
    assert.deepEqual(configRead('captionStyleSettings'), saved);

    // Leave before the debounce expires. The next player settings belong to a different video.
    const changed = { fontSizeIncrement: 3, color: '#ff0' };
    style = { ...changed };
    emit('captionssettingschanged');
    emit('onStateChange');
    assert.deepEqual(style, changed);
    t.mock.timers.tick(100);
    id = 'third';
    style = {};
    emit('captionssettingschanged');
    t.mock.timers.tick(500);
    emit('onStateChange');
    assert.deepEqual(style, changed);
    assert.deepEqual(configRead('captionStyleSettings'), changed);
    id = 'paused';
    player.getPlayerStateObject = () => ({ isPaused: true });
    style = { ...saved };
    emit('captionssettingschanged');
    player.getPlayerStateObject = () => ({ isPlaying: true });
    emit('onStateChange');
    emit('onCaptionsTrackListChanged');
    t.mock.timers.tick(500);
    assert.deepEqual(style, saved, 'resuming must preserve edits made while paused');
    assert.deepEqual(configRead('captionStyleSettings'), saved);

    // A reset can precede the track list by more than the 500 ms save delay.
    for (const delay of [0, 499, 500, 600, 1200]) {
        id = `late-tracks-${delay}`;
        emit('onStateChange');
        style = { fontSizeIncrement: 0, color: '#fff' };
        emit('captionssettingschanged');
        t.mock.timers.tick(delay);
        assert.deepEqual(configRead('captionStyleSettings'), saved, `waiting ${delay} ms for tracks`);
        emit('onCaptionsTrackListChanged');
        t.mock.timers.tick(500);
        assert.deepEqual(style, saved);
        assert.deepEqual(configRead('captionStyleSettings'), saved);
    }

    // Leaving before the track list arrives must not flush the reset as a user edit.
    id = 'abandoned';
    emit('onStateChange');
    style = { fontSizeIncrement: 0, color: '#fff' };
    emit('captionssettingschanged');
    t.mock.timers.tick(100);
    id = 'next';
    emit('onStateChange');
    emit('onCaptionsTrackListChanged');
    t.mock.timers.tick(500);
    assert.deepEqual(style, saved);
    assert.deepEqual(configRead('captionStyleSettings'), saved);

    configWrite('enableCaptionStylePersistence', false);
    id = 'fourth';
    style = {};
    emit('onCaptionsTrackListChanged');
    assert.deepEqual(style, {});
});

test('verify the TV requests and reject incorrect deployments', async t => {
    let cors = '*';
    let scriptCors = '*';
    let script = bytes;
    let mime = 'application/javascript; charset=utf-8';
    let redirect = false;
    const server = createServer((req, res) => {
        if (req.headers.origin !== 'https://www.youtube.com') return res.writeHead(403).end();
        if (req.method === 'HEAD' && req.url === '/v1/userScript.js') {
            return res.writeHead(200, { 'Access-Control-Allow-Origin': cors }).end();
        }
        if (req.method === 'GET' && /^\/v1\/manifest\.json\?v=\d+\.\d+$/.test(req.url)) {
            return res.end(JSON.stringify(manifest));
        }
        if (req.method === 'GET' && /^\/v1\/userScript\.js\?v=\d+\.\d+$/.test(req.url)) {
            if (redirect) return res.writeHead(302, { Location: '/elsewhere' }).end();
            return res.writeHead(200, {
                'Content-Type': mime, 'Access-Control-Allow-Origin': scriptCors
            }).end(script);
        }
        res.writeHead(404).end();
    });
    server.listen(0, '127.0.0.1');
    t.after(() => server.close());
    await once(server, 'listening');
    const base = `http://127.0.0.1:${server.address().port}/v1/`;
    const check = () => verifyDelivery(base, hash, manifest.commit);
    await check();
    await assert.rejects(verifyDelivery(base, hash, 'different version'), /Manifest/);
    cors = 'https://example.org';
    await assert.rejects(check(), /HEAD/);
    cors = 'https://www.youtube.com';
    scriptCors = 'https://example.org';
    await assert.rejects(check(), /GET/);
    scriptCors = 'https://www.youtube.com';
    script = Buffer.from(bytes);
    script[0] ^= 1;
    await assert.rejects(check(), /bytes/);
    script = bytes;
    mime = 'text/html';
    await assert.rejects(check(), /content type/);
    mime = 'text/javascript';
    redirect = true;
    await assert.rejects(check(), /fetch failed/);
    redirect = false;
    await check();
});
