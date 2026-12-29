import { extractAssignedFunctions } from "../utils/ASTParser.js";
import { configChangeEmitter, configRead } from "../config.js";
import { ButtonRenderer, refreshComponents } from "./ytUI.js";
import { t } from 'i18next';

// Button patches stay installed until reload. Counts must use the same decision.
export const playerButtonPatchingEnabled = configRead('enablePatchingVideoPlayer');

function installPlayerButtons() {
    if (!window._yttv) return setTimeout(installPlayerButtons, 250);
    if (!document.querySelector('video')) return setTimeout(installPlayerButtons, 250);
    const methods = Object.keys(window._yttv).filter(key => {
        return typeof window._yttv[key] === 'function' && window._yttv[key].toString().includes('TRANSPORT_CONTROLS_BUTTON_TYPE_FEATURED_ACTION');
    });

    const mappings = Object.values(window._yttv).find(value => value?.mappings)?.mappings;
    const originalConstructor = window._yttv[methods[0]] || mappings?.get?.('YtlrPlayerActionsContainer')?.value;
    if (methods.length === 0 && typeof originalConstructor?.prototype?.template !== 'function') {
        setTimeout(installPlayerButtons, 250);
        return;
    }

    if (!playerButtonPatchingEnabled) return;
    let functions;
    try {
        functions = extractAssignedFunctions(originalConstructor.toString());
    } catch {
        // A new syntax unsupported by the parser must not interrupt TV startup.
        return;
    }
    const template = originalConstructor.prototype?.template;
    installRatingButtons(mappings?.get?.('YtlrLikeButtonRenderer')?.value?.prototype);
    configChangeEmitter.addEventListener('configChange', ({ detail }) => {
        if (detail.key === 'hideSubscribeButton' || detail.key === 'hideSaveButton') {
            const indexes = detail.key === 'hideSubscribeButton' ? subscribeIndexByPlayer : saveIndexByPlayer;
            updateButtonFocus(indexes, detail.value);
            refreshComponents('ytlr-player-actions-container');
        } else if (detail.key === 'enableSuperThanksButton' || detail.key === 'enableAIAskButton') {
            refreshComponents('ytlr-player-actions-container');
        } else if (detail.key === 'hideLikeButton' || detail.key === 'hideDislikeButton') {
            refreshComponents('ytlr-player-actions-container, ytlr-player-actions-container ytlr-like-button-renderer');
        }
    });

    // YouTube may already have the constructor or a live player when TCE starts.
    if (typeof template === 'function') {
        const configured = new WeakSet();
        originalConstructor.prototype.template = function () {
            if (!configured.has(this)) {
                configured.add(this);
                configureButtons(this);
            }
            return template.apply(this, arguments);
        };
        return;
    }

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

        configureButtons(instance);
        return instance;
    }

    YtlrPlayerActionsContainer.prototype = originalConstructor.prototype;
    window._yttv[methods[0]] = YtlrPlayerActionsContainer;

    function configureButtons(instance) {
        const promoted = functions.find(func => func.rhs.includes('TRANSPORT_CONTROLS_BUTTON_TYPE_FEATURED_ACTION'))?.left?.split('.')[1];
        if (promoted) {
            const subscription = functions.find(func => func.rhs.includes('subscriptionStateEntity'))?.left?.split('.')[1];
            configureSubscribeButton(instance, promoted, subscription);
        }

        const engagementActionButton = functions.find(func => func.rhs.includes('props.data.engagementActions'))?.left?.split('.')[1];
        if (engagementActionButton) configureEngagementButtons(instance, engagementActionButton);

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
        })?.left?.split('.')[1];

        const origSettingActionGroup = instance[settingActionGroup];
        if (typeof origSettingActionGroup === 'function' && configRead('enableMPButton')) {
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
        })?.left?.split('.')[1];

        const nextButtonName = functions.find(func => {
            if (func.rhs.includes('skipPreviousButton')) {
                const skipNextButtonIndex = func.rhs.indexOf('skipNextButton');
                const skipPreviousButtonIndex = func.rhs.indexOf('skipPreviousButton');
                if (skipNextButtonIndex > skipPreviousButtonIndex) {
                    return true;
                }
            }
        })?.left?.split('.')[1];

        if (configRead('enablePreviousNextButtons')) {
            if (!previousButtonName || !nextButtonName) return;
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
    }
}

function installRatingButtons(prototype) {
    if (!prototype) return;

    function wrap(template) {
        return function () {
            const view = template.apply(this, arguments);
            const hideLike = configRead('hideLikeButton');
            if (hideLike === configRead('hideDislikeButton')) return view;

            // Keep YouTube's own command, rating state and label, without a second focus stop.
            const group = view?.children?.[0];
            if (group?.props?.idomKey !== 'like-dislike-container') return view;
            const key = hideLike ? 'dislike-button' : 'like-button';
            const button = group.children?.find(child => child?.props?.idomKey === key);
            if (button) {
                button.props.focused = group.props.focused;
                view.children[0] = button;
            }
            return view;
        };
    }

    if (typeof prototype.template === 'function') {
        prototype.template = wrap(prototype.template);
        return;
    }
    // The TV renderer assigns its template in the constructor, before its first render.
    Object.defineProperty(prototype, 'template', {
        configurable: true,
        set(template) {
            Object.defineProperty(this, 'template', {
                value: wrap(template), writable: true, configurable: true, enumerable: true
            });
        }
    });
}

const subscribeIndexByPlayer = new WeakMap();
const saveIndexByPlayer = new WeakMap();

function updateButtonFocus(indexes, hidden) {
    // The player numbers all controls from the channel button, including Previous and Play.
    for (const element of document.querySelectorAll('ytlr-player-actions-container')) {
        const player = element.__instance;
        const selected = player?.state?.selectedIndex;
        if (!Number.isInteger(selected) || selected < 0) continue;
        const index = indexes.get(player)?.();
        if (index >= 0 && selected >= index) {
            player.state.selectedIndex = Math.max(0, selected + (hidden ? -1 : 1));
        }
    }
}

function configureSubscribeButton(instance, method, subscription) {
    const original = instance[method];
    if (typeof original !== 'function') return;

    function isSubscribeButton({ type, button }) {
        const renderer = button?.subscribeButtonRenderer;
        if (type !== 'TRANSPORT_CONTROLS_BUTTON_TYPE_SUBSCRIBE' || !renderer) return false;
        // The channel's subscription can change while the original video data is still in use.
        const current = renderer.subscribedEntityKey ? instance[subscription]?.getValue?.() : undefined;
        return (current ?? renderer.subscribed) === false;
    }

    subscribeIndexByPlayer.set(instance, () => original.call(instance)?.findIndex?.(isSubscribeButton));
    instance[method] = function () {
        const actions = original.apply(this, arguments);
        if (!configRead('hideSubscribeButton') || !Array.isArray(actions)) return actions;
        return actions.filter(action => !isSubscribeButton(action));
    };
}

function configureEngagementButtons(instance, method) {
    const original = instance[method];
    if (typeof original !== 'function') return;
    let saveOffset = -1;
    saveIndexByPlayer.set(instance, () => {
        if (saveOffset < 0) return -1;
        // The engagement group starts after Next. The number of channel controls varies by video.
        const next = Array.from(instance.buttons || []).findIndex(item => item.__instance?.props?.idomKey === 'skipNext');
        return next < 0 ? -1 : next + 1 + saveOffset;
    });
    instance[method] = function () {
        const actions = original.apply(this, arguments);
        saveOffset = -1;
        if (!Array.isArray(actions)) return actions;
        const showThanks = configRead('enableSuperThanksButton');
        const showAsk = configRead('enableAIAskButton');
        const hideLike = configRead('hideLikeButton');
        const hideDislike = configRead('hideDislikeButton');
        const buttons = actions.filter(({ type, button }) => {
            if (type === 'TRANSPORT_CONTROLS_BUTTON_TYPE_LIKE_BUTTON' && hideLike) {
                // A single action can contain both buttons. Remove it only when neither remains.
                const pair = button?.likeButtonRenderer;
                return !!pair && !hideDislike && !pair.hideDislikeButton;
            }
            if (type === 'TRANSPORT_CONTROLS_BUTTON_TYPE_DISLIKE_BUTTON' && hideDislike) return false;
            if (!showThanks && (type === 'TRANSPORT_CONTROLS_BUTTON_TYPE_SUPER_THANKS'
                || type === 'TRANSPORT_CONTROLS_BUTTON_TYPE_SHOPPING')) return false;
            return showAsk || type !== 'TRANSPORT_CONTROLS_BUTTON_TYPE_YOUCHAT_BUTTON';
        });
        saveOffset = buttons.findIndex(item => item.type === 'TRANSPORT_CONTROLS_BUTTON_TYPE_ADD_TO_PLAYLIST');
        if (saveOffset >= 0 && configRead('hideSaveButton')) buttons.splice(saveOffset, 1);
        if (configRead('enableSpeedControlsButton') && !buttons.some(item => item.type === 'TRANSPORT_CONTROLS_BUTTON_TYPE_SPEED')) {
            buttons.push({
                type: 'TRANSPORT_CONTROLS_BUTTON_TYPE_SPEED',
                button: {
                    buttonRenderer: ButtonRenderer(false, t('player.playbackSpeed.button'), 'SPEEDOMETER', {
                        customAction: { action: 'TT_SPEED_SETTINGS_SHOW' }
                    })
                }
            });
        }
        return buttons;
    };
}

if (document.readyState === 'complete' || document.readyState === 'interactive') {
    installPlayerButtons();
} else {
    window.addEventListener('DOMContentLoaded', installPlayerButtons);
}
