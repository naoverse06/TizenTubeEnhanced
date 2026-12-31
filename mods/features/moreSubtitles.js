// SPDX-License-Identifier: GPL-3.0-only

import { configRead } from '../config.js';
import englishNames from '../translations/language-names.js';

const LANGUAGE_CODES = [
    'af', 'sq', 'am', 'ar', 'hy', 'as', 'az', 'eu', 'be', 'bn', 'bs', 'bg',
    'my', 'ca', 'zh-CN', 'zh-TW', 'zh-HK', 'hr', 'cs', 'da', 'nl', 'en', 'et',
    'fil', 'fi', 'fr', 'gl', 'ka', 'de', 'el', 'gu', 'he', 'hi', 'hu', 'is',
    'id', 'ga', 'it', 'ja', 'kn', 'kk', 'km', 'ko', 'ky', 'lo', 'lv', 'lt',
    'mk', 'ms', 'ml', 'mt', 'mr', 'mn', 'ne', 'no', 'or', 'fa', 'pl', 'pt',
    'pa', 'ro', 'ru', 'sr', 'si', 'sk', 'sl', 'es', 'sw', 'sv', 'ta', 'te',
    'th', 'tr', 'uk', 'ur', 'uz', 'vi', 'cy', 'yi', 'yo', 'zu'
];

function localizedNames(codes) {
    if (typeof window.TceScript?.getLanguageNames !== 'function') return [];
    const language = window.yt?.config_?.HL || window.navigator?.language || 'en';
    try {
        const names = JSON.parse(window.TceScript.getLanguageNames(language, codes.join(',')));
        if (Array.isArray(names) && names.length === codes.length) return names;
    } catch {
        // Older APKs and unavailable bridges use the same English names as before.
    }
    return [];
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
    const localCode = configRead('enableShowUserLanguage') && countryLanguage();
    const codes = configRead('enableShowOtherLanguages') ? [...LANGUAGE_CODES] : [];
    if (localCode && !codes.includes(localCode)) codes.push(localCode);
    const names = codes.length ? localizedNames(codes) : [];
    let recommended;
    const others = [];
    for (const [index, languageCode] of codes.entries()) {
        const languageName = names[index] || englishNames[languageCode] || languageCode;
        if (existing.has(languageCode) || existing.has(languageName)) continue;
        const choice = { languageCode, languageName };
        if (languageCode === localCode) recommended = choice;
        else others.push(choice);
    }
    others.sort((a, b) => a.languageName.localeCompare(b.languageName));
    return { recommended, others };
}
