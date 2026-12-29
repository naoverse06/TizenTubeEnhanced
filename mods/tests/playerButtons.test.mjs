// SPDX-License-Identifier: GPL-3.0-only

import assert from 'node:assert/strict';
import test from 'node:test';

globalThis.window = { localStorage: { 'ytaf-configuration': '{}' } };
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
        this.previous = rtl => rtl ? data.skipNextButton : data.skipPreviousButton;
        this.next = rtl => rtl ? data.skipPreviousButton : data.skipNextButton;
    }

    template() {
        return [...this.promoted(), ...this.engagement(), ...this.settings()].map(item => item.type);
    }

    refresh() {
        const update = { nextState: this.state };
        this.view = this.template(this.props, update.nextState);
    }
}

test('a reused player keeps Previous and Next distinct while Super Thanks and Ask change', async () => {
    const data = {
        promotedActions: [button('FEATURED_ACTION')],
        engagementActions: ['LIKE_BUTTON', 'SUPER_THANKS', 'YOUCHAT_BUTTON', 'COMMENTS'].map(button),
        settingActions: [button('PLAYBACK_SETTINGS')]
    };
    const player = new PlayerActions(data);
    window._yttv = { PlayerActions };
    await import('../ui/playerButtons.js');
    document.querySelectorAll = selector => selector.includes('ytlr-player-actions-container') ? [{ __instance: player }] : [];
    player.refresh();

    function check(...visible) {
        const expected = ['FEATURED_ACTION', 'LIKE_BUTTON', ...visible, 'COMMENTS', 'SPEED', 'PIP', 'PLAYBACK_SETTINGS'];
        assert.deepEqual(player.view, expected.map(name => button(name).type));
    }

    check('SUPER_THANKS', 'YOUCHAT_BUTTON');
    configWrite('hideSuperThanksButton', true);
    check('YOUCHAT_BUTTON');
    configWrite('hideAIAskButton', true);
    check();
    configWrite('hideSuperThanksButton', false);
    check('SUPER_THANKS');
    configWrite('hideAIAskButton', false);
    check('SUPER_THANKS', 'YOUCHAT_BUTTON');
    assert.equal(data.engagementActions.length, 4);
    assert.equal(player.previous().command.signalAction.signal, 'PLAYER_PLAY_PREVIOUS');
    assert.equal(player.next().command.signalAction.signal, 'PLAYER_PLAY_NEXT');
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

test('hiding and restoring Save keeps the selected control after it on an open video', async () => {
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

test('an open Short keeps Comments focused when toggling Like and Ask', async () => {
    const { configureShortsButtons } = await import('../ui/shortsButtons.js');
    const like = { reelActionBarButtonViewModel: { buttonViewModel: { likeButtonViewModel: {} } } };
    const comments = { reelActionBarButtonViewModel: { buttonViewModel: { buttonViewModel: {} } } };
    const innertubeCommand = { showEngagementPanelEndpoint: { identifier: { tag: 'PAyouchat' } } };
    const ask = { reelActionBarButtonViewModel: { buttonViewModel: { buttonViewModel: { onTap: { innertubeCommand } } } } };
    const bar = { buttonViewModels: [like, comments, ask] };
    const focus = { selectedIndex: 1, onSelect: index => { focus.selectedIndex = index; } };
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
    assert.deepEqual(bar.buttonViewModels, [like, comments, ask]);
    configWrite('hideAIAskButton', true);
    assert.deepEqual(bar.buttonViewModels, [like, comments]);
    configWrite('hideLikeButton', true);
    assert.deepEqual(bar.buttonViewModels, [comments]);
    assert.equal(bar.buttonViewModels[focus.selectedIndex], comments);
    configWrite('hideLikeButton', false);
    assert.deepEqual(bar.buttonViewModels, [like, comments]);
    assert.equal(bar.buttonViewModels[focus.selectedIndex], comments);
    configWrite('hideAIAskButton', false);
    assert.deepEqual(bar.buttonViewModels, [like, comments, ask]);
    assert.equal(bar.buttonViewModels[focus.selectedIndex], comments);
});
