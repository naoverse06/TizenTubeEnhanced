// SPDX-License-Identifier: GPL-3.0-only

import { sendCommand } from '../../youtube/sendCommand.js';

export function showToast(title, subtitle) {
    const overlayToastRenderer = { title: { simpleText: title } };
    if (subtitle) overlayToastRenderer.subtitle = { simpleText: subtitle };
    sendCommand({ openPopupAction: { popupType: 'TOAST', popup: { overlayToastRenderer } } });
}
