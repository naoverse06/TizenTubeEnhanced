import { configChangeEmitter, configRead } from '../config.js';
import { refreshComponents } from './refreshComponents.js';

// A Short can stay open behind Settings. Keep its unfiltered actions until YouTube releases it.
const originalButtons = new WeakMap();
const hiddenSubscribeButtons = new WeakMap();

function isSaveCommand(command) {
    const action = command?.authDeterminedCommand?.authenticatedCommand ?? command;
    return action?.openClientOverlayAction?.type === 'CLIENT_OVERLAY_TYPE_ADD_TO_PLAYLIST';
}

export function configureShortsButtons(overlay, currentSubscription) {
    if (!overlay || !configRead('enablePatchingVideoPlayer')) return;
    const subscribe = overlay.subscribeButtonRenderer;
    if (configRead('hideSubscribeButton')) {
        if (subscribe && (currentSubscription ?? subscribe.subscribeButtonRenderer?.subscribed) === false) {
            hiddenSubscribeButtons.set(overlay, subscribe);
            delete overlay.subscribeButtonRenderer;
        }
    } else if (hiddenSubscribeButtons.has(overlay)) {
        overlay.subscribeButtonRenderer = hiddenSubscribeButtons.get(overlay);
        hiddenSubscribeButtons.delete(overlay);
    }

    const hideSave = configRead('hideSaveButton');
    const popup = overlay.moreButton?.reelMoreButtonRenderer?.onClickCommand?.openPopupAction?.popup;
    const panel = popup?.overlaySectionRenderer?.overlay?.overlayTwoPanelRenderer?.actionPanel?.overlayPanelRenderer;
    const menu = panel?.content?.overlayPanelItemListRenderer;
    if (Array.isArray(menu?.items)) {
        if (!originalButtons.has(menu)) originalButtons.set(menu, menu.items);
        const items = originalButtons.get(menu);
        menu.items = hideSave ? items.filter(item => !isSaveCommand(item?.compactLinkRenderer?.serviceEndpoint)) : items;
    }

    const bar = overlay.buttonBar?.reelActionBarViewModel;
    if (!Array.isArray(bar?.buttonViewModels)) return;
    if (!originalButtons.has(bar)) originalButtons.set(bar, bar.buttonViewModels);

    bar.buttonViewModels = originalButtons.get(bar).filter(item => {
        const button = item?.reelActionBarButtonViewModel?.buttonViewModel;
        if (button?.likeButtonViewModel) return !configRead('hideLikeButton');
        if (button?.dislikeButtonViewModel) return !configRead('hideDislikeButton');
        const command = button?.buttonViewModel?.onTap?.innertubeCommand;
        if (hideSave && isSaveCommand(command)) return false;
        const tag = command?.showEngagementPanelEndpoint?.identifier?.tag;
        if (tag === 'PAyouchat') return !configRead('hideAIAskButton');
        if (tag === 'engagement-panel-shorts-remix-handoff') return !configRead('hideRemixButton');
        return true;
    });
}

function updateShortsFocus(overlay, previous, buttons) {
    const row = overlay.querySelector('ytlr-reel-action-bar-view-model');
    const focus = row?.querySelector('yt-focus-container')?.__instance?.props;
    if (!row?.__instance || !Number.isInteger(focus?.selectedIndex) || !buttons.length) return;
    const current = focus.selectedIndex;
    const target = buttons.indexOf(previous[current]);
    const next = target < 0 ? Math.min(current, buttons.length - 1) : target;
    selectIndex(row, focus, next);
}

function selectIndex(row, focus, next) {
    if (next === focus.selectedIndex) return;
    // YouTube renames the selection callback, but passes it from the row to its focus container.
    const select = Object.values(focus).find(value => typeof value === 'function' && Object.values(row.__instance).includes(value));
    if (select) select(next);
}

configChangeEmitter.addEventListener('configChange', ({ detail }) => {
    if (!['hideSubscribeButton', 'hideLikeButton', 'hideDislikeButton',
        'hideSaveButton', 'hideAIAskButton', 'hideRemixButton'].includes(detail.key)) return;
    for (const overlay of document.querySelectorAll('ytlr-reel-player-overlay-renderer')) {
        const data = overlay.__instance?.props?.data;
        const subscribe = data?.subscribeButtonRenderer;
        const bar = data?.buttonBar?.reelActionBarViewModel;
        const previous = bar?.buttonViewModels;
        const current = overlay.querySelector('ytlr-subscribe-button-renderer')?.__instance?.props?.data;
        configureShortsButtons(data, current?.subscribed);
        if (subscribe !== data?.subscribeButtonRenderer) {
            // Subscribe sits between the channel header and the horizontal action bar.
            const focus = overlay.querySelector('yt-focus-container')?.__instance?.props;
            if (focus?.selectedIndex > 0) {
                selectIndex(overlay, focus, focus.selectedIndex + (subscribe ? -1 : 1));
            }
        }
        if (previous && previous.length !== bar.buttonViewModels.length) {
            updateShortsFocus(overlay, previous, bar.buttonViewModels);
        }
    }
    refreshComponents('ytlr-reel-player-overlay-renderer, ytlr-reel-action-bar-view-model');
});
