import { t } from 'i18next';

export function interfaceSettings() {
    return {
        icon: 'SETTINGS',
        value: null,
        options: [
            hideWatchedSettings(),
            dimmingSettings(),
            {
                name: t('settings.options.uiSettings.options.disableSidebarContents.title'),
                icon: 'MENU',
                value: null,
                action: {
                    customAction: {
                        action: 'SHOW_GUIDE_SETTINGS',
                        parameters: 'disabledSidebarContents'
                    }
                }
            },
            {
                name: t('settings.options.uiSettings.options.sortSidebarContents.title'),
                icon: 'MENU',
                value: null,
                action: {
                    customAction: {
                        action: 'SHOW_GUIDE_SETTINGS',
                        parameters: 'sortSidebarContents'
                    }
                }
            },
            startupPageSettings(),
            {
                name: t('settings.options.uiSettings.options.sortSubscriptionsByAlphabet'),
                icon: 'SUBSCRIPTIONS',
                value: 'sortSubscriptionsByAlphabet'
            },
            {
                name: t('settings.options.uiSettings.options.disableChannelsOnSidebar'),
                value: 'disableChannelsOnSidebar'
            },
            clockSettings(),
            {
                name: t('settings.options.uiSettings.options.disableEnlargingThumbnails'),
                value: 'disableEnlargingThumbnails',
                icon: null,
            },
            {
                name: t('settings.options.uiSettings.options.enableShrinkingThumbnails'),
                value: 'enableShrinkingThumbnails',
                icon: null,
            },
            {
                name: t('settings.options.uiSettings.options.hideVoiceSearchButton'),
                icon: 'VISIBILITY_OFF',
                value: 'hideVoiceSearchButton'
            }
        ]
    };
}

function hideWatchedSettings() {
    return {
        name: t('settings.options.uiSettings.options.hideWatchedVideos.title'),
        icon: 'VISIBILITY_OFF',
        value: null,
        menuId: 'tt-hide-watched-videos-settings',
        options: [
            {
                name: t('settings.options.uiSettings.options.hideWatchedVideos.options.enableHideWatchedVideos'),
                icon: 'VISIBILITY_OFF',
                value: 'enableHideWatchedVideos'
            },
            {
                name: t('settings.options.uiSettings.options.hideWatchedVideos.options.watchedVideosThreshold.title'),
                value: null,
                menuId: 'tt-hide-watched-videos-threshold',
                menuHeader: {
                    title: t('settings.options.uiSettings.options.hideWatchedVideos.options.watchedVideosThreshold.title'),
                    subtitle: t('settings.options.uiSettings.options.hideWatchedVideos.options.watchedVideosThreshold.subtitle')
                },
                options: [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100].map((percent) => {
                    return {
                        name: `${percent}%`,
                        key: 'hideWatchedVideosThreshold',
                        value: percent
                    }
                })
            },
            {
                name: t('settings.options.uiSettings.options.hideWatchedVideos.options.setPagesToHideWatchedVideos'),
                value: null,
                arrayToEdit: 'hideWatchedVideosPages',
                menuId: 'tt-hide-watched-videos-pages',
                options: [
                    {
                        name: t('settings.options.uiSettings.options.categories.searchResults'),
                        value: 'search'
                    },
                    {
                        name: t('settings.options.uiSettings.options.categories.home'),
                        value: 'home'
                    },
                    {
                        name: t('settings.options.uiSettings.options.categories.music'),
                        value: 'music'
                    },
                    {
                        name: t('settings.options.uiSettings.options.categories.gaming'),
                        value: 'gaming'
                    },
                    {
                        name: t('settings.options.uiSettings.options.categories.subscriptions'),
                        value: 'subscriptions'
                    },
                    {
                        name: t('settings.options.uiSettings.options.categories.library'),
                        value: 'library'
                    },
                    {
                        name: t('settings.options.uiSettings.options.categories.more'),
                        value: 'more'
                    }
                ]
            }
        ]
    };
}

function dimmingSettings() {
    return {
        name: t('settings.options.uiSettings.options.screenDimming.title'),
        icon: 'EYE_OFF',
        value: null,
        menuId: 'tt-screen-dimming-settings',
        options: [
            {
                name: t('settings.options.uiSettings.options.screenDimming.options.enableScreenDimming'),
                icon: 'EYE_OFF',
                value: 'enableScreenDimming'
            },
            {
                name: t('settings.options.uiSettings.options.screenDimming.options.dimmingTimeout.title'),
                icon: 'TIMER',
                value: null,
                menuId: 'tt-dimming-timeout',
                menuHeader: {
                    title: t('settings.options.uiSettings.options.screenDimming.options.dimmingTimeout.title'),
                    subtitle: t('settings.options.uiSettings.options.screenDimming.options.dimmingTimeout.subtitle')
                },
                options: [10, 20, 30, 60, 120, 180, 240, 300].map((seconds) => {
                    const title = seconds >= 60
                        ? t(`settings.options.time.minute${seconds / 60 > 1 ? 's' : ''}`, { count: seconds / 60 })
                        : t('settings.options.time.seconds', { count: seconds });
                    return {
                        name: title,
                        key: 'dimmingTimeout',
                        value: seconds
                    }
                })
            },
            {
                name: t('settings.options.uiSettings.options.screenDimming.options.dimmingOpacity.title'),
                icon: 'LENS_BLUE',
                value: null,
                menuId: 'tt-dimming-opacity',
                menuHeader: {
                    title: t('settings.options.uiSettings.options.screenDimming.options.dimmingOpacity.title'),
                    subtitle: t('settings.options.uiSettings.options.screenDimming.options.dimmingOpacity.subtitle')
                },
                options: [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1.0].map((opacity) => {
                    return {
                        name: `${Math.round(opacity * 100)}%`,
                        key: 'dimmingOpacity',
                        value: opacity
                    }
                })
            }
        ]
    };
}

function startupPageSettings() {
    const pages = [
        { name: 'search', icon: 'SEARCH' },
        { name: 'home', icon: 'WHAT_TO_WATCH', browseId: 'FEtopics' },
        { name: 'sports', icon: 'TROPHY', browseId: 'FEtopics_sports' },
        { name: 'news', icon: 'NEWS', browseId: 'FEtopics_news' },
        { name: 'music', icon: 'YOUTUBE_MUSIC', browseId: 'FEtopics_music' },
        { name: 'podcasts', icon: 'BROADCAST', browseId: 'FEtopics_podcasts' },
        { name: 'moviesAndTv', icon: 'CLAPPERBOARD', browseId: 'FEtopics_movies' },
        { name: 'gaming', icon: 'GAMING', browseId: 'FEtopics_gaming' },
        { name: 'live', icon: 'LIVE', browseId: 'FEtopics_live' },
        { name: 'subscriptions', icon: 'SUBSCRIPTIONS', browseId: 'FEsubscriptions' },
        { name: 'library', icon: 'TAB_LIBRARY', browseId: 'FElibrary' },
        { name: 'more', icon: 'TAB_MORE', browseId: 'FEtopics_more' }
    ];

    return {
        name: t('settings.options.uiSettings.options.launchToOnStartup.title'),
        icon: 'TV',
        value: null,
        menuId: 'tt-launch-to-on-startup',
        menuHeader: {
            title: t('settings.options.uiSettings.options.launchToOnStartup.title'),
            subtitle: t('settings.options.uiSettings.options.launchToOnStartup.subtitle')
        },
        options: pages.map(({ name, icon, browseId }) => ({
            name: t(`settings.options.uiSettings.options.categories.${name}`),
            icon,
            key: 'launchToOnStartup',
            // An unset page reloads Home without sending an explicit browse command.
            defaultWhenUnset: name === 'home',
            value: JSON.stringify(browseId ? { browseEndpoint: { browseId } } : { searchEndpoint: { query: '' } })
        }))
    };
}

function clockSettings() {
    return {
        name: t('settings.options.uiSettings.options.clock.title'),
        value: null,
        icon: 'TIMER',
        menuId: 'tt-clock-settings',
        menuHeader: {
            title: t('settings.options.uiSettings.options.clock.title'),
            subtitle: t('settings.options.uiSettings.options.clock.subtitle')
        },
        options: [
            {
                name: t('settings.options.uiSettings.options.clock.options.enableClock'),
                icon: 'TIMER',
                value: 'enableClock'
            },
            {
                name: t('settings.options.uiSettings.options.clock.options.isClock12HourFormat'),
                icon: 'TIMER',
                value: 'isClock12HourFormat'
            },
            {
                name: t('settings.options.uiSettings.options.clock.options.clockShowSeconds'),
                icon: 'TIMER',
                value: 'clockShowSeconds'
            },
            {
                name: t('settings.options.uiSettings.options.clock.options.clockHideWhenVideoPlaying'),
                icon: 'EYE_OFF',
                value: 'clockHideWhenVideoPlaying'
            }
        ]
    };
}
