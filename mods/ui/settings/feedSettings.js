// SPDX-License-Identifier: GPL-3.0-only

import { t } from 'i18next';
import { configRead } from '../../config.js';
import { aiChannelSettings } from './aiChannelSettings.js';
import { choiceMenu, toggle } from './optionMenu.js';

const label = (key, values) => t('settings.options.feed.' + key, values);
const uiLabel = key => t('settings.options.uiSettings.options.' + key);

export function feedSettings() {
    return [
        hideWatchedSettings(),
        aiChannelSettings(),
        toggle(label('hideShorts'), 'YOUTUBE_SHORTS_FILL_24', 'enableShorts', undefined, { on: false, off: true }),
        choiceMenu(label('previews'), 'animated_images', 'enablePreviews', [
            { name: t('common.youtubeDefault'), icon: 'VIDEO_YOUTUBE', value: null },
            { name: t('common.on'), icon: 'PLAY_CIRCLE', value: true },
            { name: t('common.off'), icon: 'do_not_disturb_on', value: false }
        ]),
        toggle(t('settings.options.misc.options.hqThumbnails'), 'high_quality', 'enableHqThumbnails'),
        toggle(uiLabel('disableEnlargingThumbnails'), 'zoom_out_map', 'disableEnlargingThumbnails'),
        toggle(uiLabel('enableShrinkingThumbnails'), 'zoom_in_map', 'enableShrinkingThumbnails'),
        toggle(t('settings.options.misc.options.longPress'), 'SETTINGS_REMOTE', 'enableLongPress')
    ];
}

function hideWatchedSettings() {
    const percent = configRead('hideWatchedVideosThreshold');
    return {
        name: uiLabel('hideWatchedVideos.title'),
        icon: 'WATCH_HISTORY',
        options: () => [
            toggle(t('common.enable'), 'VISIBILITY_OFF', 'enableHideWatchedVideos'),
            watchedPages(),
            {
                ...choiceMenu(label('watched'), 'percent', 'hideWatchedVideosThreshold',
                    Array.from({ length: 11 }, (_, i) => ({ name: `${i * 10}%`, value: i * 10 }))),
                subtitle: percent === 100 ? '100%' : label('over', { percent })
            }
        ]
    };
}

function watchedPages() {
    const selected = configRead('hideWatchedVideosPages');
    const options = [
        ['home', 'HOME'], ['subscriptions', 'SUBSCRIPTIONS'], ['library', 'TAB_LIBRARY'],
        ['search', 'SEARCH'], ['music', 'YOUTUBE_MUSIC'], ['gaming', 'GAMING'], ['more', 'TAB_MORE']
    ].map(([key, icon]) => {
        const name = uiLabel('categories.' + (key === 'search' ? 'searchResults' : key));
        const checked = selected.includes(key);
        const pages = checked ? selected.filter(value => value !== key) : [...selected, key];
        return { name, icon, checked, changes: { hideWatchedVideosPages: pages } };
    });
    const chosen = options.filter(option => option.checked);
    const subtitle = chosen.length > 1 ? t('common.selected', { count: chosen.length })
        : chosen[0]?.name || t('common.noneSelected');
    return { name: label('pages'), icon: 'LIST', subtitle, options };
}
