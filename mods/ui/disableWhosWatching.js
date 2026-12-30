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
// The APK also records its early startup override here, before YouTube caches the visit.
const backupKey = 'tce-profile-overrides';
let savedCooldowns;
let refreshTimer;

function profileMode() {
    if (!configRead('enableWhoIsWatchingMenu')) return 'never';
    return configRead('permanentlyEnableWhoIsWatchingMenu') ? 'always' : 'default';
}

function updateAccountCooldowns(mode) {
    const switches = window.tectonicConfig?.featureSwitches;
    if (!switches || Object.isFrozen(switches)) return;
    if (savedCooldowns?.switches !== switches) savedCooldowns = undefined;

    // Resume uses cached visit times. Leave parent code checks and exit timing alone.
    if (mode === 'default') {
        if (!savedCooldowns) return;
        for (const key of accountCooldowns) {
            if (switches[key] !== savedCooldowns.applied) continue;
            if (savedCooldowns.values[key] === undefined) delete switches[key];
            else switches[key] = savedCooldowns.values[key];
        }
        savedCooldowns = undefined;
        return;
    }

    const cooldown = mode === 'never' ? -1 : 0;
    savedCooldowns ??= { switches, values: {} };
    for (const key of accountCooldowns) {
        if (switches[key] !== savedCooldowns.applied) savedCooldowns.values[key] = switches[key];
        switches[key] = cooldown;
    }
    savedCooldowns.applied = cooldown;
}

function updateProfileActions(mode) {
    let record, backup;
    try {
        const overrides = localStorage[backupKey];
        if (mode === 'default' && !overrides) return;
        backup = JSON.parse(overrides || '{}');
        record = JSON.parse(localStorage[storageKey]);
    } catch {
        return;
    }
    const actions = record?.data?.data;
    if (!actions || typeof actions !== 'object' || !backup || typeof backup !== 'object') return;

    const applied = Date.now() + (mode === 'never' ? 1 : -1) * 7 * 24 * 60 * 60 * 1000;
    let changed = false;
    for (const key of profileActions) {
        const action = actions[key];
        if (!action || typeof action !== 'object') continue;
        // The TV may have recorded a real visit or added a new entry since the last tick.
        const previous = backup[key];
        const ours = previous && previous.applied === action.lastFired;
        if (mode === 'default') {
            if (!ours) continue;
            if (previous.created && action.timesFired === 0 && action.dailiesBitSet === 0
                && Object.keys(action).length === 3) delete actions[key];
            else if (previous.original === undefined) delete action.lastFired;
            // An earlier override can already have placed the timestamp in the future.
            else action.lastFired = previous.original > Date.now() ? Date.now() : previous.original;
        } else {
            if (!ours) backup[key] = { original: action.lastFired };
            backup[key].applied = applied;
            action.lastFired = applied;
        }
        changed = true;
    }
    if (changed) {
        if (mode !== 'default') localStorage[backupKey] = JSON.stringify(backup);
        localStorage[storageKey] = JSON.stringify(record);
    }
    if (mode === 'default') delete localStorage[backupKey];
}

function applyProfileSettings() {
    clearInterval(refreshTimer);
    const mode = profileMode();
    updateAccountCooldowns(mode);
    updateProfileActions(mode);
    if (mode === 'always') {
        refreshTimer = setInterval(() => updateProfileActions(mode), 60000);
    }
}

configChangeEmitter.addEventListener('configChange', ({ detail }) => {
    if (detail.key === 'enableWhoIsWatchingMenu' || detail.key === 'permanentlyEnableWhoIsWatchingMenu') {
        applyProfileSettings();
    }
});

document.addEventListener('visibilitychange', () => {
    if (!document.hidden) updateAccountCooldowns(profileMode());
}, true);

applyProfileSettings();
