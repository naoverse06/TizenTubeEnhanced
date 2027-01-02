// SPDX-License-Identifier: GPL-3.0-only

import assert from 'node:assert/strict';
import test from 'node:test';
import { startTV } from './helpers/tvCommands.mjs';

globalThis.window = { localStorage: { 'ytaf-configuration': JSON.stringify({
    enablePatchingVideoPlayer: true, enableSpeedControlsButton: true, enableMPButton: true
}) } };
globalThis.document = { readyState: 'complete', querySelector: selector => selector === 'video' };
const { configWrite } = await import('../config.js');

const button = name => ({ type: 'TRANSPORT_CONTROLS_BUTTON_TYPE_' + name, button: {} });

// YouTube can keep the original component and reuse it across videos.
class PlayerActions {
    constructor(data) {
        this.props = { data };
        this.promoted = () => data.promotedActions.filter(item => item.type === 'TRANSPORT_CONTROLS_BUTTON_TYPE_FEATURED_ACTION');
        this.engagement = () => this.props.data.engagementActions;
        this.settings = () => data.settingActions.filter(item => item.type === 'TRANSPORT_CONTROLS_BUTTON_TYPE_PLAYBACK_SETTINGS');
        this.previous = rtl => rtl ? this.props.data.skipNextButton : this.props.data.skipPreviousButton;
        this.next = rtl => rtl ? this.props.data.skipPreviousButton : this.props.data.skipNextButton;
    }

    template() {
        return [...this.promoted(), this.previous(), button('PLAY'), this.next(), ...this.engagement(), ...this.settings()]
            .filter(Boolean).map(item => item.type);
    }

    refresh() {
        const update = { nextState: this.state };
        this.view = this.template(this.props, update.nextState);
    }
}

test('an open player hides and restores native Previous and Next independently of Super Thanks and Ask', async () => {
    const data = {
        skipPreviousButton: button('PREVIOUS'),
        skipNextButton: button('NEXT'),
        promotedActions: [button('FEATURED_ACTION')],
        engagementActions: ['LIKE_BUTTON', 'SUPER_THANKS', 'YOUCHAT_BUTTON', 'COMMENTS'].map(button),
        settingActions: [button('PLAYBACK_SETTINGS')]
    };
    const player = new PlayerActions(data);
    window._yttv = { PlayerActions };
    await import('../ui/playerButtons.js');
    document.querySelectorAll = selector => selector.includes('ytlr-player-actions-container') ? [{ __instance: player }] : [];
    player.refresh();

    function check(navigation, ...visible) {
        const expected = ['FEATURED_ACTION', ...navigation, 'LIKE_BUTTON', ...visible, 'COMMENTS', 'SPEED', 'PIP', 'PLAYBACK_SETTINGS'];
        assert.deepEqual(player.view, expected.map(name => button(name).type));
    }

    const controls = ['PREVIOUS', 'PLAY', 'NEXT'];
    check(controls, 'SUPER_THANKS', 'YOUCHAT_BUTTON');
    player.buttons = ['item-0', 'skipPrevious', 'playPause', 'skipNext', 'item-0']
        .map(idomKey => ({ __instance: { props: { idomKey } } }));
    player.state = { selectedIndex: 3 };
    configWrite('hidePreviousNextButtons', true);
    check(['PLAY'], 'SUPER_THANKS', 'YOUCHAT_BUTTON');
    assert.equal(player.state.selectedIndex, 2, 'Play replaces a hidden Next as the selected control');
    configWrite('hideSuperThanksButton', true);
    check(['PLAY'], 'YOUCHAT_BUTTON');
    configWrite('hideAIAskButton', true);
    check(['PLAY']);
    configWrite('hidePreviousNextButtons', false);
    check(controls);
    assert.equal(player.previous(true), data.skipNextButton);
    assert.equal(player.next(true), data.skipPreviousButton);
    configWrite('hideSuperThanksButton', false);
    check(controls, 'SUPER_THANKS');
    configWrite('hideAIAskButton', false);
    check(controls, 'SUPER_THANKS', 'YOUCHAT_BUTTON');
    assert.equal(data.engagementActions.length, 4);

    player.state.selectedIndex = 1;
    configWrite('hidePreviousNextButtons', true);
    assert.equal(player.state.selectedIndex, 2, 'Play replaces a hidden Previous as the selected control');
    configWrite('hidePreviousNextButtons', false);
    player.state.selectedIndex = 4;
    configWrite('hidePreviousNextButtons', true);
    assert.equal(player.state.selectedIndex, 4, 'other controls keep their focus');
    player.props.data = { ...data, skipPreviousButton: undefined, skipNextButton: button('NEXT_VIDEO') };
    player.refresh();
    check(['PLAY'], 'SUPER_THANKS', 'YOUCHAT_BUTTON');
    configWrite('hidePreviousNextButtons', false);
    check(['PLAY', 'NEXT_VIDEO'], 'SUPER_THANKS', 'YOUCHAT_BUTTON');
});

test('a player with only one navigation method keeps it and still filters its actions', async () => {
    class CompactPlayer {
        constructor(data) {
            this.previous = rtl => rtl ? data.skipNextButton : data.skipPreviousButton;
            this.props = { data: { engagementActions: [button('COMMENTS'), button('ADD_TO_PLAYLIST'), button('YOUCHAT_BUTTON')] } };
            this.engagement = () => this.props.data.engagementActions;
        }

        template() {
            return this.engagement().filter(item => item.type !== 'TRANSPORT_CONTROLS_BUTTON_TYPE_FEATURED_ACTION');
        }
    }

    window._yttv = { CompactPlayer };
    configWrite('enableSpeedControlsButton', false);
    await import('../ui/playerButtons.js?compact');
    const previous = button('PREVIOUS');
    const player = new CompactPlayer({ skipPreviousButton: previous });
    configWrite('hideAIAskButton', true);
    assert.deepEqual(player.template(), [button('COMMENTS'), button('ADD_TO_PLAYLIST')]);
    assert.equal(player.previous(), previous);
    configWrite('hideSaveButton', true);
    assert.deepEqual(player.template(), [button('COMMENTS')]);
    configWrite('hideSaveButton', false);
    assert.deepEqual(player.template(), [button('COMMENTS'), button('ADD_TO_PLAYLIST')]);
    configWrite('hideAIAskButton', false);
    assert.deepEqual(player.template(), [button('COMMENTS'), button('ADD_TO_PLAYLIST'), button('YOUCHAT_BUTTON')]);
});

test('hiding Subscribe keeps the channel, description and subscribed controls on a reused player', async () => {
    class Actions {
        constructor(data) {
            this.props = { data };
            this.state = { selectedIndex: 3 };
            this.subscription = {
                getValue: () => (this.props.data.subscriptionStateEntity || {}).subscribed
            };
            this.promoted = () => this.props.data.promotedActions.map(item =>
                item.type ? item : { type: 'TRANSPORT_CONTROLS_BUTTON_TYPE_FEATURED_ACTION', button: item.button });
        }

        template() {
            return this.promoted();
        }

        refresh() {
            const update = { nextState: this.state };
            this.view = this.template(this.props, update.nextState);
            this.focused = [...this.view, button('PREVIOUS'), button('PLAY')][update.nextState.selectedIndex];
        }
    }
    const mappings = new Map([['YtlrPlayerActionsContainer', { value: Actions }]]);
    window._yttv = { registry: { mappings } };
    await import('../ui/playerButtons.js?subscribe');

    const channel = button('CHANNEL_BUTTON');
    const about = button('ABOUT_BUTTON');
    const subscribe = button('SUBSCRIBE');
    subscribe.button.subscribeButtonRenderer = { subscribed: false, subscribedEntityKey: 'channel' };
    const player = new Actions({ promotedActions: [channel, about, subscribe] });
    document.querySelectorAll = selector => selector.includes('ytlr-player-actions-container') ? [{ __instance: player }] : [];
    assert.deepEqual(player.template(), [channel, about, subscribe]);
    configWrite('hideSubscribeButton', true);
    assert.deepEqual(player.template(), [channel, about]);
    assert.deepEqual(player.view, [channel, about]);
    assert.deepEqual(player.focused, button('PREVIOUS'));

    player.props.data.subscriptionStateEntity = { subscribed: true };
    assert.deepEqual(player.template(), [channel, about, subscribe], 'a new subscription overrides the initial button data');

    const subscribed = button('SUBSCRIBE');
    subscribed.button.subscribeButtonRenderer = { subscribed: true, notificationPreferenceButton: {} };
    player.props.data = { promotedActions: [channel, about, subscribed] };
    assert.deepEqual(player.template(), [channel, about, subscribed]);
    player.props.data = { promotedActions: [channel, about, subscribe] };
    assert.deepEqual(player.template(), [channel, about]);
    configWrite('hideSubscribeButton', false);
    assert.deepEqual(player.view, [channel, about, subscribe]);
    assert.deepEqual(player.focused, button('PREVIOUS'));
});

test('hiding and restoring Save keeps the selected control even when Next is a placeholder', async () => {
    class Actions {
        constructor() {
            this.props = { data: { engagementActions: ['YOUCHAT_BUTTON', 'COMMENTS', 'ADD_TO_PLAYLIST'].map(button) } };
            this.engagement = () => this.props.data.engagementActions;
            this.state = { selectedIndex: 5 };
            this.buttons = ['playPause', 'skipNext'].map(idomKey => ({ __instance: { props: { idomKey } } }));
        }

        template() {
            return [button('PLAY'), button('NEXT'), ...this.engagement(), button('PLAYBACK_SETTINGS')];
        }

        refresh() {
            const update = { nextState: this.state };
            this.focused = this.template()[update.nextState.selectedIndex];
        }
    }
    window._yttv = { registry: { mappings: new Map([['YtlrPlayerActionsContainer', { value: Actions }]]) } };
    configWrite('enableSpeedControlsButton', false);
    await import('../ui/playerButtons.js?save');
    const player = new Actions();
    document.querySelectorAll = () => [{ __instance: player }];
    player.refresh();
    assert.deepEqual(player.focused, button('PLAYBACK_SETTINGS'));
    configWrite('hideSaveButton', true);
    assert.equal(player.state.selectedIndex, 4);
    assert.deepEqual(player.focused, button('PLAYBACK_SETTINGS'));
    configWrite('hideSaveButton', false);
    assert.equal(player.state.selectedIndex, 5);
    assert.deepEqual(player.focused, button('PLAYBACK_SETTINGS'));

    player.buttons[1] = {};
    configWrite('hideSaveButton', true);
    assert.deepEqual(player.focused, button('PLAYBACK_SETTINGS'));
    configWrite('hideSaveButton', false);
    assert.deepEqual(player.focused, button('PLAYBACK_SETTINGS'));
});

test('a shared rating control keeps only the requested native buttons and their focus', async () => {
    class Actions {
        constructor(data) {
            this.props = { data };
            this.engagement = () => this.props.data.engagementActions;
        }

        template() {
            return this.engagement();
        }
    }
    class Ratings {
        constructor() {
            this.template = ({ focused }) => ({
                children: [{
                    props: { idomKey: 'like-dislike-container', focused },
                    children: ['like-button', 'dislike-button'].map(idomKey => ({ props: { idomKey, focused: false } }))
                }]
            });
        }

        refresh() {
            const update = { nextState: this.state };
            this.view = this.template({ focused: false }, update.nextState);
        }
    }
    const mappings = new Map([
        ['YtlrPlayerActionsContainer', { value: Actions }],
        ['YtlrLikeButtonRenderer', { value: Ratings }]
    ]);
    window._yttv = { registry: { mappings } };
    configWrite('enableSpeedControlsButton', false);
    await import('../ui/playerButtons.js?ratings');

    const pair = button('LIKE_BUTTON');
    pair.button.likeButtonRenderer = { hideDislikeButton: false };
    const comments = button('COMMENTS');
    const player = new Actions({ engagementActions: [pair, comments] });
    const ratings = new Ratings();
    document.querySelectorAll = () => [{ __instance: ratings }];
    const render = () => ratings.template({ focused: true }).children[0].props;
    assert.deepEqual(player.template(), [pair, comments]);
    assert.equal(render().idomKey, 'like-dislike-container');
    ratings.refresh();
    configWrite('hideLikeButton', true);
    assert.equal(ratings.view.children[0].props.idomKey, 'dislike-button', 'the open player updates before the next key press');
    assert.deepEqual(player.template(), [pair, comments]);
    assert.deepEqual(render(), { idomKey: 'dislike-button', focused: true });
    pair.button.likeButtonRenderer.hideDislikeButton = true;
    assert.deepEqual(player.template(), [comments]);
    pair.button.likeButtonRenderer.hideDislikeButton = false;
    configWrite('hideDislikeButton', true);
    assert.deepEqual(player.template(), [comments]);
    configWrite('hideLikeButton', false);
    assert.deepEqual(player.template(), [pair, comments]);
    assert.deepEqual(render(), { idomKey: 'like-button', focused: true });
    configWrite('hideDislikeButton', false);
    assert.equal(render().idomKey, 'like-dislike-container');
});

test('adding and removing optional controls keeps Settings focused and skips existing native buttons', async () => {
    class Actions {
        constructor() {
            this.props = { data: { engagementActions: [button('COMMENTS')] } };
            this.engagement = () => this.props.data.engagementActions;
            this.settings = () => [...this.native,
                { type: 'TRANSPORT_CONTROLS_BUTTON_TYPE_PLAYBACK_SETTINGS', button: {} }];
            this.native = [button('CAPTIONS')];
            this.next = button('NEXT');
            this.state = { selectedIndex: 4 };
        }

        template() {
            return [button('PLAY'), this.next, ...this.engagement(), ...this.settings()];
        }

        refresh() {
            const update = { nextState: this.state };
            const row = this.template();
            this.buttons = row.map((item, i) => item ? { __instance: { props: { idomKey: i ? item.type : 'playPause' } } } : {});
            this.focused = row[update.nextState.selectedIndex];
        }
    }
    window._yttv = { registry: { mappings: new Map([['YtlrPlayerActionsContainer', { value: Actions }]]) } };
    configWrite('enableSpeedControlsButton', false);
    configWrite('enableMPButton', false);
    await import('../ui/playerButtons.js?optional');
    const player = new Actions();
    document.querySelectorAll = () => [{ __instance: player }];
    player.refresh();
    const check = (key, value) => {
        configWrite(key, value);
        assert.deepEqual(player.focused, button('PLAYBACK_SETTINGS'));
    };
    check('enableSpeedControlsButton', true);
    check('enableMPButton', true);
    check('enableMPButton', true);
    check('enableSwapMPWithPIP', true);
    check('enableSpeedControlsButton', false);
    check('enableMPButton', false);

    player.props.data.engagementActions.push(button('SPEED'));
    player.native.push(button('PIP'));
    player.state.selectedIndex = 6;
    player.refresh();
    check('enableSpeedControlsButton', true);
    check('enableMPButton', true);
    check('enableSpeedControlsButton', false);
    check('enableMPButton', false);

    // Next still occupies an empty slot when hidden. Neither optional control can focus it on removal.
    player.next = undefined;
    player.native = [];
    player.props.data.engagementActions = [];
    for (const key of ['enableSpeedControlsButton', 'enableMPButton']) {
        configWrite(key, true);
        player.state.selectedIndex = 2;
        player.refresh();
        assert.ok(player.focused);
        check(key, false);
    }

    player.settings = () => [];
    configWrite('enableSpeedControlsButton', true);
    player.state.selectedIndex = 2;
    player.refresh();
    configWrite('enableSpeedControlsButton', false);
    assert.deepEqual(player.focused, button('PLAY'));
});

function startMiniPlayer(t) {
    const video = Object.assign(new EventTarget(), { style: { removeProperty() {} } });
    const player = { style: {}, classList: { contains: () => false } };
    const container = { style: { removeProperty(name) { if (name === 'z-index') delete this.zIndex; } } };
    const nodes = { video, 'ytlr-player': player, 'ytlr-player-container': container };
    const document = { readyState: 'complete', body: {}, querySelector: key => nodes[key] ?? null };
    let onPlayerChange;
    const tv = startTV(t, {}, document, {
        MutationObserver: class {
            constructor(callback) { this.callback = callback; }
            observe(target) { if (target === player) onPlayerChange = this.callback; }
            disconnect() { onPlayerChange = undefined; }
        }
    });
    Object.assign(tv.window, { innerWidth: 1920, innerHeight: 1080 });
    const loads = [];
    const services = new Map();
    tv.window._yttv.services = {
        mappings: services,
        get(name) {
            if (!services.has(name)) throw new TypeError('Service is not registered');
            return services.get(name);
        }
    };
    const service = {
        loadedPlaybackConfig: { watchEndpoint: { videoId: 'sample' } },
        loadVideo({ watchEndpoint }) {
            loads.push({ ...watchEndpoint });
            video.dispatchEvent(new Event('play'));
        }
    };
    const closePlayer = () => onPlayerChange?.([{ attributeName: 'class' }]);
    return { tv, video, container, services, service, loads, closePlayer };
}

test('opening another video during mini player entry keeps its time and full-size player', t => {
    const { tv, video, container, services, service, loads, closePlayer } = startMiniPlayer(t);
    services.set('PlayerService', service);
    services.set('PlaybackPreviewService', {});
    for (const change of ['command', 'config', 'both']) {
        service.loadedPlaybackConfig = { watchEndpoint: { videoId: 'first' } };
        video.currentTime = 323.8;
        tv.run('ENTER_MP');
        closePlayer();
        t.mock.timers.tick(350);
        const next = { watchEndpoint: { videoId: 'second', startTimeSeconds: 17 } };
        if (change !== 'config') tv.window._yttv.test.instance.resolveCommand(next);
        if (change !== 'command') service.loadedPlaybackConfig = next;
        video.dispatchEvent(new Event('play'));
        t.mock.timers.tick(1000);
        assert.deepEqual(loads, []);
        assert.equal(next.watchEndpoint.startTimeSeconds, 17);
        assert.equal(tv.window.isPipPlaying, false);
        assert.equal(video.style.width, undefined);
        assert.equal(container.style.zIndex, undefined);
    }
});

test('the YouTube mini player resumes the same video when playback services appear after page load', t => {
    const { tv, video, services, service, loads, closePlayer } = startMiniPlayer(t);
    tv.run('ENTER_MP');
    services.set('PlayerService', service);
    services.set('PlaybackPreviewService', undefined);
    tv.run('ENTER_MP');
    assert.deepEqual(tv.signals, [], 'stay in the player while services are unavailable');

    function enterMiniPlayer(previews, seconds) {
        services.set('PlaybackPreviewService', previews);
        video.currentTime = seconds;
        tv.run('ENTER_MP');
        assert.deepEqual(tv.signals.splice(0), ['HISTORY_BACK']);
        closePlayer();
        t.mock.timers.tick(1000);
        assert.deepEqual(loads.splice(0), [{ videoId: 'sample', startTimeSeconds: seconds }]);
        assert.equal(tv.window.isPipPlaying, true);
    }

    const previews = { start: () => 'start', stop: () => 'stop' };
    enterMiniPlayer(previews, 42);
    assert.equal(previews.start(), undefined);
    assert.equal(previews.stop(), undefined);
    tv.window._yttv.test.instance.resolveCommand({ watchEndpoint: { videoId: 'sample' } });
    assert.equal(tv.window.isPipPlaying, false);
    assert.equal(previews.start(), 'start');
    assert.equal(previews.stop(), 'stop');

    // Some YouTube TV builds only expose start.
    const startOnly = { start: () => 'start' };
    enterMiniPlayer(startOnly, 59);
    assert.equal(startOnly.start(), undefined);
    assert.equal(startOnly.stop, undefined);
});

test('an open Short keeps its action row selected when hiding and restoring Subscribe', async () => {
    const { configureShortsButtons } = await import('../ui/shortsButtons.js');
    const subscribe = { subscribeButtonRenderer: { subscribed: false } };
    const data = { subscribeButtonRenderer: subscribe };
    const current = { subscribed: false };
    const focus = { selectedIndex: 2, onSelect: index => { focus.selectedIndex = index; } };
    const overlay = {
        __instance: { props: { data }, select: focus.onSelect },
        querySelector: selector => selector === 'ytlr-subscribe-button-renderer'
            ? { __instance: { props: { data: current } } }
            : { __instance: { props: focus } }
    };
    document.querySelectorAll = selector => selector.includes('ytlr-reel-player-overlay-renderer') ? [overlay] : [];
    configureShortsButtons(data);
    configWrite('hideSubscribeButton', true);
    assert.equal(data.subscribeButtonRenderer, undefined);
    assert.equal(focus.selectedIndex, 1);
    configWrite('hideSubscribeButton', false);
    assert.equal(data.subscribeButtonRenderer, subscribe);
    assert.equal(focus.selectedIndex, 2);
    current.subscribed = true;
    configWrite('hideSubscribeButton', true);
    assert.equal(data.subscribeButtonRenderer, subscribe);
    assert.equal(focus.selectedIndex, 2);
    configWrite('hideSubscribeButton', false);
});

test('an open Short hides only Save in More and restores the original menu', async () => {
    const { configureShortsButtons } = await import('../ui/shortsButtons.js');
    const save = { openClientOverlayAction: { type: 'CLIENT_OVERLAY_TYPE_ADD_TO_PLAYLIST' } };
    const captions = { openClientOverlayAction: { type: 'CLIENT_OVERLAY_TYPE_CAPTIONS_LANGUAGE' } };
    const items = [save, captions].map(authenticatedCommand => ({
        compactLinkRenderer: { serviceEndpoint: { authDeterminedCommand: { authenticatedCommand } } }
    }));
    const list = { items };
    const actionPanel = { overlayPanelRenderer: { content: { overlayPanelItemListRenderer: list } } };
    const popup = { overlaySectionRenderer: { overlay: { overlayTwoPanelRenderer: { actionPanel } } } };
    const moreButton = { reelMoreButtonRenderer: { onClickCommand: { openPopupAction: { popup } } } };
    const data = { moreButton };
    const overlay = { __instance: { props: { data } }, querySelector: () => null };
    document.querySelectorAll = selector => selector.includes('ytlr-reel-player-overlay-renderer') ? [overlay] : [];
    configureShortsButtons(data);
    assert.deepEqual(list.items, items);
    configWrite('hideSaveButton', true);
    assert.deepEqual(list.items, [items[1]]);
    configWrite('hideSaveButton', false);
    assert.deepEqual(list.items, items);
});

test('an open Short keeps focus on a visible button when toggling Like, Ask and Remix', async () => {
    const { configureShortsButtons } = await import('../ui/shortsButtons.js');
    function panelButton(tag) {
        const innertubeCommand = { showEngagementPanelEndpoint: { identifier: { tag } } };
        return { reelActionBarButtonViewModel: { buttonViewModel: { buttonViewModel: { onTap: { innertubeCommand } } } } };
    }
    const like = { reelActionBarButtonViewModel: { buttonViewModel: { likeButtonViewModel: {} } } };
    const comments = { reelActionBarButtonViewModel: { buttonViewModel: { buttonViewModel: {} } } };
    const ask = panelButton('PAyouchat');
    const remix = panelButton('engagement-panel-shorts-remix-handoff');
    const bar = { buttonViewModels: [like, comments, ask, remix] };
    const focus = { selectedIndex: 3, onSelect: index => { focus.selectedIndex = index; } };
    const row = {
        __instance: { select: focus.onSelect },
        querySelector: () => ({ __instance: { props: focus } })
    };
    const overlay = {
        __instance: { props: { data: { buttonBar: { reelActionBarViewModel: bar } } } },
        querySelector: () => row
    };
    document.querySelectorAll = selector => selector.includes('ytlr-reel-player-overlay-renderer') ? [overlay] : [];
    configureShortsButtons(overlay.__instance.props.data);
    assert.deepEqual(bar.buttonViewModels, [like, comments, ask, remix]);
    configWrite('hideAIAskButton', true);
    assert.equal(bar.buttonViewModels[focus.selectedIndex], remix);
    configWrite('hideRemixButton', true);
    assert.deepEqual(bar.buttonViewModels, [like, comments]);
    assert.equal(bar.buttonViewModels[focus.selectedIndex], comments);
    configWrite('hideLikeButton', true);
    assert.deepEqual(bar.buttonViewModels, [comments]);
    assert.equal(bar.buttonViewModels[focus.selectedIndex], comments);
    configWrite('hideLikeButton', false);
    assert.deepEqual(bar.buttonViewModels, [like, comments]);
    assert.equal(bar.buttonViewModels[focus.selectedIndex], comments);
    configWrite('hideAIAskButton', false);
    assert.deepEqual(bar.buttonViewModels, [like, comments, ask]);
    configWrite('hideRemixButton', false);
    assert.deepEqual(bar.buttonViewModels, [like, comments, ask, remix]);
    assert.equal(bar.buttonViewModels[focus.selectedIndex], comments);
});
