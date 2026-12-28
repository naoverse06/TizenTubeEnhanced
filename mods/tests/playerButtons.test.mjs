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
