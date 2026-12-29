import { settingCommand } from '../youtube/settingCommands.js';
import { configRead } from '../config.js';
import { buttonItem } from './components/buttons.js';
import { showModal, overlayPanelItemListRenderer } from './components/dialog.js';
import { t } from 'i18next';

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
        document.getElementsByTagName('video')[0].playbackRate = configRead('videoSpeed');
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
    const currentSpeed = configRead('videoSpeed');
    let selectedIndex = 0;
    const maxSpeed = 5;
    const increment = configRead('speedSettingsIncrement') || 0.25;
    const buttons = [];
    for (let speed = increment; speed <= maxSpeed; speed += increment) {
        const fixedSpeed = Math.round(speed * 100) / 100;
        buttons.push(speedButton(`${fixedSpeed}x`, fixedSpeed));
        if (currentSpeed === fixedSpeed) {
            selectedIndex = buttons.length - 1;
        }
    }

    buttons.push(speedButton(t('player.playbackSpeed.fixStuttering'), 1.0001));
    showModal(t('player.playbackSpeed.title'), overlayPanelItemListRenderer(buttons, selectedIndex), 'tt-speed');
}

function speedButton(title, speed) {
    const value = speed.toString();
    return buttonItem({ title }, null, [
        { signalAction: { signal: 'POPUP_BACK' } },
        settingCommand('videoSpeed', { intValue: value }),
        { customAction: { action: 'SET_PLAYER_SPEED', parameters: value } }
    ]);
}
