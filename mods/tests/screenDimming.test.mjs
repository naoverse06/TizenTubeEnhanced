// SPDX-License-Identifier: GPL-3.0-only

import assert from 'node:assert/strict';
import test from 'node:test';
import { startTV } from './helpers/tvCommands.mjs';

test('Screen Off ignores the key release, restores the picture and dims only while paused', t => {
    const child = tagName => ({ tagName, style: { setProperty(name, value) { this[name] = value; } } });
    const container = child('DIV');
    const script = child('SCRIPT');
    const svg = child('svg');
    const player = { isPlaying: false };
    const document = {
        body: { children: [container, script, svg] },
        getElementById: () => container,
        querySelector: () => ({ getPlayerStateObject: () => player })
    };
    const tv = startTV(t, { enableScreenDimming: true, dimmingTimeout: 3, dimmingOpacity: 0.6 }, document);
    tv.run('SCREEN_OFF');
    tv.restoreScreenOnInput();
    assert.equal(container.style.display, 'none');
    assert.equal(script.style.display, undefined);
    assert.equal(svg.style.display, undefined);

    tv.window.screenTurnedOffAt -= 1001;
    tv.restoreScreenOnInput();
    assert.equal(container.style.display, 'block');
    t.mock.timers.tick(3000);
    assert.equal(container.style.opacity, '0.4');

    tv.restoreScreenOnInput();
    player.isPlaying = true;
    t.mock.timers.tick(3000);
    assert.equal(container.style.opacity, '1');
});
