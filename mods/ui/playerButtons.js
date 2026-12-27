import { extractAssignedFunctions } from "../utils/ASTParser.js";
import { configRead } from "../config.js";
import { ButtonRenderer } from "./ytUI.js";
import { t } from 'i18next';

function installPlayerButtons() {
    if (!window._yttv) return setTimeout(installPlayerButtons, 250);
    if (!document.querySelector('video')) return setTimeout(installPlayerButtons, 250);
    const methods = Object.keys(window._yttv).filter(key => {
        return typeof window._yttv[key] === 'function' && window._yttv[key].toString().includes('TRANSPORT_CONTROLS_BUTTON_TYPE_FEATURED_ACTION');
    });

    if (methods.length === 0) {
        setTimeout(installPlayerButtons, 250);
        return;
    }

    const originalConstructor = window._yttv[methods[0]];

    function YtlrPlayerActionsContainer() {
        const args = Array.prototype.slice.call(arguments);
        const isClass = /^class\s/.test(originalConstructor.toString());

        function constructAsNew(ctor, argsList) {
            if (typeof Reflect !== 'undefined' && typeof Reflect.construct === 'function') {
                return Reflect.construct(ctor, argsList, YtlrPlayerActionsContainer);
            }
            return new originalConstructor(...argsList);
        }

        if (!(this instanceof YtlrPlayerActionsContainer)) {
            if (isClass) return constructAsNew(originalConstructor, args);
            return originalConstructor.apply(this, args);
        }

        let instance;
        if (isClass) {
            instance = constructAsNew(originalConstructor, args);
        } else {
            originalConstructor.apply(this, args);
            instance = this;
        }

        const functions = extractAssignedFunctions(originalConstructor.toString());

        const pipCommand = {
            "type": "TRANSPORT_CONTROLS_BUTTON_TYPE_PIP",
            "button": {
                "buttonRenderer": ButtonRenderer(
                    false,
                    configRead('enableSwapMPWithPIP') ? t('player.pictureInPicture') : t('player.miniPlayer'),
                    'CLEAR_COOKIES',
                    {
                        customAction: {
                            action: configRead('enableSwapMPWithPIP') ? 'ENTER_PIP' : 'ENTER_MP',
                        }
                    }
                )
            }
        }

        const settingActionGroup = functions.find(func => {
            return func.rhs.includes('TRANSPORT_CONTROLS_BUTTON_TYPE_PLAYBACK_SETTINGS');
        }).left.split('.')[1];

        if (!settingActionGroup) return instance;

        const origSettingActionGroup = instance[settingActionGroup];
        if (configRead('enableMPButton')) {
            instance[settingActionGroup] = function () {
                const res = origSettingActionGroup.apply(this, arguments);
                const idx = res.findIndex(item => item.type === 'TRANSPORT_CONTROLS_BUTTON_TYPE_PLAYBACK_SETTINGS');
                res.find(item => item.type === 'TRANSPORT_CONTROLS_BUTTON_TYPE_PIP') || res.splice(idx, 0, pipCommand);
                return res;
            };
        }

        const previousButtonName = functions.find(func => {
            if (func.rhs.includes('skipNextButton')) {
                const skipNextButtonIndex = func.rhs.indexOf('skipNextButton');
                const skipPreviousButtonIndex = func.rhs.indexOf('skipPreviousButton');
                if (skipPreviousButtonIndex > skipNextButtonIndex) {
                    return true;
                }
            }
        }).left.split('.')[1];

        const nextButtonName = functions.find(func => {
            if (func.rhs.includes('skipPreviousButton')) {
                const skipNextButtonIndex = func.rhs.indexOf('skipNextButton');
                const skipPreviousButtonIndex = func.rhs.indexOf('skipPreviousButton');
                if (skipNextButtonIndex > skipPreviousButtonIndex) {
                    return true;
                }
            }
        }).left.split('.')[1];

        const engagementActionButton = functions.find(func => func.rhs.includes('props.data.engagementActions')).left.split('.')[1];

        configureEngagementButtons(instance, engagementActionButton);

        if (configRead('enablePreviousNextButtons')) {
            if (!previousButtonName || !nextButtonName) return instance;
            instance[previousButtonName] = function () {
                return ButtonRenderer(
                    false,
                    t('player.previous'),
                    'SKIP_PREVIOUS',
                    {
                        signalAction: {
                            signal: 'PLAYER_PLAY_PREVIOUS'
                        }
                    }
                )
            }

            instance[nextButtonName] = function () {
                return ButtonRenderer(
                    false,
                    t('player.next'),
                    'SKIP_NEXT',
                    {
                        signalAction: {
                            signal: 'PLAYER_PLAY_NEXT'
                        }
                    }
                )
            }

        }

        return instance;
    }

    if (configRead('enablePatchingVideoPlayer')) {
        YtlrPlayerActionsContainer.prototype = originalConstructor.prototype;
        window._yttv[methods[0]] = YtlrPlayerActionsContainer;
    }
}

function configureEngagementButtons(instance, method) {
    const addSpeed = method && configRead('enableSpeedControlsButton');
    const showThanks = configRead('enableSuperThanksButton');
    const showAsk = configRead('enableAIAskButton');
    if (!addSpeed && showThanks && showAsk) return;

    const original = instance[method];
    instance[method] = function () {
        const buttons = original.apply(this, arguments);
        if (addSpeed && !buttons.some(item => item.type === 'TRANSPORT_CONTROLS_BUTTON_TYPE_SPEED')) {
            buttons.push({
                type: 'TRANSPORT_CONTROLS_BUTTON_TYPE_SPEED',
                button: {
                    buttonRenderer: ButtonRenderer(false, t('player.playbackSpeed.button'), 'SPEEDOMETER', {
                        customAction: { action: 'TT_SPEED_SETTINGS_SHOW' }
                    })
                }
            });
        }
        if (showThanks && showAsk) return buttons;
        return buttons.filter(({ type }) => {
            if (!showThanks && (type === 'TRANSPORT_CONTROLS_BUTTON_TYPE_SUPER_THANKS'
                || type === 'TRANSPORT_CONTROLS_BUTTON_TYPE_SHOPPING')) return false;
            return showAsk || type !== 'TRANSPORT_CONTROLS_BUTTON_TYPE_YOUCHAT_BUTTON';
        });
    };
}

if (document.readyState === 'complete' || document.readyState === 'interactive') {
    installPlayerButtons();
} else {
    window.addEventListener('DOMContentLoaded', installPlayerButtons);
}
