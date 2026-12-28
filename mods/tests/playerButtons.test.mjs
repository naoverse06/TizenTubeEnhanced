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
}

test('a reused player follows the Super Thanks and Ask settings independently', async () => {
    const data = {
        promotedActions: [button('FEATURED_ACTION')],
        engagementActions: ['LIKE_BUTTON', 'SUPER_THANKS', 'YOUCHAT_BUTTON', 'COMMENTS'].map(button),
        settingActions: [button('PLAYBACK_SETTINGS')]
    };
    const player = new PlayerActions(data);
    window._yttv = { PlayerActions };
    await import('../ui/playerButtons.js');

    function check(...visible) {
        const expected = ['FEATURED_ACTION', 'LIKE_BUTTON', ...visible, 'COMMENTS', 'SPEED', 'PIP', 'PLAYBACK_SETTINGS'];
        assert.deepEqual(player.template(), expected.map(name => button(name).type));
    }

    check();
    configWrite('enableSuperThanksButton', true);
    check('SUPER_THANKS');
    configWrite('enableAIAskButton', true);
    check('SUPER_THANKS', 'YOUCHAT_BUTTON');
    configWrite('enableSuperThanksButton', false);
    check('YOUCHAT_BUTTON');
    configWrite('enableAIAskButton', false);
    check();
    assert.equal(data.engagementActions.length, 4);
});

test('a player without the optional navigation and settings groups still filters its actions', async () => {
    class CompactPlayer {
        constructor() {
            this.props = { data: { engagementActions: [button('COMMENTS'), button('YOUCHAT_BUTTON')] } };
            this.engagement = () => this.props.data.engagementActions;
        }

        template() {
            return this.engagement().filter(item => item.type !== 'TRANSPORT_CONTROLS_BUTTON_TYPE_FEATURED_ACTION');
        }
    }

    window._yttv = { CompactPlayer };
    configWrite('enableSpeedControlsButton', false);
    await import('../ui/playerButtons.js?compact');
    assert.deepEqual(new CompactPlayer().template(), [button('COMMENTS')]);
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

test('an open Short keeps Comments focused when hiding and restoring Like', async () => {
    const { configureShortsButtons } = await import('../ui/shortsButtons.js');
    const like = { reelActionBarButtonViewModel: { buttonViewModel: { likeButtonViewModel: {} } } };
    const comments = { reelActionBarButtonViewModel: { buttonViewModel: { buttonViewModel: {} } } };
    const bar = { buttonViewModels: [like, comments] };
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
    configureShortsButtons(bar);
    configWrite('hideLikeButton', true);
    assert.deepEqual(bar.buttonViewModels, [comments]);
    assert.equal(bar.buttonViewModels[focus.selectedIndex], comments);
    configWrite('hideLikeButton', false);
    assert.deepEqual(bar.buttonViewModels, [like, comments]);
    assert.equal(bar.buttonViewModels[focus.selectedIndex], comments);
});
