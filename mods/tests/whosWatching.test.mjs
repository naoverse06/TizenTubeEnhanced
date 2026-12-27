// SPDX-License-Identifier: GPL-3.0-only

import assert from 'node:assert/strict';
import test from 'node:test';

const key = 'yt.leanback.default::recurring_actions';
const guest = 'startup-screen-account-selector-with-guest';
const readActions = () => JSON.parse(localStorage[key]).data.data;

test('changing either profile setting stops old timers and preserves new YouTube records', async t => {
    t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: Date.UTC(2026, 0, 20) });
    globalThis.localStorage = { 'ytaf-configuration': '{}' };
    globalThis.window = { localStorage };
    const { configWrite } = await import('../config.js');
    await import('../ui/disableWhosWatching.js');
    assert.equal(localStorage[key], undefined, 'first launch without a profile');

    localStorage[key] = JSON.stringify({ data: { data: { [guest]: { lastFired: 0 } } } });
    configWrite('permanentlyEnableWhoIsWatchingMenu', true);
    configWrite('enableWhoIsWatchingMenu', true);
    assert.ok(readActions()[guest].lastFired < Date.now());

    const latest = JSON.parse(localStorage[key]);
    latest.data.data.other = { lastFired: 42 };
    localStorage[key] = JSON.stringify(latest);
    t.mock.timers.tick(60000);
    assert.deepEqual(readActions().other, { lastFired: 42 });

    configWrite('enableWhoIsWatchingMenu', false);
    t.mock.timers.tick(60000);
    assert.ok(readActions()[guest].lastFired > Date.now());

    configWrite('enableWhoIsWatchingMenu', true);
    configWrite('permanentlyEnableWhoIsWatchingMenu', false);
    const stoppedAt = Date.now();
    t.mock.timers.tick(60000);
    assert.equal(readActions()[guest].lastFired, stoppedAt);
});
