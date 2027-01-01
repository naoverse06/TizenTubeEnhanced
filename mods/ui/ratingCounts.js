// SPDX-License-Identifier: GPL-3.0-only

import { t } from 'i18next';
import { configChangeEmitter, configRead } from '../config.js';
import { getRatings } from '../features/returnYouTubeDislike.js';
import { onPlayer } from '../utils/Player.js';
import { playerButtonPatchingEnabled } from './playerButtons.js';

const setting = 'enableReturnYouTubeDislike';
const hidden = key => playerButtonPatchingEnabled && configRead(key);

function watchId(player) {
    if (!configRead(setting) || (hidden('hideLikeButton') && hidden('hideDislikeButton'))) return null;
    // Previews share the player. During navigation the route and player can change in either order.
    if (!location.hash.startsWith('#/watch?')) return null;
    const id = location.hash.match(/[?&]v=([\w-]{11})(?:&|$)/)?.[1];
    if (!id || player.getVideoData?.()?.video_id !== id) return null;
    const state = player.getPlayerStateObject?.();
    return state?.isPlaying || state?.isPaused ? id : null;
}

// YouTube normally shows the like count again when the button receives focus.
// Change only the visual number, leaving the native accessible label intact.
function labelLikeAction(button) {
    const host = button.parentElement;
    if (host?.tagName !== 'YT-ICON-BUTTON') return;
    const label = t('player.like');
    let text, original;
    function sync() {
        const node = host.querySelector('div[aria-hidden="true"] > yt-formatted-string')?.firstChild;
        if (node?.nodeType !== 3 || node.nextSibling || !/\d/.test(node.data)) return;
        text = node;
        original = text.data;
        text.data = label;
    }
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(host, { childList: true, characterData: true, subtree: true });
    return () => {
        observer.disconnect();
        if (text?.data === label) text.data = original;
    };
}

onPlayer(player => {
    let activeId = null;
    let counts = null;
    let restoreTooltip;
    const buttons = [];

    function clear() {
        restoreTooltip?.();
        restoreTooltip = null;
        for (const { button } of buttons) {
            button?.removeAttribute('data-tce-count');
            button?.removeAttribute('data-tce-full-count');
        }
        buttons.length = 0;
    }

    function findButton(selector) {
        return document.querySelector('ytlr-player-actions-container')?.querySelector(selector);
    }

    function render() {
        clear();
        if (!counts) return;
        const full = configRead('fullDislikeCount');
        const format = full ? undefined : { notation: 'compact', maximumFractionDigits: 1 };
        function show(name, value) {
            if (value === null) return;
            const selector = `yt-button-container[idomkey="${name}-button"], ` +
                `[idomkey="TRANSPORT_CONTROLS_BUTTON_TYPE_${name.toUpperCase()}"] yt-button-container`;
            const button = findButton(selector);
            buttons.push({ button, selector });
            if (!button) return;
            button.setAttribute('data-tce-count', value.toLocaleString(window.yt?.config_?.HL, format));
            if (full) button.setAttribute('data-tce-full-count', '');
            if (name === 'like') restoreTooltip = labelLikeAction(button);
        }
        if (!hidden('hideLikeButton')) show('like', counts.likes);
        if (!hidden('hideDislikeButton')) show('dislike', counts.dislikes);
    }

    // YouTube can mount the two buttons separately or replace them without a playback event.
    const observer = new MutationObserver(() => {
        const changed = buttons.some(({ button, selector }) => {
            if (!button) return findButton(selector);
            return !button.isConnected || !button.hasAttribute('data-tce-count');
        });
        if (changed) render();
    });

    async function update() {
        const id = watchId(player);
        if (activeId === id) return;
        activeId = id;
        observer.disconnect();
        counts = null;
        clear();
        if (!id) return;
        const current = () => activeId === id && watchId(player) === id;
        const result = await getRatings(id, current);
        if (!result || !current()) return;
        counts = result;
        render();
        observer.observe(document.body, { childList: true, subtree: true });
    }

    player.addEventListener('onStateChange', update);
    player.addEventListener('onPlaybackStartExternal', update);
    window.addEventListener('hashchange', update);
    configChangeEmitter.addEventListener('configChange', ({ detail: { key } }) => {
        if (key === setting) update();
        if (key === 'fullDislikeCount' || key === 'hideLikeButton' || key === 'hideDislikeButton') {
            update();
            render();
        }
    });
    update();
});
