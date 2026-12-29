// SPDX-License-Identifier: GPL-3.0-only

import { t } from 'i18next';
import { sendCommand } from '../../youtube/sendCommand.js';

export function showModal(header, content, id, update) {
    const { title, subtitle } = typeof header === 'string' ? { title: header } : header;
    const overlayPanelHeaderRenderer = { title: { simpleText: title } };
    if (subtitle) overlayPanelHeaderRenderer.subtitle = { simpleText: subtitle };

    const actionPanel = { overlayPanelRenderer: { header: { overlayPanelHeaderRenderer }, content } };
    const backButton = {
        buttonRenderer: {
            accessibilityData: { accessibilityData: { label: t('common.back') } },
            command: { signalAction: { signal: 'POPUP_BACK' } }
        }
    };
    const overlaySectionRenderer = {
        overlay: { overlayTwoPanelRenderer: { actionPanel, backButton } },
        dismissalCommand: { signalAction: { signal: 'POPUP_BACK' } }
    };
    const openPopupAction = { popupType: 'MODAL', popup: { overlaySectionRenderer }, uniqueId: id };
    if (update) {
        openPopupAction.shouldMatchUniqueId = true;
        openPopupAction.updateAction = true;
    }
    sendCommand({ openPopupAction });
}

export function overlayPanelItemListRenderer(items, selectedIndex) {
    return { overlayPanelItemListRenderer: { items, selectedIndex } };
}

export function overlayMessageRenderer(simpleText) {
    return { overlayMessageRenderer: { title: { simpleText } } };
}
