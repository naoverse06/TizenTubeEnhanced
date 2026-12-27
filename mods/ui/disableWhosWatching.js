import { configChangeEmitter, configRead } from '../config.js';

const storageKey = 'yt.leanback.default::recurring_actions';
const guestSelector = 'startup-screen-account-selector-with-guest';
const profileActions = [
    guestSelector,
    'whos_watching_fullscreen_zero_accounts',
    'startup-screen-signed-out-welcome-back'
];
const accountCooldowns = [
    'whosWatchingMultiAccountCooldownInMinutes',
    'whosWatchingGuestCooldownInMinutes'
];
let savedCooldowns;
let refreshTimer;

function updateAccountCooldowns(enabled) {
    const switches = window.tectonicConfig?.featureSwitches;
    if (!switches || Object.isFrozen(switches)) return;

    // On resume YouTube uses its cached visit times. A negative cooldown disables
    // automatic selection prompts without disabling the separate parent code check.
    if (enabled) {
        if (savedCooldowns?.switches === switches) Object.assign(switches, savedCooldowns.values);
        savedCooldowns = undefined;
        return;
    }
    if (savedCooldowns?.switches !== switches) savedCooldowns = { switches, values: {} };
    for (const key of accountCooldowns) {
        if (switches[key] === -1) continue;
        savedCooldowns.values[key] = switches[key];
        switches[key] = -1;
    }
}

function updateProfileActions(enabled, alwaysShow) {
    // YouTube may add records between ticks. Never write back a cached snapshot.
    let record;
    try {
        const saved = localStorage[storageKey];
        if (!saved) return;
        record = JSON.parse(saved);
    } catch {
        return;
    }
    const actions = record?.data?.data;
    if (!actions) return;

    const date = new Date();
    const elapsed = date.getTime() - actions[guestSelector]?.lastFired;
    if (enabled && !alwaysShow && elapsed > 0 && elapsed < 2 * 60 * 60 * 1000) return;

    // YouTube uses lastFired to decide whether to offer the profile selector.
    if (!enabled) date.setDate(date.getDate() + 7);
    else if (alwaysShow) date.setDate(date.getDate() - 7);

    for (const key of profileActions) {
        if (actions[key]) actions[key].lastFired = date.getTime();
    }
    localStorage[storageKey] = JSON.stringify(record);
}

function applyProfileSettings() {
    clearInterval(refreshTimer);
    const enabled = configRead('enableWhoIsWatchingMenu');
    const alwaysShow = enabled && configRead('permanentlyEnableWhoIsWatchingMenu');
    updateAccountCooldowns(enabled);
    updateProfileActions(enabled, alwaysShow);
    if (alwaysShow) {
        refreshTimer = setInterval(() => updateProfileActions(enabled, alwaysShow), 60000);
    }
}

configChangeEmitter.addEventListener('configChange', ({ detail }) => {
    if (detail.key === 'enableWhoIsWatchingMenu' || detail.key === 'permanentlyEnableWhoIsWatchingMenu') {
        applyProfileSettings();
    }
});

document.addEventListener('visibilitychange', () => {
    if (!document.hidden) updateAccountCooldowns(configRead('enableWhoIsWatchingMenu'));
}, true);

applyProfileSettings();
