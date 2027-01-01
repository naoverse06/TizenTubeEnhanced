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

function languageSections(items, otherTitle) {
    const headings = items.flatMap((item, index) => {
        const row = item?.overlayMessageRenderer;
        if (!row?.subtitle?.simpleText || (row.style && row.style !== 'OVERLAY_MESSAGE_STYLE_SUBSECTION_TITLE')) return [];
        return [index];
    });
    // YouTube places recommendations first. The section titles vary with the TV language.
    if (headings.length === 2) return { insertAt: headings[0] + 1, hasOthers: true };
    const other = headings.find(index => {
        const title = items[index].overlayMessageRenderer.subtitle.simpleText;
        return title === otherTitle || title === 'Other languages';
    });
    if (other !== undefined) return { insertAt: other, hasOthers: true };
    return { insertAt: headings.length ? headings[0] + 1 : 0, hasOthers: false };
}

function subtitleList(popup) {
    const panel = popup?.overlaySectionRenderer?.overlay?.overlayTwoPanelRenderer?.actionPanel?.overlayPanelRenderer;
    return panel?.content?.overlayPanelItemListRenderer;
}

export function subtitleMenuCommand(command) {
    const action = command.openPopupAction;
    const items = subtitleList(action.popup)?.items;
    if (!Array.isArray(items)) return command;

    const { recommended, others } = additionalSubtitleLanguages(existingLanguages(items));
    if (!recommended && !others.length) return command;

    // YouTube can reopen the same menu after the language settings change.
    let popup;
    try {
        popup = structuredClone(action.popup);
    } catch {
        return command;
    }
    addLanguages(subtitleList(popup), recommended, others);
    return { ...command, openPopupAction: { ...action, popup } };
}

function addLanguages(list, recommended, others) {
    const { items } = list;
    const otherTitle = t('player.subtitles.otherLanguages');
    const { insertAt, hasOthers } = languageSections(items, otherTitle);
    if (recommended) {
        const index = list.selectedIndex;
        if (Number.isInteger(index) && index >= insertAt && index < items.length) list.selectedIndex++;
        items.splice(insertAt, 0, languageOption(recommended));
    }
    if (!others.length) return;

    if (!hasOthers) items.push({
        overlayMessageRenderer: {
            title: { simpleText: '' },
            subtitle: { simpleText: otherTitle },
            style: 'OVERLAY_MESSAGE_STYLE_SUBSECTION_TITLE'
        }
    });
    for (const language of others) items.push(languageOption(language));
}
