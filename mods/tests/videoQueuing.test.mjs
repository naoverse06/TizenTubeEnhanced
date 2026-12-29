// SPDX-License-Identifier: GPL-3.0-only

import assert from 'node:assert/strict';
import test from 'node:test';
import { startResponses } from './helpers/youtubeResponses.mjs';

const play = videoId => ({ watchEndpoint: { videoId } });
const tile = contentId => ({ tileRenderer: { contentId, onSelectCommand: play(contentId) } });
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
    const { tv, parse, startVideoQueue, installCommandHandler } = startResponses({}, {
        _yttv: { player: { instance: client } }, document, setTimeout
    });
    installCommandHandler();
    startVideoQueue();

    function state(id, isPlaying) {
        player.getVideoData = () => ({ video_id: id });
        player.getPlayerStateObject = () => ({ isPlaying, isEnded: !isPlaying });
        player.dispatchEvent(new Event('onStateChange'));
    }
    function end(id) {
        state(id, false);
        t.mock.timers.tick(500);
    }
    const add = parameters => client.resolveCommand({ customAction: { action: 'ADD_TO_QUEUE', parameters } });
    function row() {
        const watch = { pivot: { sectionListRenderer: { contents: [] } } };
        const result = parse({ contents: { singleColumnWatchNextResults: watch } });
        const sections = result.contents.singleColumnWatchNextResults.pivot.sectionListRenderer;
        return sections.contents[0]?.shelfRenderer.content.horizontalListRenderer;
    }
    return { queue: tv.queuedVideos, add, row, played, end, playing: id => state(id, true) };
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

test('queue selection follows a playing tile or lockup and resumes after an unrelated video', t => {
    const { queue, add, playing, end, played, row } = startQueue(t);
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
    assert.equal(queue.lastVideoId, null);
    add(lockup('new'));
    end('outside');
    assert.deepEqual(played, ['third', 'new']);
});
