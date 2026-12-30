import { configRead } from '../config.js';
import { enablePip } from '../features/pictureInPicture.js';
import { showSettingsMenu } from '../ui/settings/settingsMenu.js';
import { showOptionMenu } from '../ui/settings/optionMenu.js';
import { showAiChannelPanel } from '../ui/settings/aiChannelSettings.js';
import { turnScreenOff } from '../ui/screenDimming.js';
import { speedSettings } from '../ui/speedUI.js';
import { updatePlaybackMenu, showShareCode } from '../ui/playbackMenu.js';
import { updateSubtitleMenu } from '../ui/subtitleMenu.js';
import { markFeedback, submitFeedbackReason } from '../ui/videoMenu.js';
import checkForUpdates, { respondToUpdate } from '../features/updater.js';
import { addToQueue, clearQueue, handleQueueWatch } from '../features/videoQueuing.js';
import { requestNextAndNavigateChannel } from './videoChannel.js';
import showGuideSettings, { toggleSidebarChannel } from '../ui/sidebarModification.js';
import { applySettings } from './settingCommands.js';

const COMMAND_RETRY_MS = 250;
const COMMAND_RECHECK_MS = 1000;
const ENTER = 13;
const installedHandlers = new WeakSet();
const clientKeys = new Set();
let watching = false;

export function installCommandHandler(onReady) {
    // YouTube can create the video and the service registry before its command router.
    if (!registerCommandHandlers()) {
        setTimeout(() => installCommandHandler(onReady), COMMAND_RETRY_MS);
        return;
    }
    if (!watching) {
        watching = true;
        watchCommandKeys();
        // YouTube can add another router without replacing any of the existing ones.
        setInterval(registerCommandHandlers, COMMAND_RECHECK_MS);
    }
    onReady?.();
}

function watchCommandKeys() {
    // Android can repeat a held Enter key without setting the repeat flag.
    let enterHeld = false;
    window.addEventListener('blur', () => { enterHeld = false; });
    window.addEventListener('keyup', ({ keyCode }) => {
        if (keyCode === ENTER) enterHeld = false;
    }, true);
    window.addEventListener('keydown', ({ keyCode, repeat }) => {
        if (repeat || (keyCode === ENTER && enterHeld)) return;
        // Confirm can target a new router before the next scan. Navigation usually only needs known keys.
        if (keyCode === ENTER) {
            enterHeld = true;
            registerCommandHandlers();
        } else if (!registerCommandHandlers(clientKeys)) {
            registerCommandHandlers();
        }
    }, true);
}

function registerCommandHandlers(keys = Object.keys(window._yttv ?? {})) {
    let ready = false;
    for (const key of keys) {
        const client = window._yttv?.[key]?.instance;
        if (typeof client?.resolveCommand !== 'function') continue;
        ready = true;
        clientKeys.add(key);
        if (installedHandlers.has(client.resolveCommand)) continue;

        const originalResolveCommand = client.resolveCommand;
        client.resolveCommand = function (command, context) {
            if (command.setClientSettingEndpoint) {
                if (applySettings(command.setClientSettingEndpoint.settingDatas)) return true;
            } else if (handleCustomAction(command)) {
                return true;
            } else if (command.openPopupAction?.uniqueId === 'playback-settings') {
                updatePlaybackMenu(command.openPopupAction.popup);
            } else if (command.openPopupAction?.uniqueId === 'CLIENT_OVERLAY_TYPE_CAPTIONS_AUTO_TRANSLATE') {
                updateSubtitleMenu(command.openPopupAction.popup);
            } else if (command.watchEndpoint?.videoId) {
                if (handleQueueWatch(command.watchEndpoint)) return true;
                window.isPipPlaying = false;
                document.querySelector('ytlr-player-container').style.removeProperty('z-index');
            }

            const commands = command.commandExecutorCommand?.commands;
            if (commands) {
                // A setting must be saved before the next command redraws the menu.
                for (const child of commands) {
                    client.resolveCommand(child, context);
                }
                return true;
            }

            const trigger = command.requestAccountSelectorCommand?.identityActionContext?.eventTrigger;
            if (trigger === 'ACCOUNT_EVENT_TRIGGER_ON_EXIT' && !configRead('enableWhosWatchingMenuOnAppExit')) {
                originalResolveCommand.call(this, { signalAction: { signal: 'EXIT_APP' } });
                return false;
            }

            return originalResolveCommand.apply(this, arguments);
        };
        installedHandlers.add(client.resolveCommand);
    }

    return ready;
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
        case 'ADD_TO_QUEUE':
            addToQueue(parameters);
            break;
        case 'CLEAR_QUEUE':
            clearQueue();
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
            turnScreenOff();
            break;
    }
}
