// SPDX-License-Identifier: GPL-3.0-only

import { configRead } from '../config.js';
import languages from '../translations/language-names.js';

const LANGUAGE_CODES = [
    'af', 'sq', 'am', 'ar', 'hy', 'as', 'az', 'eu', 'be', 'bn', 'bs', 'bg',
    'my', 'ca', 'zh-CN', 'zh-TW', 'zh-HK', 'hr', 'cs', 'da', 'nl', 'en', 'et',
    'fil', 'fi', 'fr', 'gl', 'ka', 'de', 'el', 'gu', 'he', 'hi', 'hu', 'is',
    'id', 'ga', 'it', 'ja', 'kn', 'kk', 'km', 'ko', 'ky', 'lo', 'lv', 'lt',
    'mk', 'ms', 'ml', 'mt', 'mr', 'mn', 'ne', 'no', 'or', 'fa', 'pl', 'pt',
    'pa', 'ro', 'ru', 'sr', 'si', 'sk', 'sl', 'es', 'sw', 'sv', 'ta', 'te',
    'th', 'tr', 'uk', 'ur', 'uz', 'vi', 'cy', 'yi', 'yo', 'zu'
];

function languageName(code) {
    const [language, region] = code.split('-');
    const name = languages.language.standard.long[language] || language;
    return region ? `${name} (${languages.region.long[region] || region})` : name;
}

function countryLanguage() {
    const country = window.yt?.config_?.GL;
    if (!country) return;
    const region = String(country).toUpperCase();
    // YouTube offers separate Chinese tracks for these regions.
    if (region === 'SG') return 'zh-CN';
    if (['CN', 'TW', 'HK'].includes(region)) return 'zh-' + region;
    try {
        return new Intl.Locale('und', { region }).maximize().language;
    } catch {
        return;
    }
}

export function additionalSubtitleLanguages(existing) {
    function missing(code) {
        const name = languageName(code);
        if (existing.has(code) || existing.has(name)) return;
        return { languageCode: code, languageName: name };
    }

    const localCode = configRead('enableShowUserLanguage') && countryLanguage();
    const recommended = localCode && missing(localCode);
    const others = configRead('enableShowOtherLanguages')
        ? LANGUAGE_CODES.filter(code => code !== localCode).map(missing).filter(Boolean)
            .sort((a, b) => a.languageName.localeCompare(b.languageName))
        : [];
    return { recommended, others };
}
