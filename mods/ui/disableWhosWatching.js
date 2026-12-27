import { configChangeEmitter, configRead } from '../config.js';

const storageKey = 'yt.leanback.default::recurring_actions';
const guestSelector = 'startup-screen-account-selector-with-guest';
const profileActions = [
    guestSelector,
    'whos_watching_fullscreen_zero_accounts',
    'startup-screen-signed-out-welcome-back'
];
let refreshTimer;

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

applyProfileSettings();
