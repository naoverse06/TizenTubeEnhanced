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
        hideShortsSettings(),
        toggle(label('expandPreviews'), 'animated_images', 'enablePreviews'),
        toggle(t('settings.options.misc.options.hqThumbnails'), 'high_quality', 'enableHqThumbnails'),
        toggle(uiLabel('disableEnlargingThumbnails'), 'zoom_out_map', 'disableEnlargingThumbnails'),
        toggle(uiLabel('enableShrinkingThumbnails'), 'zoom_in_map', 'enableShrinkingThumbnails'),
        toggle(t('settings.options.misc.options.longPress'), 'SETTINGS_REMOTE', 'enableLongPress')
    ];
}

function hideShortsSettings() {
    const name = label('hideShorts');
    const pages = pageSelection('hideShortsPages', [
        ['home', 'HOME'], ['subscriptions', 'SUBSCRIPTIONS'], ['search', 'SEARCH'],
        ['related', 'video_library', t('settings.options.videoPlayer.options.overlays.related')]
    ]);
    return {
        name,
        icon: 'YOUTUBE_SHORTS_FILL_24',
        menuHeader: { title: name, subtitle: t('settings.options.aiChannelFilter.reopen') },
        ...pages
    };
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
    const pages = pageSelection('hideWatchedVideosPages', [
        ['home', 'HOME'], ['subscriptions', 'SUBSCRIPTIONS'], ['library', 'TAB_LIBRARY'],
        ['search', 'SEARCH'], ['music', 'YOUTUBE_MUSIC'], ['gaming', 'GAMING'], ['more', 'TAB_MORE']
    ]);
    return { name: label('pages'), icon: 'LIST', ...pages };
}

function pageSelection(setting, choices) {
    const selected = configRead(setting);
    const options = choices.map(([key, icon, title]) => {
        const name = title ?? uiLabel('categories.' + (key === 'search' ? 'searchResults' : key));
        const checked = selected.includes(key);
        const pages = checked ? selected.filter(value => value !== key) : [...selected, key];
        return { name, icon, checked, changes: { [setting]: pages } };
    });
    const chosen = options.filter(option => option.checked);
    const subtitle = chosen.length > 1 ? t('common.selected', { count: chosen.length })
        : chosen[0]?.name || t('common.noneSelected');
    return { subtitle, options };
}
