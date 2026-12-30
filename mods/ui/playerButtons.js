import { extractAssignedFunctions } from "../utils/ASTParser.js";
import { configChangeEmitter, configRead } from "../config.js";
import { supportsAndroidPip } from '../features/pictureInPicture.js';
import { createButtonRenderer } from './components/buttons.js';
import { refreshComponent, refreshComponents } from './refreshComponents.js';
import { t } from 'i18next';

const FEATURED_ACTION = 'TRANSPORT_CONTROLS_BUTTON_TYPE_FEATURED_ACTION';
const PLAYBACK_SETTINGS = 'TRANSPORT_CONTROLS_BUTTON_TYPE_PLAYBACK_SETTINGS';
const PIP_BUTTON = 'TRANSPORT_CONTROLS_BUTTON_TYPE_PIP';

// Button patches stay installed until reload. Counts must use the same decision.
export const playerButtonPatchingEnabled = configRead('enablePatchingVideoPlayer');

function installPlayerButtons() {
    if (!playerButtonPatchingEnabled) return;
    if (!window._yttv) return setTimeout(installPlayerButtons, 250);
    if (!document.querySelector('video')) return setTimeout(installPlayerButtons, 250);
    const constructorKey = Object.keys(window._yttv).find(key => {
        return typeof window._yttv[key] === 'function' && window._yttv[key].toString().includes(FEATURED_ACTION);
    });

    const mappings = Object.values(window._yttv).find(value => value?.mappings)?.mappings;
    const originalConstructor = window._yttv[constructorKey] || mappings?.get?.('YtlrPlayerActionsContainer')?.value;
    if (constructorKey === undefined && typeof originalConstructor?.prototype?.template !== 'function') {
        setTimeout(installPlayerButtons, 250);
        return;
    }

    let methods;
    try {
        methods = findPlayerButtonMethods(originalConstructor);
    } catch {
        // A new syntax unsupported by the parser must not interrupt TV startup.
        return;
    }
    const template = originalConstructor.prototype?.template;
    installRatingButtons(mappings?.get?.('YtlrLikeButtonRenderer')?.value?.prototype);
    configChangeEmitter.addEventListener('configChange', ({ detail }) => {
        if (['hidePreviousNextButtons', 'hideSubscribeButton', 'hideSaveButton',
            'enableSpeedControlsButton', 'enableMPButton'].includes(detail.key)) {
            for (const element of document.querySelectorAll('ytlr-player-actions-container')) {
                const player = element.__instance;
                if (!actionLayouts.has(player)) continue;
                updateButtonFocus(player, detail.key, detail.value);
                refreshComponent(player);
            }
        } else if (['hideSuperThanksButton', 'hideAIAskButton', 'enableSwapMPWithPIP'].includes(detail.key)) {
            refreshComponents('ytlr-player-actions-container');
        } else if (detail.key === 'hideLikeButton' || detail.key === 'hideDislikeButton') {
            refreshComponents('ytlr-player-actions-container, ytlr-player-actions-container ytlr-like-button-renderer');
        }
    });

    // YouTube may already have the constructor or a live player when TCE starts.
    if (typeof template === 'function') {
        originalConstructor.prototype.template = function () {
            if (!actionLayouts.has(this)) configureButtons(this);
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
    window._yttv[constructorKey] = YtlrPlayerActionsContainer;

    function configureButtons(instance) {
        const { promoted, subscription, engagement, settings, previous, next } = methods;
        const layout = { engagementCount: 0 };
        actionLayouts.set(instance, layout);
        if (promoted) configureSubscribeButton(instance, promoted, subscription);
        if (engagement) configureEngagementButtons(instance, engagement, layout);
        configureMiniPlayerButton(instance, settings, layout);
        configureNavigationButtons(instance, previous, next);
    }
}

function findPlayerButtonMethods(constructor) {
    const assignments = extractAssignedFunctions(constructor.toString());

    // YouTube changes the method names between builds. Identify them by the data they read.
    function methodReading(first, second) {
        const assignment = assignments.find(({ rhs }) => {
            const index = rhs.indexOf(first);
            return index !== -1 && (!second || rhs.indexOf(second) > index);
        });
        return assignment?.left?.split('.')[1];
    }

    return {
        promoted: methodReading(FEATURED_ACTION),
        subscription: methodReading('subscriptionStateEntity'),
        engagement: methodReading('props.data.engagementActions'),
        settings: methodReading(PLAYBACK_SETTINGS),
        // Both methods swap directions for right-to-left layouts, with the RTL branch first.
        previous: methodReading('skipNextButton', 'skipPreviousButton'),
        next: methodReading('skipPreviousButton', 'skipNextButton')
    };
}

function configureMiniPlayerButton(instance, method, layout) {
    const original = instance[method];
    if (typeof original !== 'function') return;
    instance[method] = function () {
        const actions = original.apply(this, arguments);
        layout.mini = undefined;
        if (!Array.isArray(actions) || actions.some(item => item.type === PIP_BUTTON)) return actions;
        const settingsIndex = actions.findIndex(item => item.type === PLAYBACK_SETTINGS);
        const offset = settingsIndex < 0 ? actions.length : settingsIndex;
        layout.mini = { offset, shown: configRead('enableMPButton') };
        if (!layout.mini.shown) return actions;

        const usePip = configRead('enableSwapMPWithPIP') && supportsAndroidPip();
        const buttonRenderer = createButtonRenderer(
            false,
            usePip ? t('player.pictureInPicture') : t('player.miniPlayer'),
            'CLEAR_COOKIES',
            { customAction: { action: usePip ? 'ENTER_PIP' : 'ENTER_MP' } }
        );
        const buttons = actions.slice();
        buttons.splice(offset, 0, {
            type: PIP_BUTTON, button: { buttonRenderer }
        });
        return buttons;
    };
}

function configureNavigationButtons(instance, previous, next) {
    for (const method of [previous, next]) {
        const original = instance[method];
        if (typeof original !== 'function') continue;
        instance[method] = function () {
            // YouTube uses the same result to render the button and decide if it can receive focus.
            if (configRead('hidePreviousNextButtons')) return undefined;
            return original.apply(this, arguments);
        };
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
const actionLayouts = new WeakMap();

function playButtonIndex(player) {
    return Array.from(player.buttons || []).findIndex(item => item.__instance?.props?.idomKey === 'playPause');
}

function updateButtonFocus(player, key, value) {
    // The player numbers all controls from the channel button, including Previous and Play.
    const selected = player.state?.selectedIndex;
    if (!Number.isInteger(selected) || selected < 0) return;

    if (key === 'hidePreviousNextButtons') {
        const current = player.buttons?.[selected]?.__instance?.props?.idomKey;
        if (!value || (current !== 'skipPrevious' && current !== 'skipNext')) return;
        const play = playButtonIndex(player);
        if (play >= 0) player.state.selectedIndex = play;
        return;
    }

    const show = key === 'enableSpeedControlsButton' || key === 'enableMPButton' ? value : !value;
    const index = key === 'hideSubscribeButton' ? subscribeIndexByPlayer.get(player)?.()
        : actionButtonIndex(player, key, show);
    if (!Number.isInteger(index) || index < 0 || selected < index) return;
    player.state.selectedIndex = !show && selected === index
        ? focusAfterRemoval(player, index)
        : selected + (show ? 1 : -1);
}

function focusAfterRemoval(player, index) {
    const usable = position => {
        const props = player.buttons?.[position]?.__instance?.props;
        return props && !props.data?.isDisabled;
    };
    if (usable(index - 1)) return index - 1;
    // A hidden Next is an empty slot. The following control moves into the removed slot.
    if (usable(index + 1)) return index;
    return playButtonIndex(player);
}

function actionButtonIndex(player, key, show) {
    const layout = actionLayouts.get(player);
    const slot = key === 'enableMPButton' ? layout.mini
        : key === 'enableSpeedControlsButton' ? layout.speed : layout.save;
    if (!slot || slot.shown === show) return -1;
    const play = playButtonIndex(player);
    // Next keeps its slot even when hidden. The settings group follows all engagement buttons.
    const preceding = key === 'enableMPButton' ? layout.engagementCount : 0;
    return play < 0 ? -1 : play + 2 + preceding + slot.offset;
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

function configureEngagementButtons(instance, method, layout) {
    const original = instance[method];
    if (typeof original !== 'function') return;
    instance[method] = function () {
        const actions = original.apply(this, arguments);
        layout.save = layout.speed = undefined;
        layout.engagementCount = 0;
        if (!Array.isArray(actions)) return actions;
        const hideThanks = configRead('hideSuperThanksButton');
        const hideAsk = configRead('hideAIAskButton');
        const hideLike = configRead('hideLikeButton');
        const hideDislike = configRead('hideDislikeButton');
        const buttons = actions.filter(({ type, button }) => {
            if (type === 'TRANSPORT_CONTROLS_BUTTON_TYPE_LIKE_BUTTON' && hideLike) {
                // A single action can contain both buttons. Remove it only when neither remains.
                const pair = button?.likeButtonRenderer;
                return !!pair && !hideDislike && !pair.hideDislikeButton;
            }
            if (type === 'TRANSPORT_CONTROLS_BUTTON_TYPE_DISLIKE_BUTTON' && hideDislike) return false;
            if (hideThanks && (type === 'TRANSPORT_CONTROLS_BUTTON_TYPE_SUPER_THANKS'
                || type === 'TRANSPORT_CONTROLS_BUTTON_TYPE_SHOPPING')) return false;
            return !hideAsk || type !== 'TRANSPORT_CONTROLS_BUTTON_TYPE_YOUCHAT_BUTTON';
        });
        const saveOffset = buttons.findIndex(item => item.type === 'TRANSPORT_CONTROLS_BUTTON_TYPE_ADD_TO_PLAYLIST');
        if (saveOffset >= 0) {
            layout.save = { offset: saveOffset, shown: !configRead('hideSaveButton') };
            if (!layout.save.shown) buttons.splice(saveOffset, 1);
        }
        if (!buttons.some(item => item.type === 'TRANSPORT_CONTROLS_BUTTON_TYPE_SPEED')) {
            layout.speed = { offset: buttons.length, shown: configRead('enableSpeedControlsButton') };
        }
        if (layout.speed?.shown) {
            buttons.push({
                type: 'TRANSPORT_CONTROLS_BUTTON_TYPE_SPEED',
                button: {
                    buttonRenderer: createButtonRenderer(false, t('player.playbackSpeed.button'), 'SPEEDOMETER', {
                        customAction: { action: 'TT_SPEED_SETTINGS_SHOW' }
                    })
                }
            });
        }
        layout.engagementCount = buttons.length;
        return buttons;
    };
}

if (document.readyState === 'complete' || document.readyState === 'interactive') {
    installPlayerButtons();
} else {
    window.addEventListener('DOMContentLoaded', installPlayerButtons);
}
