import { configRead, configWrite } from '../config.js';
import { enablePip } from '../features/pictureInPicture.js';
import { showSettingsMenu } from '../ui/settings/settingsMenu.js';
import { showOptionMenu } from '../ui/settings/optionMenu.js';
import { showAiChannelPanel } from '../ui/settings/aiChannelSettings.js';
import { speedSettings } from '../ui/speedUI.js';
import { APP_NAME, showToast } from '../ui/ytUI.js';
import { updatePlaybackMenu, showShareCode } from '../ui/playbackMenu.js';
import { markFeedback, submitFeedbackReason } from '../ui/videoMenu.js';
import checkForUpdates, { respondToUpdate } from '../features/updater.js';
import { t } from 'i18next';
import { requestNextAndNavigateChannel } from '../utils/innerTubeCalls.js';
import showGuideSettings, { toggleSidebarChannel } from '../ui/sidebarModification.js';
import { sendCommand } from './sendCommand.js';

export function installCommandHandler() {
    for (const key in window._yttv) {
        const client = window._yttv[key]?.instance;
        if (!client?.resolveCommand) continue;

        const originalResolveCommand = client.resolveCommand;
        client.resolveCommand = function (command, context) {
            if (command.setClientSettingEndpoint) {
                if (applySettings(command.setClientSettingEndpoint.settingDatas)) return true;
            } else if (handleCustomAction(command)) {
                return true;
            } else if (command.openPopupAction?.uniqueId === 'playback-settings') {
                updatePlaybackMenu(command.openPopupAction.popup);
            } else if (command.watchEndpoint?.videoId) {
                window.isPipPlaying = false;
                document.querySelector('ytlr-player-container').style.removeProperty('z-index');
            }

            const commands = command.commandExecutorCommand?.commands;
            if (commands) {
                // A setting must be saved before the next command redraws the menu.
                for (const child of commands) {
                    if (!handleCustomAction(child)) window._yttv[key].instance.resolveCommand(child, context);
                }
                return true;
            }

            const trigger = command.requestAccountSelectorCommand?.identityActionContext?.eventTrigger;
            if (trigger === 'ACCOUNT_EVENT_TRIGGER_ON_EXIT' && !configRead('enableWhosWatchingMenuOnAppExit')) {
                originalResolveCommand.call(this, { signalAction: { signal: 'EXIT_APP' } });
                return false;
            }

            return originalResolveCommand.call(this, command, context);
        };
    }
}

function applySettings(settings) {
    for (const setting of settings) {
        const key = setting.clientSettingEnum.item;
        if (!key.includes('_')) {
            for (const entry of settings) saveSetting(entry);
        } else if (key === 'I18N_LANGUAGE') {
            const expiry = new Date();
            expiry.setFullYear(expiry.getFullYear() + 10);
            document.cookie = `PREF=hl=${setting.stringValue}; expires=${expiry.toUTCString()};`;
            sendCommand({ signalAction: { signal: 'RELOAD_PAGE' } });
            return true;
        }
    }
    return false;
}

function saveSetting(setting) {
    const key = setting.clientSettingEnum.item;
    const field = Object.keys(setting).find(name => name.includes('Value'));
    const value = field === 'intValue' ? Number(setting[field]) : setting[field];

    if (field === 'arrayValue') {
        const selected = configRead(key);
        const index = selected.indexOf(value);
        if (index === -1) selected.push(value);
        else selected.splice(index, 1);
        configWrite(key, selected);
    } else {
        configWrite(key, value);
    }
}

function handleCustomAction(command) {
    const custom = command.customAction
        || command.signalAction?.customAction
        || command.showEngagementPanelEndpoint?.customAction
        || command.playlistEditEndpoint?.customAction;
    if (!custom) return false;

    runAction(custom.action, custom.parameters);
    return true;
}

function runAction(action, parameters) {
    switch (action) {
        case 'SETTINGS_UPDATE':
            showSettingsMenu(true, parameters);
            break;
        case 'OPTIONS_SHOW':
            showOptionMenu(parameters, parameters.update);
            break;
        case 'AI_CHANNEL_PANEL':
            showAiChannelPanel(parameters);
            break;
        case 'SKIP':
            const backEvent = document.createEvent('Event');
            backEvent.initEvent('keydown', true, true);
            backEvent.keyCode = 27;
            backEvent.which = 27;
            document.dispatchEvent(backEvent);

            document.querySelector('video').currentTime = parameters.time;
            break;
        case 'TT_SETTINGS_SHOW':
            showSettingsMenu();
            break;
        case 'TT_SPEED_SETTINGS_SHOW':
            speedSettings();
            break;
        case 'UPDATE_REMIND_LATER':
        case 'UPDATE_DOWNLOAD':
            respondToUpdate(parameters, action === 'UPDATE_DOWNLOAD');
            break;
        case 'SET_PLAYER_SPEED':
            const speed = Number(parameters);
            document.querySelector('video').playbackRate = speed;
            break;
        case 'ENTER_MP':
            enablePip();
            break;
        case 'ENTER_PIP':
            window.h5vcc.tizentube.EnterPIP();
            break;
        case 'SHOW_TOAST':
            showToast(APP_NAME, parameters);
            break;
        case 'ADD_TO_QUEUE':
            window.queuedVideos.videos.push(parameters);
            showToast(APP_NAME, t('toasts.videoAddedToQueue'));
            break;
        case 'CLEAR_QUEUE':
            window.queuedVideos.videos = [];
            showToast(APP_NAME, t('toasts.videoQueueCleared'));
            break;
        case 'CHECK_FOR_UPDATES':
            checkForUpdates(true);
            break;
        case 'GO_TO_CHANNEL':
            requestNextAndNavigateChannel(parameters);
            break;
        case 'NOT_INTERESTED':
            markFeedback(parameters, 0, true);
            break;
        case 'DONT_RECOMMEND_CHANNEL':
            markFeedback(parameters, 1, false);
            break;
        case 'FEEDBACK_REASON':
            submitFeedbackReason(parameters.token);
            break;
        case 'SHARE':
            showShareCode();
            break;
        case 'SHOW_GUIDE_BUTTONS':
            showGuideSettings('SHOW_GUIDE_BUTTONS', parameters);
            break;
        case 'RELOAD_GUIDE_OPTIONS':
            showGuideSettings(parameters.settingType, true);
            break;
        case 'MOVE_GUIDE_BUTTON':
            showGuideSettings('MOVE_GUIDE_BUTTON', parameters);
            break;
        case 'SHOW_GUIDE_SETTINGS':
            showGuideSettings(parameters);
            break;
        case 'ADD_OR_REMOVE_CHANNEL_TO_SIDEBAR':
            toggleSidebarChannel(parameters);
            break;
        case 'SCREEN_OFF':
            for (const child of document.body.children) {
                if (child.tagName.toLowerCase() === 'script' || child.tagName.toLowerCase() === 'svg') continue;
                child.style.setProperty('display', 'none', 'important');
            }
            window.screenTurnedOffAt = Date.now();
            break;
    }
}
