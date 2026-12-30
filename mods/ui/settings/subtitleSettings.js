// SPDX-License-Identifier: GPL-3.0-only

import { t } from 'i18next';
import { toggle } from './optionMenu.js';

export function subtitleSettings() {
    const label = key => t('settings.options.subtitles.options.' + key);
    return [
        toggle(label('showLocalSubtitle'), 'LOCATION_POINT', 'enableShowUserLanguage', label('showLocalSubtitleHint')),
        toggle(label('showHiddenSubtitles'), 'LANGUAGE', 'enableShowOtherLanguages', label('showHiddenSubtitlesHint')),
        toggle(label('persistCaptionStyle'), 'match_case', 'enableCaptionStylePersistence', label('persistCaptionStyleHint'))
    ];
}
