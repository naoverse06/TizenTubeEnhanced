// SPDX-License-Identifier: GPL-3.0-only

import { requestYouTube } from './innerTube.js';

// Recursively find a feedbackToken inside a (possibly nested) innertube command.
// The "Not interested" / "Don't recommend channel" panel items carry their token either
// directly (onTap.innertubeCommand.feedbackEndpoint) or wrapped in an openPopupAction
// (onTap.innertubeCommand.openPopupAction...commandExecutorCommand.commands[].feedbackEndpoint).
export function findFeedbackToken(obj) {
    if (!obj || typeof obj !== 'object') return null;
    if (typeof obj.feedbackToken === 'string') return obj.feedbackToken;
    for (const value of Object.values(obj)) {
        const token = findFeedbackToken(value);
        if (token) return token;
    }
    return null;
}

// The engagement panel orders "Not interested" before "Don't recommend channel".
export async function getFeedbackPanelTokens(panelId, params) {
    const response = await requestYouTube({
        path: '/youtubei/v1/get_panel',
        payload: { panelId, params }
    });
    const items = response?.content?.engagementPanelSectionListRenderer?.content?.listViewModel?.listItems;
    if (!Array.isArray(items)) return [];
    return items.map(item => findFeedbackToken(item?.listItemViewModel)).filter(Boolean);
}

export function sendFeedbackToken(feedbackToken) {
    return requestYouTube({
        path: '/youtubei/v1/feedback',
        payload: { feedbackTokens: [feedbackToken] }
    });
}
