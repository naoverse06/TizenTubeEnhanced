import { settingCommand } from '../../youtube/settingCommands.js';
import { t } from 'i18next';
import { configRead } from '../../config.js';
import { installedApp } from '../../features/updater.js';
import { APP_NAME } from '../appName.js';
import { buttonItem } from '../components/buttons.js';
import { showModal, overlayPanelItemListRenderer } from '../components/dialog.js';
import { showOptionsCommand } from './optionMenu.js';
import { sponsorBlockSettings } from './sponsorBlockSettings.js';
import { playbackSettings } from './playbackSettings.js';
import { interfaceSettings } from './interfaceSettings.js';
import { aiChannelSettings } from './aiChannelSettings.js';
import { generalSettings } from './generalSettings.js';
import { subtitleSettings } from './subtitleSettings.js';

export function showSettingsMenu(update, parameters) {
    const app = installedApp();
    const settings = [
        { name: t('settings.options.adBlock'), icon: 'DOLLAR_SIGN', value: 'enableAdBlock' },
        { ...sectionTitles('sponsorblock'), ...sponsorBlockSettings() },
        deArrowSettings(),
        returnYouTubeDislikeSettings(),
        { ...sectionTitles('aiChannelFilter'), ...aiChannelSettings() },
        { ...sectionTitles('misc'), ...generalSettings() },
        { ...sectionTitles('subtitles'), ...subtitleSettings() },
        { ...sectionTitles('videoPlayer'), ...playbackSettings() },
        { ...sectionTitles('uiSettings'), ...interfaceSettings() }
    ];
    if (app) settings.push(updateSettings(app));
    settings.push(restartSettings());

    const buttons = settings.map(settingsButton);
    const selectedIndex = parameters?.length ? parameters[0] : 0;
    showModal(APP_NAME, overlayPanelItemListRenderer(buttons, selectedIndex), 'tt-settings', update);
}

function sectionTitles(section) {
    const key = `settings.options.${section}`;
    // Keep the translated title until a shorter menu label is available in this language.
    const name = t(`${key}.label`, { fallbackLng: false, defaultValue: t(`${key}.title`) });
    return { name, menuHeader: name };
}

function settingsButton(setting, index) {
    const current = setting.value ? configRead(setting.value) : null;
    const label = { title: setting.name, subtitle: setting.subtitle };
    const icon = setting.icon || 'CHEVRON_DOWN';

    if (current === null) {
        return buttonItem(label, { icon, secondaryIcon: 'CHEVRON_RIGHT' }, [showOptionsCommand(setting, 0, false)]);
    }

    const secondaryIcon = current ? 'CHECK_BOX' : 'CHECK_BOX_OUTLINE_BLANK';
    return buttonItem(label, { icon, secondaryIcon }, [
        settingCommand(setting.value, { boolValue: !current }),
        { customAction: { action: 'SETTINGS_UPDATE', parameters: [index] } }
    ]);
}

function deArrowSettings() {
    return {
        ...sectionTitles('dearrow'),
        icon: 'VISIBILITY_OFF',
        value: null,
        options: [
            {
                name: t('settings.options.dearrow.options.enableDA'),
                subtitle: t('settings.options.dearrow.options.privacy'),
                icon: 'VISIBILITY_OFF',
                value: 'enableDeArrow'
            },
            {
                name: t('settings.options.dearrow.options.enableDAThumbnails'),
                subtitle: t('settings.options.dearrow.options.thumbnailPrivacy'),
                icon: 'TV',
                value: 'enableDeArrowThumbnails'
            }
        ]
    };
}

function returnYouTubeDislikeSettings() {
    return {
        ...sectionTitles('ryd'),
        icon: 'DISLIKE',
        value: null,
        options: [
            {
                name: t('settings.options.ryd.options.enable'),
                subtitle: t('settings.options.ryd.options.privacy'),
                icon: 'DISLIKE',
                value: 'enableReturnYouTubeDislike'
            },
            {
                name: t('settings.options.ryd.options.full'),
                icon: 'DISLIKE',
                value: 'fullDislikeCount'
            }
        ]
    };
}

function updateSettings(app) {
    return {
        ...sectionTitles('updater'),
        icon: 'SYSTEM_UPDATE',
        value: null,
        subtitle: t('settings.options.updater.versionSubtitle', { version: app.version }),
        options: [
            buttonItem(
                { title: t('settings.options.updater.options.checkForUpdates') },
                { icon: 'SYSTEM_UPDATE' },
                [{ customAction: { action: 'CHECK_FOR_UPDATES' } }]
            ),
            {
                name: t('settings.options.updater.options.checkForUpdatesOnStartup'),
                icon: 'SYSTEM_UPDATE',
                value: 'enableUpdater'
            },
            // Some TV clients repaint only the focused row, leaving two radio choices marked.
            {
                name: t('settings.options.updater.options.dev'),
                icon: 'SYSTEM_UPDATE',
                key: 'apkUpdateChannel',
                value: 'dev',
                offValue: 'main'
            }
        ]
    };
}

function restartSettings() {
    const name = t('settings.options.restart.title');
    const icon = 'REPLAY';
    return {
        name,
        icon,
        menuId: 'tt-restart',
        menuHeader: { title: name, subtitle: t('settings.options.restart.subtitle') },
        options: [
            buttonItem({ title: t('common.back') }, { icon: 'ARROW_BACK' }, [
                { signalAction: { signal: 'POPUP_BACK' } }
            ]),
            buttonItem({ title: name }, { icon }, [
                { signalAction: { signal: 'RELOAD_PAGE' } }
            ])
        ]
    };
}
