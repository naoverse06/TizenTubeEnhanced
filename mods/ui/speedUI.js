import { configRead, configWrite } from '../config.js';
import { buttonItem } from './components/buttons.js';
import { showModal, overlayPanelItemListRenderer } from './components/dialog.js';
import { t } from 'i18next';

const STUTTER_FIX_SPEED = 1.0001;
// Cobalt's HTMLMediaElement rejects positive rates below 1/16.
const MIN_SPEED = 1 / 16;
const MAX_SPEED = 5;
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

export function startSpeedControls() {
    const interval = setInterval(() => {
        const video = document.querySelector('video');
        if (!video) return;
        installSpeedControls(video);
        clearInterval(interval);
    }, 1000);
}

function installSpeedControls(video) {
    video.addEventListener('canplay', () => {
        const speed = savedSpeed();
        // YouTube can reset the rate between videos, including after a blue-key selection.
        if (selectedSpeed !== undefined || (speed !== 1 && video.playbackRate === 1)) applySpeed(video, speed);
    });

    const eventHandler = (evt) => {
        if (evt.keyCode == 406 || evt.keyCode == 191) {
            evt.preventDefault();
            evt.stopPropagation();
            if (evt.type === 'keydown') {
                speedSettings();
                return false;
            }
            return true;
        };
    }

    // Red, Green, Yellow, Blue
    // 403, 404, 405, 406
    // ---, 172, 170, 191
    document.addEventListener('keydown', eventHandler, true);
    document.addEventListener('keypress', eventHandler, true);
    document.addEventListener('keyup', eventHandler, true);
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
