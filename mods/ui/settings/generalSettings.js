// SPDX-License-Identifier: GPL-3.0-only

import { t } from 'i18next';

export function generalSettings() {
    return {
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
                subtitle: t('settings.options.misc.options.fixUISubtitle'),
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
