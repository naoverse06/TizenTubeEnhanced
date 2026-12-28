import { configChangeEmitter, configRead } from '../config.js';
import { refreshComponents } from './ytUI.js';

// A Short can stay open behind Settings. Keep its unfiltered actions until YouTube releases it.
const originalButtons = new WeakMap();

export function configureShortsButtons(bar) {
    if (!Array.isArray(bar?.buttonViewModels) || !configRead('enablePatchingVideoPlayer')) return;
    if (!originalButtons.has(bar)) originalButtons.set(bar, bar.buttonViewModels);

    const showAsk = configRead('enableAIAskButton');
    bar.buttonViewModels = originalButtons.get(bar).filter(item => {
        const button = item?.reelActionBarButtonViewModel?.buttonViewModel;
        if (button?.likeButtonViewModel) return !configRead('hideLikeButton');
        if (button?.dislikeButtonViewModel) return !configRead('hideDislikeButton');
        const panel = button?.buttonViewModel?.onTap?.innertubeCommand?.showEngagementPanelEndpoint;
        return showAsk || panel?.identifier?.tag !== 'PAyouchat';
    });
}

function updateShortsFocus(overlay, previous, buttons) {
    const row = overlay.querySelector('ytlr-reel-action-bar-view-model');
    const focus = row?.querySelector('yt-focus-container')?.__instance?.props;
    if (!row?.__instance || !Number.isInteger(focus?.selectedIndex) || !buttons.length) return;
    const current = focus.selectedIndex;
    const target = buttons.indexOf(previous[current]);
    const next = target < 0 ? Math.min(current, buttons.length - 1) : target;
    if (next === current) return;

    // YouTube renames the selection callback, but passes it from the row to its focus container.
    const select = Object.values(focus).find(value => typeof value === 'function' && Object.values(row.__instance).includes(value));
    if (select) select(next);
}

configChangeEmitter.addEventListener('configChange', ({ detail }) => {
    if (detail.key !== 'hideLikeButton' && detail.key !== 'hideDislikeButton') return;
    for (const overlay of document.querySelectorAll('ytlr-reel-player-overlay-renderer')) {
        const bar = overlay.__instance?.props?.data?.buttonBar?.reelActionBarViewModel;
        const previous = bar?.buttonViewModels;
        configureShortsButtons(bar);
        if (previous && previous.length !== bar.buttonViewModels.length) {
            updateShortsFocus(overlay, previous, bar.buttonViewModels);
        }
    }
    refreshComponents('ytlr-reel-player-overlay-renderer, ytlr-reel-action-bar-view-model');
});
