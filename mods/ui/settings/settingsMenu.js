import { t } from 'i18next';
import { configRead } from '../../config.js';
import { installedApp } from '../../features/updater.js';
import { APP_NAME, buttonItem, overlayPanelItemListRenderer, showModal } from '../ytUI.js';
import { showOptionsCommand } from './optionMenu.js';
import { sponsorBlockSettings } from './sponsorBlockSettings.js';
import { playbackSettings } from './playbackSettings.js';
import { interfaceSettings } from './interfaceSettings.js';
import { aiChannelSettings } from './aiChannelSettings.js';

export function showSettingsMenu(update, parameters) {
    const app = installedApp();
    const settings = [
        { name: t('settings.options.adBlock'), icon: 'DOLLAR_SIGN', value: 'enableAdBlock' },
        { ...sectionTitles('sponsorblock'), ...sponsorBlockSettings() },
        deArrowSettings(),
        returnYouTubeDislikeSettings(),
        { ...sectionTitles('aiChannelFilter'), ...aiChannelSettings() },
        generalSettings(),
        subtitleSettings(),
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

    const toggle = { clientSettingEnum: { item: setting.value }, boolValue: !current };
    const secondaryIcon = current ? 'CHECK_BOX' : 'CHECK_BOX_OUTLINE_BLANK';
    return buttonItem(label, { icon, secondaryIcon }, [
        { setClientSettingEndpoint: { settingDatas: [toggle] } },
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

function generalSettings() {
    return {
        ...sectionTitles('misc'),
        icon: 'SETTINGS',
        value: null,
        options: [
            {
                name: t('settings.options.misc.options.endScreenCards'),
                icon: 'VISIBILITY_OFF',
                value: 'enableHideEndScreenCards'
            },
            {
                name: t('settings.options.misc.options.youThereRenderer'),
                icon: 'HELP',
                value: 'enableYouThereRenderer'
            },
            {
                name: t('settings.options.misc.options.paidPromoOverlay'),
                icon: 'MONEY_HAND',
                value: 'enablePaidPromotionOverlay'
            },
            {
                name: t('settings.options.misc.options.whosWatching.title'),
                icon: 'ACCOUNT_CIRCLE',
                menuId: 'tt-whos-watching-menu-settings',
                value: null,
                options: [
                    {
                        name: t('settings.options.misc.options.whosWatching.options.enableWW'),
                        value: 'enableWhoIsWatchingMenu'
                    },
                    {
                        name: t('settings.options.misc.options.whosWatching.options.permaEnableWW'),
                        value: 'permanentlyEnableWhoIsWatchingMenu'
                    },
                    {
                        name: t('settings.options.misc.options.whosWatching.options.enableWWOnExit'),
                        value: 'enableWhosWatchingMenuOnAppExit'
                    }
                ]
            },
            {
                name: t('settings.options.misc.options.fixUI'),
                icon: 'STAR',
                value: 'enableFixedUI'
            },
            {
                name: t('settings.options.misc.options.hqThumbnails'),
                icon: 'VIDEO_QUALITY',
                value: 'enableHqThumbnails'
            },
            {
                name: t('settings.options.misc.options.longPress'),
                value: 'enableLongPress'
            },
            {
                name: t('settings.options.misc.options.shorts'),
                icon: 'YOUTUBE_SHORTS_FILL_24',
                value: 'enableShorts'
            },
            {
                name: t('settings.options.misc.options.videoPreviews'),
                value: 'enablePreviews'
            },
            {
                name: t('settings.options.misc.options.guestSignInReminder'),
                value: 'enableSigninReminder'
            },
            {
                name: t('settings.options.misc.options.reloadHomeOnStartup'),
                value: 'reloadHomeOnStartup'
            }
        ]
    };
}

function subtitleSettings() {
    return {
        ...sectionTitles('subtitles'),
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
