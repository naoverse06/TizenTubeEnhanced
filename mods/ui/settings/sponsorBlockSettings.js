// SPDX-License-Identifier: GPL-3.0-only

import { t } from 'i18next';
import { configRead } from '../../config.js';
import { skipCategories } from '../../features/sponsorBlockCategories.js';
import { choiceMenu, toggle } from './optionMenu.js';

const label = key => t('settings.options.sponsorblock.options.' + key);
const categoryIcons = {
    sponsor: 'MONEY_HAND',
    selfpromo: 'ads',
    interaction: 'LIKE',
    intro: 'PLAY_CIRCLE',
    outro: 'stop_circle',
    preview: 'CLAPPERBOARD',
    filler: 'comment',
    music_offtopic: 'music_off'
};

export function sponsorBlockSettings() {
    return [
        toggle(label('enableSB'), 'SponsorBlock', 'enableSponsorBlock', label('enableSBHint')),
        { name: label('behavior'), icon: 'SKIP_NEXT', subtitle: label('behaviorHint'), options: skipSettings },
        toggle(label('highlight'), 'STAR', 'enableSponsorBlockHighlight', label('highlightHint')),
        toggle(label('showSBToasts'), 'NOTIFICATIONS', 'enableSponsorBlockToasts', label('showSBToastsHint'))
    ];
}

function skipSettings() {
    const manual = configRead('sponsorBlockManualSkips');
    const choices = [
        { name: label('auto'), icon: 'SKIP_NEXT', subtitle: label('autoHint'), value: 'auto' },
        { name: label('manual'), icon: 'SETTINGS_REMOTE', subtitle: label('manualHint'), value: 'manual' },
        { name: label('marker'), icon: 'LOCATION_POINT', subtitle: label('markerHint'), value: 'marker' }
    ];
    return Object.entries(categoryIcons).map(([id, icon]) => {
        const { setting } = skipCategories.find(category => category.id === id);
        // A saved manual choice wins even if the old automatic switch was checked.
        const current = manual.includes(id) ? 'manual' : configRead(setting) ? 'auto' : 'marker';
        const others = manual.filter(value => value !== id);
        // Older switch labels say "Skip" even when this segment is only marked.
        const key = 'settings.options.sponsorblock.options.segmentLabels.' + id;
        const name = t([key, 'sponsorblock.segments.' + id], { fallbackLng: false, defaultValue: t(key) });
        return choiceMenu(name, icon, {
            current,
            changes: value => ({
                [setting]: value === 'auto',
                sponsorBlockManualSkips: value === 'manual' ? [...others, id] : others
            })
        }, choices);
    });
}
