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
    const document = {
        querySelector(selector) {
            if (selector === '.html5-video-player') return player;
            if (selector === 'ytlr-player-container') return container;
            return null;
        },
        getElementById: () => ({ style: { setProperty() {} } })
    };
    const { parse, startVideoQueue, installCommandHandler } = startResponses({}, {
        _yttv: { player: { instance: client } }, document, setTimeout, clearTimeout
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
    function row() {
        const watch = { pivot: { sectionListRenderer: { contents: [] } } };
        const result = parse({ contents: { singleColumnWatchNextResults: watch } });
        const sections = result.contents.singleColumnWatchNextResults.pivot.sectionListRenderer;
        return sections.contents[0]?.shelfRenderer.content.horizontalListRenderer;
    }
    const clear = () => client.resolveCommand(row().items[0].tileRenderer.onSelectCommand);
    return { add, clear, row, played, end, playing: id => state(id, true) };
}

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
