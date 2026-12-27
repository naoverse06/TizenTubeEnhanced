// SPDX-License-Identifier: GPL-3.0-only

import assert from 'node:assert/strict';
import test from 'node:test';

const key = 'yt.leanback.default::recurring_actions';
const guest = 'startup-screen-account-selector-with-guest';
const readActions = () => JSON.parse(localStorage[key]).data.data;

const defaults = {
    whosWatchingEnabled: true,
    whosWatchingMultiAccountCooldownInMinutes: 120,
    whosWatchingGuestCooldownInMinutes: 30,
    whosWatchingParentCodeCooldownInMinutes: 0,
    whosWatchingAppExitTimerMinutes: 15
};
const featureSwitches = { ...defaults };
globalThis.localStorage = { 'ytaf-configuration': '{"enableWhoIsWatchingMenu":false}' };
globalThis.document = new EventTarget();
globalThis.window = { localStorage, tectonicConfig: { featureSwitches } };
const { configWrite } = await import('../config.js');
await import('../ui/disableWhosWatching.js');

test('resuming with saved accounts respects the menu switch even when YouTube cached the last visit', () => {
    assert.equal(featureSwitches.whosWatchingMultiAccountCooldownInMinutes, -1);
    assert.equal(featureSwitches.whosWatchingGuestCooldownInMinutes, -1);
    assert.equal(featureSwitches.whosWatchingParentCodeCooldownInMinutes, 0);
    assert.equal(featureSwitches.whosWatchingAppExitTimerMinutes, 15);
    assert.equal(featureSwitches.whosWatchingEnabled, true);

    configWrite('enableWhoIsWatchingMenu', true);
    assert.deepEqual(featureSwitches, defaults);
    configWrite('enableWhoIsWatchingMenu', false);
    assert.equal(featureSwitches.whosWatchingMultiAccountCooldownInMinutes, -1);
});

test('resuming with a new TV configuration restores its own cooldowns when re-enabled', () => {
    const refreshed = { ...defaults, whosWatchingMultiAccountCooldownInMinutes: 45 };
    window.tectonicConfig.featureSwitches = { ...refreshed };
    document.dispatchEvent(new Event('visibilitychange'));
    assert.equal(window.tectonicConfig.featureSwitches.whosWatchingMultiAccountCooldownInMinutes, -1);
    configWrite('enableWhoIsWatchingMenu', true);
    assert.deepEqual(window.tectonicConfig.featureSwitches, refreshed);
});

test('changing either profile setting stops old timers and preserves new YouTube records', t => {
    t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: Date.UTC(2026, 0, 20) });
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
