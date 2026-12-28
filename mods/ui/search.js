import { configChangeEmitter, configRead } from '../config.js';

// YouTube shares the device capabilities with other screens, including comments.
const originalFeatures = new WeakMap();

function updateSearchState(state, hide) {
    const features = state.voiceFeatures;
    if (!hide) {
        if (originalFeatures.has(features)) state.voiceFeatures = originalFeatures.get(features);
        return;
    }
    if (features?.hasSoftMicSupport) {
        state.voiceFeatures = { ...features, hasSoftMicSupport: false };
        originalFeatures.set(state.voiceFeatures, features);
    }

    // The search page remembers both the current and previous focus by name.
    for (const key of Object.keys(state)) {
        if (state[key] === 'VOICE') state[key] = 'KEYBOARD';
    }
}

function focusSearchInput(view) {
    // The inline bar can remember the microphone's focus ID across visits.
    for (const group of view?.children || []) {
        const input = group?.children?.find(child => child?.props?.searchQuery);
        if (input) input.props.focused = true;
        if (group?.props?.idomKey === 'ttshelper') group.props.currentIndex = 1;
    }
}

function refreshSearch() {
    // An unfocused bar can stay mounted behind Settings. YouTube renames the
    // component's refresh method, but it queues the current state unchanged.
    for (const element of document.querySelectorAll('ytlr-search-bar, ytlr-classic-search-page')) {
        const instance = element.__instance;
        if (!instance) continue;
        let prototype = Object.getPrototypeOf(instance);
        while (prototype && prototype !== Object.prototype) {
            const methods = Object.values(Object.getOwnPropertyDescriptors(prototype));
            const refresh = methods.find(({ value }) => typeof value === 'function' &&
                value !== prototype.constructor && /nextState:\s*this\.state\b/.test(value));
            if (refresh) {
                refresh.value.call(instance);
                break;
            }
            prototype = Object.getPrototypeOf(prototype);
        }
    }
}

function installSearchSettings() {
    const mappings = Object.values(window._yttv || {}).find(value => value?.mappings)?.mappings;
    if (typeof mappings?.get !== 'function') return;
    const pending = new Set(['YtlrSearchBar', 'YtlrClassicSearchPage']);

    function install(name) {
        const prototype = mappings.get(name)?.value?.prototype;
        const template = prototype?.template;
        if (typeof template !== 'function') return;
        pending.delete(name);
        prototype.template = function (props, state) {
            const hide = configRead('hideVoiceSearchButton');
            if (state) updateSearchState(state, hide);
            const view = template.apply(this, arguments);
            if (hide && name === 'YtlrSearchBar' && props?.focused) focusSearchInput(view);
            return view;
        };
    }

    pending.forEach(install);
    configChangeEmitter.addEventListener('configChange', ({ detail }) => {
        if (detail.key === 'hideVoiceSearchButton') refreshSearch();
    });
    if (configRead('hideVoiceSearchButton')) refreshSearch();

    // The full search page can be registered after the home screen has loaded.
    if (!pending.size || typeof mappings.set !== 'function') return;
    const set = mappings.set;
    mappings.set = function register(name) {
        const result = set.apply(this, arguments);
        if (pending.has(name)) install(name);
        if (!pending.size && mappings.set === register) mappings.set = set;
        return result;
    };
}

if (document.readyState === 'complete') {
    installSearchSettings();
} else window.addEventListener('load', installSearchSettings);
