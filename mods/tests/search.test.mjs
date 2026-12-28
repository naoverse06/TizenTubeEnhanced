// SPDX-License-Identifier: GPL-3.0-only

import assert from 'node:assert/strict';
import test from 'node:test';

test('search hides only the on-screen microphone and keeps text input reachable', async () => {
    const voiceFeatures = Object.freeze({ hasSoftMicSupport: true, hasHardMicSupport: true });
    class Component {
        refresh() {
            const update = { nextState: this.state };
            this.view = this.template({ focused: false }, update.nextState);
        }
    }
    class SearchBar extends Component {
        state = { voiceFeatures };
        template(props, state) {
            const mic = state.voiceFeatures.hasSoftMicSupport;
            const input = { props: { searchQuery: {}, focused: false, onLeftFocus: mic && 'mic' } };
            return { children: [{ children: [mic && 'mic', input] }] };
        }
    }
    class SearchPage {
        state = { voiceFeatures, focus: 'VOICE' };
        template(props, state) {
            return { mic: state.voiceFeatures.hasSoftMicSupport, focus: state.focus };
        }
    }

    const mappings = new Map([['YtlrSearchBar', { value: SearchBar }]]);
    globalThis.window = { localStorage: { 'ytaf-configuration': '{}' }, _yttv: { registry: { mappings } } };
    const { configWrite } = await import('../config.js');
    const bar = new SearchBar();
    globalThis.document = { readyState: 'complete', querySelectorAll: () => [{ __instance: bar }] };
    await import('../ui/search.js');
    // YouTube can register the full search page after loading the home screen.
    mappings.set('YtlrClassicSearchPage', { value: SearchPage });
    const page = new SearchPage();
    const renderBar = () => bar.template({ focused: true }, bar.state).children[0].children;
    const renderPage = () => page.template({}, page.state);

    assert.equal(renderBar()[0], 'mic');
    assert.deepEqual(renderPage(), { mic: true, focus: 'VOICE' });
    bar.refresh();
    configWrite('hideVoiceSearchButton', true);
    assert.ok(!bar.view.children[0].children[0], 'the unfocused bar updates without a key press');
    const [mic, input] = renderBar();
    assert.ok(!mic);
    assert.equal(input.props.focused, true);
    assert.ok(!input.props.onLeftFocus);
    assert.deepEqual(renderPage(), { mic: false, focus: 'KEYBOARD' });
    assert.equal(page.state.voiceFeatures.hasHardMicSupport, true);
    page.state.focus = 'RESULTS';
    assert.deepEqual(renderPage(), { mic: false, focus: 'RESULTS' });
    configWrite('hideVoiceSearchButton', false);
    assert.equal(bar.view.children[0].children[0], 'mic');
    assert.equal(renderBar()[0], 'mic');
    assert.deepEqual(renderPage(), { mic: true, focus: 'RESULTS' });
});
