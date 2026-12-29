// SPDX-License-Identifier: GPL-3.0-only

import { t } from 'i18next';

export function subtitleSettings() {
    return {
        icon: 'TRANSLATE',
        value: null,
        options: [
            {
                name: t('settings.options.subtitles.options.showLocalSubtitle'),
                value: 'enableShowUserLanguage'
            },
            {
                name: t('settings.options.subtitles.options.showHiddenSubtitles'),
                value: 'enableShowOtherLanguages'
            },
            {
                name: t('settings.options.subtitles.options.persistCaptionStyle'),
                value: 'enableCaptionStylePersistence'
            }
        ]
    };
}
