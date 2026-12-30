// SPDX-License-Identifier: GPL-3.0-only

import { t } from 'i18next';
import { refreshComponent } from '../refreshComponents.js';
import { sendCommand } from '../../youtube/sendCommand.js';

export function showModal(header, content, id, update, back = { signalAction: { signal: 'POPUP_BACK' } }) {
    const { title, subtitle } = typeof header === 'string' ? { title: header } : header;
    const overlayPanelHeaderRenderer = { title: { simpleText: title } };
    if (subtitle) overlayPanelHeaderRenderer.subtitle = { simpleText: subtitle };

    const actionPanel = { overlayPanelRenderer: { header: { overlayPanelHeaderRenderer }, content } };
    const backButton = {
        buttonRenderer: {
            accessibilityData: { accessibilityData: { label: t('common.back') } },
            command: back
        }
    };
    const overlaySectionRenderer = {
        overlay: { overlayTwoPanelRenderer: { actionPanel, backButton } },
        dismissalCommand: back
    };
    const openPopupAction = { popupType: 'MODAL', popup: { overlaySectionRenderer }, uniqueId: id };
    if (update) {
        openPopupAction.shouldMatchUniqueId = true;
        openPopupAction.updateAction = true;
    }
    sendCommand({ openPopupAction });
    if (content.overlayPanelItemListRenderer && window.requestAnimationFrame) {
        syncModal(content, update);
    }
}

const observed = new WeakSet();

// YouTube mounts only the visible rows. Keep measuring new rows in this panel as it scrolls.
function syncModal(content, update, frames = 12) {
    window.requestAnimationFrame(() => {
        const panels = document.querySelectorAll('ytlr-overlay-panel-renderer');
        const panel = Array.from(panels).find(el => el.__instance?.props?.data?.content === content);
        if (!panel) {
            if (frames > 1) syncModal(content, update, frames - 1);
            return;
        }
        // An in-place update keeps the old row index even if the selected item moved.
        const list = panel.querySelector('ytlr-overlay-panel-item-list-renderer')?.__instance;
        const index = content.overlayPanelItemListRenderer.selectedIndex;
        if (update && Number.isInteger(index) && Number.isInteger(list?.state?.selectedIndex)
            && index !== list.state.selectedIndex) {
            list.state.selectedIndex = index;
            refreshComponent(list);
        }
        if (!observed.has(panel)) {
            observed.add(panel);
            new MutationObserver(() => sizeLabels(panel)).observe(panel, {
                childList: true, characterData: true, subtree: true
            });
        }
        sizeLabels(panel);
    });
}

function sizeLabels(panel) {
    const labels = panel.querySelectorAll(
        'ytlr-compact-link-renderer yt-formatted-string, ytlr-overlay-panel-header-renderer > yt-formatted-string:first-child'
    );
    for (const label of labels) label.removeAttribute('data-tce-fit');
    const sizes = [];
    for (const label of labels) {
        if (!label.clientWidth) continue;
        const ratio = label.scrollWidth / label.clientWidth;
        if (ratio > 1.01) sizes.push([label, ratio > 1.23 ? 'wrap' : 'small']);
        else if (!label.nextElementSibling && label.clientHeight > parseFloat(getComputedStyle(label).lineHeight) * 1.5) {
            sizes.push([label, 'balance']);
        }
    }
    for (const [label, size] of sizes) label.dataset.tceFit = size;
}

export function overlayPanelItemListRenderer(items, selectedIndex) {
    return { overlayPanelItemListRenderer: { items, selectedIndex } };
}

export function overlayMessageRenderer(simpleText) {
    return { overlayMessageRenderer: { title: { simpleText } } };
}
