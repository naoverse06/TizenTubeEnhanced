// SPDX-License-Identifier: GPL-3.0-only

import assert from 'node:assert/strict';
import test from 'node:test';
import { startTV } from './helpers/tvCommands.mjs';
import { startResponses } from './helpers/youtubeResponses.mjs';

test('resuming without a key press restores brightness even with an empty queue', t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const state = { isPlaying: false };
    const player = Object.assign(new EventTarget(), { getPlayerStateObject: () => state });
    const container = { style: { setProperty(name, value) { this[name] = value; } } };
    const document = {
        getElementById: () => container,
        querySelector: selector => selector === '.html5-video-player' ? player : null
    };
    const tv = startResponses({ enableScreenDimming: true, dimmingTimeout: 10, dimmingOpacity: 1 },
        { document, setTimeout, clearTimeout });
    tv.startVideoQueue();
    tv.restoreScreenOnInput();
    t.mock.timers.tick(10000);
    assert.equal(container.style.opacity, '0');
    state.isPlaying = true;
    player.dispatchEvent(new Event('onStateChange'));
    assert.equal(container.style.opacity, '1');
});

test('disabling auto dimming cancels pending dimming and restores an already dimmed screen', t => {
    const container = { style: { setProperty(name, value) { this[name] = value; } } };
    const document = { getElementById: () => container, querySelector: () => null };
    const tv = startTV(t, { enableScreenDimming: true, dimmingTimeout: 10, dimmingOpacity: 1 }, document);
    tv.openSettings('Appearance', 'Auto dimming');

    tv.restoreScreenOnInput();
    tv.press('Enable');
    t.mock.timers.tick(10000);
    assert.equal(container.style.opacity, '1');

    tv.press('Enable');
    tv.restoreScreenOnInput();
    t.mock.timers.tick(10000);
    assert.equal(container.style.opacity, '0');
    tv.press('Enable');
    assert.equal(container.style.opacity, '1');
});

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
