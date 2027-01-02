import { configRead, configWrite } from '../config.js';
import { buttonItem } from './components/buttons.js';
import { showModal, overlayPanelItemListRenderer } from './components/dialog.js';
import { refreshComponent } from './refreshComponents.js';
import { t } from 'i18next';

const STUTTER_FIX_SPEED = 1.0001;
// Cobalt's HTMLMediaElement rejects positive rates below 1/16.
const MIN_SPEED = 1 / 16;
const MAX_SPEED = 5;
const HAVE_FUTURE_DATA = 3;
let selectedSpeed;

function supportedSpeed(speed) {
    return Number.isFinite(speed) && speed >= MIN_SPEED && speed <= MAX_SPEED;
}

function savedSpeed() {
    const rate = configRead('videoSpeed');
    return supportedSpeed(rate) ? rate : 1;
}

function applySpeed(video, speed) {
    if (!video || !supportedSpeed(speed)) return false;
    try {
        video.playbackRate = speed;
        return Number(video.playbackRate.toFixed(4)) === speed;
    } catch {
        return false;
    }
}

// A native choice releases the TCE override, including an explicit return to normal speed.
export function setPlayerSpeed(speed) {
    if (speed !== undefined && !applySpeed(document.querySelector('video'), speed)) return;
    selectedSpeed = speed;
    if (configRead('videoSpeed') !== (speed ?? 1)) configWrite('videoSpeed', speed ?? 1);
}

function currentSpeed() {
    const rate = document.querySelector('video')?.playbackRate;
    return supportedSpeed(rate) ? Number(rate.toFixed(4)) : savedSpeed();
}

export function customPlaybackRate() {
    if (selectedSpeed === undefined && savedSpeed() === 1) return;
    return currentSpeed();
}

export function speedSubtitle(rate = currentSpeed()) {
    return { simpleText: rate + '×' };
}

function restoreSpeed(video) {
    const speed = savedSpeed();
    // YouTube can reset the rate between videos, including after a blue-key selection.
    if (selectedSpeed !== undefined || (speed !== 1 && video.playbackRate === 1)) applySpeed(video, speed);
}

// Returning from the speed picker reveals the same gear menu without opening it again.
function refreshSpeedLabel({ target }) {
    if (!configRead('useCustomSpeedMenu') || target !== document.querySelector('video')) return;
    for (const element of document.querySelectorAll('ytlr-compact-link-renderer')) {
        const row = element.__instance;
        const link = row?.props?.data;
        if (link?.serviceEndpoint?.signalAction?.customAction?.action !== 'TT_SPEED_SETTINGS_SHOW') continue;
        link.subtitle = speedSubtitle();
        refreshComponent(row);
    }
}

export function startSpeedControls() {
    document.addEventListener?.('ratechange', refreshSpeedLabel, true);
    // canplay does not bubble and YouTube can replace the video between plays.
    document.addEventListener?.('canplay', ({ target }) => {
        if (target === document.querySelector('video')) restoreSpeed(target);
    }, true);
    const video = document.querySelector?.('video');
    if (video?.readyState >= HAVE_FUTURE_DATA) restoreSpeed(video);
}

export function speedSettings() {
    const rate = currentSpeed();
    const increment = Math.round(configRead('speedSettingsIncrement') * 100);
    const step = increment > 0 ? increment : 25;
    const choices = new Set([1]);
    for (let value = step; value <= MAX_SPEED * 100; value += step) {
        if (supportedSpeed(value / 100)) choices.add(value / 100);
    }
    if (rate !== STUTTER_FIX_SPEED) choices.add(rate);
    const speeds = [...choices].sort((a, b) => a - b);
    const buttons = speeds.map(speed => speedButton(`${speed}x`, speed));
    const selectedIndex = rate === STUTTER_FIX_SPEED ? buttons.length : speeds.indexOf(rate);
    buttons.push(speedButton(t('player.playbackSpeed.fixStuttering'), STUTTER_FIX_SPEED));
    showModal(t('player.playbackSpeed.title'), overlayPanelItemListRenderer(buttons, selectedIndex), 'tt-speed');
}

function speedButton(title, speed) {
    return buttonItem({ title }, null, [
        { signalAction: { signal: 'POPUP_BACK' } },
        { customAction: { action: 'SET_PLAYER_SPEED', parameters: speed } }
    ]);
}
