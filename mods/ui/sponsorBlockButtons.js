import { t } from 'i18next';
import { configRead } from '../config.js';
import { createButtonRenderer } from './components/buttons.js';

export function addSponsorBlockButtons(overlay, promotedActions) {
    const segments = window.sponsorblock?.segments;
    if (!segments || !configRead('enableSponsorBlock')) return;

    if (overlay) {
        const manual = configRead('sponsorBlockManualSkips');
        for (const { category, segment } of segments) {
            if (category === 'poi_highlight' || !manual.includes(category)) continue;
            const [start, end] = segment;
            overlay.timelyActionRenderers ??= [];
            overlay.timelyActionRenderers.push(skipButton(category, start, end));
        }
    }

    if (promotedActions && configRead('enableSponsorBlockHighlight')) {
        const highlight = segments.find(segment => segment.category === 'poi_highlight');
        if (highlight) promotedActions.push(highlightButton(highlight.segment[0]));
    }
}

function skipButton(category, start, end) {
    const label = t('sponsorblock.toasts.skip', { segment: t(`sponsorblock.segments.${category}`) });
    const buttonRenderer = createButtonRenderer(false, label, 'SKIP_NEXT', {
        clickTrackingParams: null,
        showEngagementPanelEndpoint: { customAction: { action: 'SKIP', parameters: { time: end } } }
    });
    return {
        timelyActionRenderer: {
            actionButtons: [{ buttonRenderer }],
            triggerTimeMs: start * 1000,
            timeoutMs: end * 1000 - start * 1000,
            type: ''
        }
    };
}

function highlightButton(start) {
    return {
        type: 'TRANSPORT_CONTROLS_BUTTON_TYPE_SPONSORBLOCK_HIGHLIGHT',
        button: {
            buttonRenderer: createButtonRenderer(false, t('sponsorblock.toasts.skipToHighlight'), 'SKIP_NEXT', {
                clickTrackingParams: null,
                customAction: { action: 'SKIP', parameters: { time: start } }
            })
        }
    };
}
