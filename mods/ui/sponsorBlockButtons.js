import { t } from 'i18next';
import { configRead } from '../config.js';
import { ButtonRenderer, timelyAction } from './ytUI.js';

export function addSponsorBlockButtons(overlay, promotedActions) {
    const segments = window.sponsorblock?.segments;
    if (!segments) return;

    if (overlay) {
        const manual = configRead('sponsorBlockManualSkips');
        for (const { category, segment } of segments) {
            if (!manual.includes(category)) continue;
            const [start, end] = segment;
            overlay.timelyActionRenderers.push(skipButton(category, start, end));
        }
    }

    if (promotedActions && configRead('enableSponsorBlockHighlight')) {
        const highlight = segments.find(segment => segment.category === 'poi_highlight');
        if (highlight) promotedActions.push(highlightButton(highlight.segment[0]));
    }
}

function skipButton(category, start, end) {
    return timelyAction(
        t('sponsorblock.toasts.skip', { segment: t(`sponsorblock.segments.${category}`) }),
        'SKIP_NEXT',
        {
            clickTrackingParams: null,
            showEngagementPanelEndpoint: {
                customAction: { action: 'SKIP', parameters: { time: end } }
            }
        },
        start * 1000,
        end * 1000 - start * 1000
    );
}

function highlightButton(start) {
    return {
        type: 'TRANSPORT_CONTROLS_BUTTON_TYPE_SPONSORBLOCK_HIGHLIGHT',
        button: {
            buttonRenderer: ButtonRenderer(false, t('sponsorblock.toasts.skipToHighlight'), 'SKIP_NEXT', {
                clickTrackingParams: null,
                customAction: { action: 'SKIP', parameters: { time: start } }
            })
        }
    };
}
