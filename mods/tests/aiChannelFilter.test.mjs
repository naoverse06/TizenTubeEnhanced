// SPDX-License-Identifier: GPL-3.0-only

import assert from 'node:assert/strict';
import test from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { createAiList, parseList, REFRESH_MS } from '../features/aiLists.js';
import { createUploaderLookup } from '../youtube/uploaderLookup.js';

const flagged = 'UC' + 'a'.repeat(22);
const safe = 'UC' + 'b'.repeat(22);

test('AiSList recognizes case-sensitive channel IDs and normalized UTF-8 handles', async () => {
    const handles = await parseList('! Total Channels: 3\r\n@Example\r\n@caf%C3%A9\n' + flagged, false);
    assert.deepEqual([...handles], ['@example', '@café', flagged]);
    const ids = await parseList('! Total Channels: 1 (unique channel IDs)\n' + flagged, true);
    assert.deepEqual([...ids], [flagged]);
    for (const invalid of ['', '! Empty', '<html>', 'UCshort', '@Example', '! Total Channels: 2\n' + safe]) {
        assert.equal(await parseList(invalid, true), null);
    }
});

test('four-hour cache survives restart, malformed updates, network failure and quota errors', async t => {
    let time = 1700000000000;
    let saved, calls = 0;
    let next = flagged;
    const cache = {
        match: async () => saved?.clone(),
        put: async (key, value) => { saved = value; }
    };
    const fetch = async () => {
        calls++;
        if (!next) throw Error('offline');
        return new Response(next);
    };
    const original = globalThis.fetch;
    globalThis.window = { caches: { open: async () => cache } };
    globalThis.fetch = fetch;
    t.mock.method(Date, 'now', () => time);
    t.after(() => { globalThis.fetch = original; delete globalThis.window; });
    const first = createAiList('blocklist_channelids');
    await first.load(() => false);
    assert.equal(calls, 0);
    await Promise.all([first.load(), first.load()]);
    assert.ok(first.has(flagged));
    time += REFRESH_MS - 1000;
    const second = createAiList('blocklist_channelids');
    await second.load();
    assert.equal(second.remaining(), 1000);
    assert.ok(second.has(flagged));
    assert.equal(calls, 1);
    time += 1000;
    for (next of ['<html>', null, '! Total Channels: 2\n' + safe]) {
        await second.load();
        assert.ok(second.has(flagged));
        assert.equal(await saved.clone().text(), flagged);
    }
    assert.equal(calls, 4);
    assert.equal(second.status().state, 'stale');
    next = safe;
    cache.put = async () => { throw Error('quota'); };
    await second.load();
    assert.ok(second.has(safe));
    assert.equal(second.has(flagged), false);
    delete window.caches;
    const memoryOnly = createAiList('blocklist_channelids');
    await memoryOnly.load();
    assert.ok(memoryOnly.has(safe));
    next = null;
    await memoryOnly.load(() => true, true);
    assert.equal(memoryOnly.status().state, 'stale');
    assert.equal(memoryOnly.remaining(), 0);
    assert.ok(memoryOnly.has(safe));
});

test('a few unreadable lines or a slightly wrong total do not discard a list', async () => {
    const ids = Array.from({length:20}, (_, i) => 'UC' + String(i).padStart(22, '0'));
    const parse = (total, lines) => parseList('! Total Channels: ' + total + '\n' + lines.join('\n'), true);
    assert.deepEqual([...await parse(21, ids)], ids);
    assert.deepEqual([...await parse(20, ids.concat('# note'))], ids);
    assert.equal(await parse(40, ids), null, 'a truncated download is still rejected');
    assert.equal(await parse(20, ids.concat(Array(20).fill('<p>'))), null, 'a mostly unreadable file is still rejected');
});

test('the filter keeps subscriptions, playlists, unknown uploaders and channel pages intact', async () => {
    const { filterFeed, createUploaderIndex } = await import('../youtube/aiChannels.js');
    const index = createUploaderIndex();
    const link = browseId => ({ browseEndpoint: { browseId } });
    const tile = (channelId, playlistId) => ({
        tileRenderer: { contentId: 'a-b_1234567', channelId, onSelectCommand: { watchEndpoint: { playlistId } } }
    });
    const ambiguous = tile(flagged);
    ambiguous.tileRenderer.channelNavigationEndpoint = link(safe);
    const playlist = tile(flagged, 'PL1');
    const unknown = { tileRenderer: { contentId: 'otherid0000' } };
    const unrelated = tile(safe);
    unrelated.tileRenderer.onLongPressCommand = link(flagged);
    const video = text => ({ lockupViewModel: {
        contentType: 'LOCKUP_CONTENT_TYPE_VIDEO',
        metadata: { lockupMetadataViewModel: {
            metadata: { contentMetadataViewModel: { metadataRows: [{ metadataParts: [{ text }] }] } }
        } }
    } });
    const kept = [unknown, ambiguous, playlist, unrelated, video({ content: '@example2' }), {}, null];
    const items = [...kept, tile(flagged), video({ content: '@Example' }), video({ content: '@caf%C3%A9' })];
    const gridRenderer = { items };
    const blocked = key => [flagged, '@example', '@café'].includes(key);
    for (const hash of ['#/browse?c=FEsubscriptions', '#/browse?c=FElibrary', '#/history', '#/playlist?list=WL', '#/channel', '']) {
        filterFeed({ contents: { gridRenderer } }, hash, () => true, blocked, index);
        assert.deepEqual(gridRenderer.items, items);
    }
    const surface = { header: { channelHeaderRenderer: {} }, content: { gridRenderer } };
    const response = { contents: { tvBrowseRenderer: { content: { tvSurfaceContentRenderer: surface } } } };
    filterFeed(response, '#/', () => true, blocked, index);
    assert.deepEqual(gridRenderer.items, items);
    const section = { contents: items };
    const contents = { sectionListRenderer: { contents: [{ itemSectionRenderer: section }] } };
    filterFeed({ contents }, '#/search?q=test', key => key === 'aiChannelHome', blocked, index);
    assert.deepEqual(section.contents, items);
    filterFeed({ contents }, '#/search?q=test', key => key === 'aiChannelSearch', blocked, index);
    assert.deepEqual(section.contents, kept);
});

test('retries back off, exceptions match both ID and handle, and daily counts expire', async t => {
    const localStorage = { 'ytaf-configuration': '{}' };
    globalThis.window = { localStorage };
    globalThis.location = { hash: '#/search?q=example' };
    t.after(() => { delete globalThis.window; delete globalThis.location; });
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1700000000000 });
    let online = false;
    const request = t.mock.method(globalThis, 'fetch', async url => {
        if (!online) throw Error('offline');
        return new Response(url.includes('channelids') ? flagged : '@Example');
    });
    const { configWrite } = await import('../config.js');
    const { filterAiChannels, filterStatus, toggleAllowed, updateLists, startAiChannelFilter } =
        await import('../features/aiChannelFilter.js');
    startAiChannelFilter();
    configWrite('enableAiChannelFilter', true);
    await setImmediate();
    assert.equal(filterStatus().state, 'unavailable');
    for (const [delay, calls] of [[60000, 2], [120000, 4]]) {
        t.mock.timers.tick(delay - 1);
        assert.equal(request.mock.callCount(), calls);
        t.mock.timers.tick(1);
        await setImmediate();
        assert.equal(request.mock.callCount(), calls + 2);
    }
    online = true;
    await updateLists(true);
    assert.equal(filterStatus().state, 'ready');

    const browseEndpoint = { browseId: flagged, canonicalBaseUrl: '/@Example' };
    const menu = { menuNavigationItemRenderer: { navigationEndpoint: { browseEndpoint } } };
    function shown() {
        const linked = { tileRenderer: {
            contentId: 'a-b_1234567',
            onLongPressCommand: { showMenuCommand: { menu: { menuRenderer: { items: [menu] } } } }
        } };
        const handle = { tileRenderer: { contentId: 'b-c_1234567', channelNavigationEndpoint: {
            browseEndpoint: { canonicalBaseUrl: '/@EXAMPLE' }
        } } };
        const gridRenderer = { items: [linked, handle] };
        filterAiChannels({ contents: { gridRenderer } });
        return gridRenderer.items.length;
    }
    assert.equal(shown(), 0);
    assert.equal(filterStatus().daily, 2);
    assert.equal(JSON.stringify(localStorage).includes(flagged), false);
    toggleAllowed(flagged);
    assert.equal(shown(), 2);
    assert.equal(filterStatus().recent.length, 0);
    assert.equal(JSON.parse(localStorage['ytaf-configuration']).aiAllowedUploaders[0].alias, '@example');
    toggleAllowed(flagged);
    assert.equal(shown(), 0);
    configWrite('enableAiChannelFilter', false);
    t.mock.timers.tick(86400000);
    assert.equal(shown(), 2);
    assert.equal(filterStatus().daily, 0);
    assert.equal(filterStatus().total, 4);
    assert.equal(filterStatus().state, 'off');
    assert.equal(filterStatus().recent.length, 0);
    assert.equal(request.mock.callCount(), 8);
});

test('stalled uploader requests and response bodies release all twelve slots and allow retries', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const ids = Array.from({ length: 12 }, (_, i) => String(i).padStart(11, '0'));
    const saved = [];
    const lookup = createUploaderLookup((id, url) => saved.push([id, url]));
    const stalled = Promise.withResolvers();
    const signals = [];
    t.mock.method(globalThis, 'fetch', async (url, { signal }) => {
        signals.push(signal);
        if (signals.length <= 6) return stalled.promise;
        if (signals.length <= 12) return { ok: true, json: () => stalled.promise };
        return Response.json({ author_url: 'https://www.youtube.com/@new' });
    });
    const first = lookup(ids);
    await setImmediate();
    assert.equal(signals.length, 12);
    t.mock.timers.tick(1500);
    await first;
    t.mock.timers.tick(6499);
    assert.ok(signals.every(signal => !signal?.aborted));
    t.mock.timers.tick(1);
    await setImmediate();
    const retry = lookup(ids);
    assert.equal(signals.length, 24);
    assert.ok(signals.slice(0, 12).every(signal => signal.aborted));
    await retry;
    stalled.resolve({ author_url: 'https://www.youtube.com/@stale' });
    await setImmediate();
    assert.deepEqual(saved, ids.map(id => [id, 'https://www.youtube.com/@new']));
});

test('disabling AiSList stops pending Home batches and respects canceled subscriptions', async t => {
    const localStorage = { 'ytaf-configuration': '{"enableAiChannelFilter":false}' };
    const { promise, resolve } = Promise.withResolvers();
    const client = {
        fetch({ response }) {
            return { subscribe(observer) {
                observer.next(response);
                observer.complete();
                return { unsubscribe() {} };
            } };
        }
    };
    globalThis.window = { localStorage, _yttv: { app: { mappings: new Map([['KabukiInnerTubeClient', client]]) } } };
    globalThis.location = { hash: '#/' };
    t.after(() => { delete globalThis.window; delete globalThis.location; });
    t.mock.timers.enable({ apis: ['setTimeout'] });
    let sent = 0;
    t.mock.method(globalThis, 'fetch', async url => {
        if (url.includes('raw.githubusercontent.com')) return new Response(url.includes('channelids') ? flagged : '@Example');
        sent++;
        await promise;
        return new Response('', { status: 404 });
    });
    const { configWrite } = await import('../config.js');
    const { updateLists } = await import('../features/aiChannelFilter.js');
    configWrite('enableAiChannelFilter', true);
    await updateLists();
    const items = Array.from({ length: 40 }, (_, i) => ({ tileRenderer: { contentId: String(i).padStart(11, '0') } }));
    const response = { contents: { gridRenderer: { items } } };
    const request = () => client.fetch({ path: '/youtubei/v1/browse', response });
    const canceled = [];
    const visible = [];
    const sub = request().subscribe(() => canceled.push('next'), null, () => canceled.push('complete'));
    request().subscribe({ next: () => visible.push('next'), complete: () => visible.push('complete') });
    assert.ok(sent > 0 && sent < items.length);
    sub.unsubscribe();
    configWrite('enableAiChannelFilter', false);
    const before = sent;
    resolve();
    await setImmediate();
    assert.deepEqual(visible, ['next', 'complete']);
    assert.deepEqual({ sent, canceled }, { sent: before, canceled: [] });
});
