// SPDX-License-Identifier: GPL-3.0-only

import assert from 'node:assert/strict';
import test from 'node:test';
import { startResponses } from './helpers/youtubeResponses.mjs';

const play = videoId => ({ watchEndpoint: { videoId } });
const tile = (contentId, videoId = contentId) => ({ tileRenderer: { contentId, onSelectCommand: play(videoId) } });
const lockup = contentId => ({ lockupViewModel: {
    contentId, rendererContext: { commandContext: { onTap: { innertubeCommand: play(contentId) } } }
} });

function startQueue(t) {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const played = [];
    const client = { resolveCommand(command) {
        if (command.watchEndpoint) played.push(command.watchEndpoint.videoId);
    } };
    const player = new EventTarget();
    const container = { dataset: {}, style: { removeProperty() {} } };
    let visibleSections;
    const document = {
        querySelector(selector) {
            if (selector === '.html5-video-player') return player;
            if (selector === 'ytlr-player-container') return container;
            if (selector.includes('ytlr-section-list-renderer')) return visibleSections;
            return null;
        },
        getElementById: () => ({ style: { setProperty() {} } })
    };
    const events = new EventTarget();
    const { tv, parse, startVideoQueue, installCommandHandler } = startResponses({}, {
        _yttv: { player: { instance: client } }, document, location: { hash: '#/watch' }, setTimeout, clearTimeout,
        addEventListener: events.addEventListener.bind(events)
    });
    installCommandHandler();
    startVideoQueue();

    function state(id, isPlaying) {
        player.getVideoData = () => ({ video_id: id });
        player.getPlayerStateObject = () => ({ isPlaying, isEnded: !isPlaying });
        player.dispatchEvent(new Event('onStateChange'));
    }
    function end(id, elapsed = 500) {
        state(id, false);
        t.mock.timers.tick(elapsed);
    }
    const add = parameters => client.resolveCommand({ customAction: { action: 'ADD_TO_QUEUE', parameters } });
    function row({ visible = false } = {}) {
        const watch = { pivot: { sectionListRenderer: { contents: [] } } };
        const result = parse({ contents: { singleColumnWatchNextResults: watch } });
        const sections = result.contents.singleColumnWatchNextResults.pivot.sectionListRenderer;
        if (visible) {
            sections.selectedIndex = 0;
            visibleSections = { __instance: { props: { data: sections } }, querySelectorAll: () => [] };
        }
        return sections.contents[0]?.shelfRenderer.content.horizontalListRenderer;
    }
    const clear = () => client.resolveCommand(row().items[0].tileRenderer.onSelectCommand);
    function navigate(hash) {
        tv.location.hash = hash;
        events.dispatchEvent(new Event('hashchange'));
    }
    return { tv, add, clear, client, player, document, row, played, end, playing: id => state(id, true), navigate };
}

test('adding and clearing update the visible queue without moving focus away from the selected video', t => {
    const { add, clear, document, player } = startQueue(t);
    const suggestions = { shelfRenderer: { content: { horizontalListRenderer: { items: [tile('other')] } } } };
    const sections = { contents: [suggestions], selectedIndex: 0 };
    const pivot = { sectionListRenderer: sections };
    player.getWatchNextResponse = () => ({ contents: { singleColumnWatchNextResults: { pivot } } });
    class List {
        constructor(data) { this.props = { data }; }
        refresh() {
            this.rendered = this.props.data.items ?? this.props.data.contents;
            return { nextState: this.state };
        }
    }
    const list = new List(sections);
    const rows = [];
    const query = document.querySelector;
    document.querySelector = selector => selector.includes('ytlr-section-list-renderer')
        ? { __instance: list, querySelectorAll: () => rows } : query(selector);

    add(tile('first'));
    assert.equal(list.rendered[sections.selectedIndex], suggestions);
    const queue = sections.contents[0].shelfRenderer.content.horizontalListRenderer;
    const row = new List(queue);
    rows.push({ __instance: row });
    sections.selectedIndex = 0;
    queue.selectedIndex = 1;
    add(lockup('next'));
    assert.equal(row.rendered.length, 3);
    assert.equal(row.rendered[queue.selectedIndex].tileRenderer.contentId, 'first');
    assert.equal(row.rendered[2].lockupViewModel.contentId, 'next');
    assert.equal(sections.contents.length, 2);

    clear();
    assert.equal(list.rendered.length, 1);
    assert.equal(list.rendered[sections.selectedIndex], suggestions);

    document.querySelector = query;
    add(tile('while-collapsed'));
    const saved = sections.contents[0].shelfRenderer.content.horizontalListRenderer;
    assert.equal(saved.items[1].tileRenderer.contentId, 'while-collapsed');
});

test('a queue starts outside the list, plays both card formats and clears after the last video', t => {
    const { add, end, played, row } = startQueue(t);
    add(tile('first'));
    add(lockup('second'));
    add(tile('third'));
    assert.equal(row().items.length, 4);
    for (const id of ['outside', 'first', 'second', 'third']) end(id);
    assert.deepEqual(played, ['first', 'second', 'third']);
    assert.equal(row(), undefined);
});

test('Home previews leave the queue intact while the mini player can still advance it', t => {
    const { tv, add, navigate, playing, end, row, played } = startQueue(t);
    for (const id of ['A', 'B', 'C']) add(tile(id));
    playing('A');
    navigate('#/');
    playing('B');
    assert.equal(row().selectedIndex, 1);
    end('B');
    end('C');
    assert.deepEqual(played, []);
    assert.equal(row().items.length, 4);
    tv.isPipPlaying = true;
    playing('A');
    end('A');
    assert.deepEqual(played, ['B']);
});

test('repeated videos advance in queue order and select the playing occurrence', t => {
    const { add, playing, end, played, row } = startQueue(t);
    const ids = ['A', 'A', 'B', 'A', 'C'];
    add(tile('A'));
    add(tile('A'));
    add(lockup('B'));
    add(tile('another-card', 'A'));
    add(tile('C'));
    end('outside');
    for (const [index, id] of ids.entries()) {
        playing(id);
        assert.equal(row().selectedIndex, index + 1);
        end(id);
    }
    assert.deepEqual(played, ids);
    assert.equal(row(), undefined);
});

test('selecting the second occurrence of a video continues from that queue position', t => {
    const { add, client, playing, end, played, row } = startQueue(t);
    const repeated = tile('A');
    add(repeated);
    add(tile('B'));
    playing('B');
    const queue = row({ visible: true });
    add(repeated);
    add(tile('C'));

    queue.selectedIndex = 3;
    client.resolveCommand(queue.items[3].tileRenderer.onSelectCommand);
    playing('A');
    assert.equal(row().selectedIndex, 3);
    end('A');
    assert.deepEqual(played, ['A', 'C']);
});

test('Play in the long-press menu uses the selected queue position even with a separate endpoint', t => {
    const { add, client, document, playing, end, played, row } = startQueue(t);
    add(lockup('A'));
    add(tile('B'));
    add(lockup('A'));
    add(tile('C'));
    playing('A');
    row({ visible: true }).selectedIndex = 3;
    const command = { commandExecutorCommand: { commands: [
        { signalAction: { signal: 'CLOSE_POPUP' } }, play('A')
    ] } };
    document.activeElement = { tagName: 'YTLR-BUTTON', __instance: { props: { command } } };
    client.resolveCommand(command);
    playing('A');
    end('A');
    assert.deepEqual(played, ['A', 'C']);
});

test('a highlighted duplicate does not redirect automatic queue playback', t => {
    const { add, playing, end, played, row } = startQueue(t);
    const repeated = lockup('A');
    add(repeated);
    add(tile('B'));
    add(repeated);
    add(tile('C'));
    playing('B');
    row({ visible: true }).selectedIndex = 1;
    end('B');
    playing('A');
    end('A');
    assert.deepEqual(played, ['A', 'C']);
});

test('leaving the watch page cancels the next video without clearing the queue', t => {
    const { tv, add, navigate, end, row, played } = startQueue(t);
    add(tile('A'));
    add(tile('B'));
    end('A', 499);
    navigate('#/');
    navigate('#/watch?v=A');
    t.mock.timers.tick(1);
    assert.deepEqual(played, []);
    assert.equal(row().selectedIndex, 1);

    // The URL may change before the browser delivers hashchange.
    end('A', 499);
    tv.location.hash = '#/';
    t.mock.timers.tick(1);
    assert.deepEqual(played, []);
    navigate('#/watch?v=A');
    end('A');
    assert.deepEqual(played, ['B']);
});

test('clearing during the delay cancels playback even if a new queue is added', t => {
    const { add, clear, end, played } = startQueue(t);
    add(tile('old'));
    end('outside', 499);
    clear();
    add(tile('new'));
    t.mock.timers.tick(1);
    assert.deepEqual(played, []);
    end('outside', 0);
    end('outside');
    assert.deepEqual(played, ['new']);
});

test('selecting a video cancels the queued request before the new video starts playing', t => {
    const { add, client, end, playing, played, row } = startQueue(t);
    add(tile('A'));
    add(tile('B'));
    add(lockup('C'));
    end('A', 204);
    client.resolveCommand(play('C'));
    t.mock.timers.tick(500);
    assert.deepEqual(played, ['C']);
    playing('C');
    assert.equal(row().selectedIndex, 3);
    end('C');
    assert.equal(row(), undefined);
});

test('only automatic suggestions yield to pending queue playback, even for the same video', t => {
    const { add, client, player, end, played } = startQueue(t);
    const auto = play('C');
    const next = play('D');
    const sets = [
        { autoplayVideoRenderer: { autonavEndpointRenderer: { endpoint: auto } } },
        { autoplayVideoRenderer: { autoplayEndpointRenderer: { endpoint: next } } }
    ];
    player.getWatchNextResponse = () => ({
        contents: { singleColumnWatchNextResults: { autoplay: { autoplay: { sets } } } }
    });
    for (const id of ['A', 'B', 'C']) add(tile(id));
    end('A', 220);
    // YouTube wraps the same watch endpoint in a new command for autoplay.
    client.resolveCommand({ ...auto });
    client.resolveCommand({ ...next });
    t.mock.timers.tick(280);
    assert.deepEqual(played, ['B']);

    end('B', 204);
    client.resolveCommand(play('D'));
    t.mock.timers.tick(500);
    assert.deepEqual(played, ['B', 'D']);
    client.resolveCommand({ ...auto });
    assert.deepEqual(played, ['B', 'D', 'C']);
});

test('playback changes without a selection command cancel the timer but keep the queue', t => {
    const { add, end, playing, played, row } = startQueue(t);
    for (const id of ['A', 'B', 'C', 'D']) add(tile(id));
    end('A', 204);
    playing('C');
    t.mock.timers.tick(296);
    assert.deepEqual(played, []);
    assert.equal(row().selectedIndex, 3);

    end('C', 100);
    playing('outside');
    t.mock.timers.tick(400);
    assert.deepEqual(played, []);
    end('outside');
    assert.deepEqual(played, ['D']);
});

test('queue selection follows a playing tile or lockup and resumes after an unrelated video', t => {
    const { add, playing, end, played, row } = startQueue(t);
    add(tile('first'));
    add(lockup('second'));
    add(tile('third'));
    // The first item in the shelf is the Clear Queue button.
    playing('first');
    assert.equal(row().selectedIndex, 1);
    playing('second');
    assert.equal(row().selectedIndex, 2);
    playing('outside');
    end('outside');
    assert.deepEqual(played, ['third']);
    end('third');
    add(lockup('new'));
    assert.equal(row().selectedIndex, 0);
    end('outside');
    assert.deepEqual(played, ['third', 'new']);
});
