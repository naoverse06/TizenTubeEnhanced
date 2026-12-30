// SPDX-License-Identifier: GPL-3.0-only

import { t } from 'i18next';
import { additionalSubtitleLanguages } from '../features/moreSubtitles.js';
import { buttonItem } from './components/buttons.js';

function languageOption(translationLanguage) {
    return buttonItem({ title: translationLanguage.languageName }, { secondaryIcon: 'RADIO_BUTTON_UNCHECKED' }, [
        { selectSubtitlesTrackCommand: { translationLanguage } },
        { openClientOverlayAction: { type: 'CLIENT_OVERLAY_TYPE_CAPTIONS_LANGUAGE', updateAction: true } },
        { signalAction: { signal: 'POPUP_BACK' } }
    ]);
}

function existingLanguages(items) {
    const existing = new Set();
    for (const item of items) {
        const commands = item?.compactLinkRenderer?.serviceEndpoint?.commandExecutorCommand?.commands;
        if (!Array.isArray(commands)) continue;
        for (const command of commands) {
            const language = command?.selectSubtitlesTrackCommand?.translationLanguage;
            if (!language) continue;
            existing.add(language.languageCode);
            existing.add(language.languageName);
        }
    }
    return existing;
}

function recommendationIndex(items) {
    const section = title => items.findIndex(item => item?.overlayMessageRenderer?.subtitle?.simpleText === title);
    const recommended = section('Recommended languages');
    if (recommended >= 0) return recommended + 1;
    return Math.max(0, section('Other languages'));
}

export function updateSubtitleMenu(popup) {
    const panel = popup?.overlaySectionRenderer?.overlay?.overlayTwoPanelRenderer?.actionPanel?.overlayPanelRenderer;
    const items = panel?.content?.overlayPanelItemListRenderer?.items;
    if (!Array.isArray(items)) return;

    const { recommended, others } = additionalSubtitleLanguages(existingLanguages(items));
    if (recommended) items.splice(recommendationIndex(items), 0, languageOption(recommended));
    if (!others.length) return;

    items.push({
        overlayMessageRenderer: {
            title: { simpleText: '' },
            subtitle: { simpleText: t('player.subtitles.otherLanguages') },
            style: 'OVERLAY_MESSAGE_STYLE_SUBSECTION_TITLE'
        }
    });
    for (const language of others) items.push(languageOption(language));
}
