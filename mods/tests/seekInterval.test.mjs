// SPDX-License-Identifier: GPL-3.0-only

import assert from 'node:assert/strict';
import test from 'node:test';
import { playbackSettings } from '../ui/settings/playbackSettings.js';

globalThis.window = { localStorage: { 'ytaf-configuration': '{}' } };
const { configRead, configWrite } = await import('../config.js');

test('playback settings offer 5, 10 and 15 second steps and default to 10 for existing users', () => {
    const choices = playbackSettings().options.flatMap(menu => menu?.options ?? [])
        .filter(option => option.key === 'seekInterval');
    assert.deepEqual(choices.map(option => option.value), [5, 10, 15]);
    assert.equal(configRead('seekInterval'), 10);
});

test('a single press moves the pending preview, while holds and the default use normal seeking', async () => {
    const { handleSeekKey } = await import('../features/seekInterval.js');
    const player = {
        progress: { current: 40 },
        seek(direction) {
            this.progress.current += direction === 'forward' ? 10 : -10;
        }
    };
    globalThis.document = { querySelector: () => ({ __instance: { seek: player } }) };
    const youtube = {
        preview(service, time) {
            service.report = time < service.progress.current ? ['rw', 'touch'] : ['fw', 'touch'];
            service.progress.current = Math.max(0, Math.min(time, 60));
        }
    };
    function press(keyCode, release = true) {
        handleSeekKey({ type: 'keydown', keyCode });
        player.seek(keyCode === 39 ? 'forward' : 'rewind');
        if (release) handleSeekKey({ type: 'keyup', keyCode });
        return player.progress.current;
    }

    configWrite('seekInterval', 5);
    assert.equal(press(39), 50, 'an unrecognized YouTube build keeps its normal step');
    window._yttv = youtube;
    handleSeekKey({ type: 'keydown', keyCode: 37 });
    handleSeekKey({ type: 'keyup', keyCode: 37 });
    assert.equal(player.progress.current, 50, 'opening the bar does not seek');
    player.seek('rewind');
    assert.equal(player.progress.current, 40, 'a later player action keeps its normal step');
    assert.equal(press(39), 45);
    assert.equal(press(37), 40);
    configWrite('seekInterval', 15);
    assert.equal(press(39), 55);
    assert.equal(press(39), 60);
    assert.equal(press(37, false), 45);
    assert.equal(press(37), 35);
    configWrite('seekInterval', 10);
    assert.equal(press(39), 45);
});
