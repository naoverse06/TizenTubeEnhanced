// SPDX-License-Identifier: GPL-3.0-only

import assert from 'node:assert/strict';
import test from 'node:test';
import { startTV } from './helpers/tvCommands.mjs';

test('Screen Off ignores the key release, restores the picture and dims only while paused', t => {
    function child(tagName, display = '', priority = '') {
        return { tagName, style: {
            display,
            getPropertyPriority: () => priority,
            setProperty(name, value, nextPriority) {
                this[name] = value;
                if (name === 'display') priority = nextPriority;
            }
        } };
    }
    const container = child('DIV', 'flex', 'important');
    const theme = child('DIV', 'none');
    const normal = child('MAIN');
    const script = child('SCRIPT');
    const svg = child('svg');
    const player = { isPlaying: false };
    const document = {
        body: { children: [container, theme, normal, script, svg] },
        getElementById: () => container,
        querySelector: () => ({ getPlayerStateObject: () => player })
    };
    const tv = startTV(t, { enableScreenDimming: true, dimmingTimeout: 3, dimmingOpacity: 0.6 }, document);
    tv.run('SCREEN_OFF');
    tv.restoreScreenOnInput();
    assert.equal(container.style.display, 'none');
    assert.equal(script.style.display, '');
    assert.equal(svg.style.display, '');
    assert.equal(normal.style.display, 'none');
    const added = child('ASIDE', 'grid');
    document.body.children.push(added);

    tv.window.screenTurnedOffAt -= 1001;
    tv.restoreScreenOnInput();
    assert.equal(theme.style.display, 'none');
    assert.equal(container.style.display, 'flex');
    assert.equal(container.style.getPropertyPriority('display'), 'important');
    assert.equal(normal.style.display, '');
    assert.equal(normal.style.getPropertyPriority('display'), '');
    assert.equal(added.style.display, 'grid');
    t.mock.timers.tick(3000);
    assert.equal(container.style.opacity, '0.4');

    tv.restoreScreenOnInput();
    player.isPlaying = true;
    t.mock.timers.tick(3000);
    assert.equal(container.style.opacity, '1');
});
