// SPDX-License-Identifier: GPL-3.0-only

import { t } from 'i18next';
import { configRead } from '../../config.js';
import { installedApp } from '../../features/updater.js';
import { sendCommand } from '../../youtube/sendCommand.js';
import { APP_NAME } from '../appName.js';
import { loadVideoMenuLabels } from '../videoMenu.js';
import { choiceMenu, showOptionMenu, toggle } from './optionMenu.js';
import { feedSettings } from './feedSettings.js';
import { sponsorBlockSettings } from './sponsorBlockSettings.js';
import { playbackSettings } from './playbackSettings.js';
import { interfaceSettings, navigationSettings } from './interfaceSettings.js';
import { generalSettings } from './generalSettings.js';
import { subtitleSettings } from './subtitleSettings.js';

const CLEAR_CACHE_TIMEOUT_MS = 5000;
let restarting = false;

export function showSettingsMenu(parameters) {
    if (!parameters) loadVideoMenuLabels();
    showOptionMenu({ name: APP_NAME, menuId: 'tt-settings', options: settings }, parameters);
}

function settings() {
    const app = installedApp();
    return [
        toggle(t('settings.options.adBlock'), 'ads', 'enableAdBlock'),
        section('feed', 'TAB_LIBRARY', feedSettings),
        section('videoPlayer', 'PLAY_CIRCLE', playbackSettings),
        section('subtitles', 'CLOSED_CAPTION', subtitleSettings),
        { ...section('sponsorblock', 'SponsorBlock', sponsorBlockSettings), menuId: 'tt-sponsorblock-settings' },
        section('dearrow', 'DeArrow', deArrowSettings, 'description'),
        section('ryd', 'DISLIKE', returnYouTubeDislikeSettings, 'estimate'),
        section('misc', 'SETTINGS', generalSettings),
        section('uiSettings', 'appearance', interfaceSettings),
        section('navigation', 'view_sidebar', navigationSettings),
        app && section('updater', 'OFFLINE_DOWNLOAD', () => updateSettings(app)),
        restartSettings()
    ];
}

function section(section, icon, options, hint) {
    const key = `settings.options.${section}`;
    const title = t(`${key}.title`);
    // Only Updates has a shorter label. Keep its translated title until the label is available.
    const name = section === 'updater' ? t(`${key}.label`, { fallbackLng: false, defaultValue: title }) : title;
    const menuHeader = hint ? { title: name, subtitle: t(`${key}.options.${hint}`) } : name;
    return { name, icon, menuHeader, options };
}

function deArrowSettings() {
    const label = key => t('settings.options.dearrow.options.' + key);
    const current = !configRead('enableDeArrow') ? 'off' : configRead('enableDeArrowThumbnails') ? 'both' : 'titles';
    return choiceMenu(label('description'), 'DeArrow', {
        current,
        changes: value => ({ enableDeArrow: value !== 'off', enableDeArrowThumbnails: value === 'both' })
    }, [
        { name: t('common.off'), subtitle: label('originals'), icon: 'VIDEO_YOUTUBE', value: 'off' },
        { name: label('titles'), subtitle: label('privacy'), icon: 'title', value: 'titles' },
        { name: label('both'), subtitle: label('thumbnailPrivacy'), icon: 'IMAGE', value: 'both' }
    ]).options;
}

function returnYouTubeDislikeSettings() {
    const label = key => t('settings.options.ryd.options.' + key);
    return [
        toggle(label('enable'), 'thumbs_up_down', 'enableReturnYouTubeDislike', label('privacy')),
        toggle(label('full'), '123', 'fullDislikeCount', label('example'))
    ];
}

function updateSettings(app) {
    const label = key => t('settings.options.updater.options.' + key);
    return [
        {
            name: label('checkForUpdates'),
            subtitle: t('settings.options.updater.versionSubtitle', { version: app.version }),
            icon: 'update',
            commands: [{ customAction: { action: 'CHECK_FOR_UPDATES' } }]
        },
        toggle(label('checkForUpdatesOnStartup'), 'NOTIFICATIONS', 'enableUpdater'),
        toggle(label('dev'), 'science', 'apkUpdateChannel', undefined, { on: 'dev', off: 'main' })
    ];
}

function restartSettings() {
    const name = t('settings.options.restart.title');
    return {
        name,
        icon: 'REPLAY',
        menuId: 'tt-restart',
        menuHeader: t('settings.options.restart.confirm'),
        options: [
            { name: t('common.cancel'), icon: 'ARROW_BACK', commands: [{ signalAction: { signal: 'POPUP_BACK' } }] },
            { name, icon: 'REPLAY', onSelect: restartApp }
        ]
    };
}

async function restartApp() {
    if (restarting) return;
    restarting = true;
    let timer;
    try {
        const app = window.h5vcc?.tizentube;
        if (app?.ClearCache) {
            const timeout = new Promise(resolve => { timer = setTimeout(resolve, CLEAR_CACHE_TIMEOUT_MS); });
            await Promise.race([app.ClearCache(), timeout]);
        }
    } catch {
        // A disconnected bridge must not prevent the usual reload.
    }
    clearTimeout(timer);
    restarting = false;
    sendCommand({ signalAction: { signal: 'RELOAD_PAGE' } });
}
