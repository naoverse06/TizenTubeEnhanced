import { t } from 'i18next';

export function playbackSettings() {
    const supportsFrameRate = window.h5vcc?.tizentube?.SetFrameRate;
    return {
        icon: 'VIDEO_YOUTUBE',
        value: null,
        options: [
            playerButtonSettings(),
            qualitySettings(),
            speedIncrementSettings(),
            seekIntervalSettings(),
            {
                name: t('settings.options.videoPlayer.options.hideRelatedVideosPlayer'),
                icon: 'VISIBILITY_OFF',
                value: 'hideRelatedVideosPlayer'
            },
            codecSettings(),
            supportsFrameRate ? {
                name: t('settings.options.videoPlayer.options.afr'),
                icon: 'SLOW_MOTION_VIDEO',
                value: 'autoFrameRate'
            } : null,
            supportsFrameRate ? frameRatePauseSettings() : null
        ]
    };
}

function playerButtonSettings() {
    return {
        name: t('settings.options.videoPlayer.options.patching.title'),
        icon: 'SETTINGS',
        value: null,
        menuId: 'tt-video-player-ui-patching',
        options: [
            {
                name: t('settings.options.videoPlayer.options.patching.options.enableVPUIPatching'),
                icon: 'SETTINGS',
                value: 'enablePatchingVideoPlayer'
            },
            {
                name: t('settings.options.videoPlayer.options.patching.options.previousNextBtns'),
                icon: 'SKIP_NEXT',
                value: 'enablePreviousNextButtons'
            },
            {
                name: t('settings.options.videoPlayer.options.patching.options.hideSubscribeButton'),
                icon: 'SUBSCRIPTIONS',
                value: 'hideSubscribeButton'
            },
            {
                name: t('settings.options.videoPlayer.options.patching.options.hideLikeButton'),
                icon: 'LIKE',
                value: 'hideLikeButton'
            },
            {
                name: t('settings.options.videoPlayer.options.patching.options.hideDislikeButton'),
                icon: 'DISLIKE',
                value: 'hideDislikeButton'
            },
            {
                name: t('settings.options.videoPlayer.options.patching.options.hideSaveButton'),
                icon: 'BOOKMARK_BORDER',
                value: 'hideSaveButton'
            },
            {
                name: t('settings.options.videoPlayer.options.patching.options.hideSuperThanksButton'),
                icon: 'MONEY_HEART',
                key: 'enableSuperThanksButton',
                value: false,
                offValue: true
            },
            {
                name: t('settings.options.videoPlayer.options.patching.options.hideAIAskButton'),
                icon: 'SPARK',
                key: 'enableAIAskButton',
                value: false,
                offValue: true
            },
            {
                name: t('settings.options.videoPlayer.options.patching.options.showSpeedCtrlBtn'),
                icon: 'SLOW_MOTION_VIDEO',
                value: 'enableSpeedControlsButton'
            },
            {
                name: t('settings.options.videoPlayer.options.patching.options.addMPBtn'),
                icon: 'CLEAR_COOKIES',
                value: 'enableMPButton'
            },
            {
                name: t('settings.options.videoPlayer.options.patching.options.swapMPWithPIP'),
                icon: 'CLEAR_COOKIES',
                value: 'enableSwapMPWithPIP'
            }
        ]
    };
}

function qualitySettings() {
    return {
        name: t('settings.options.videoPlayer.options.preferredVideoQuality.title'),
        icon: 'VIDEO_QUALITY',
        value: null,
        menuId: 'tt-preferred-video-quality',
        menuHeader: {
            title: t('settings.options.videoPlayer.options.preferredVideoQuality.title'),
            subtitle: t('settings.options.videoPlayer.options.preferredVideoQuality.subtitle')
        },
        options: ['Auto', '2160p', '1440p', '1080p', '720p', '480p', '360p', '240p', '144p'].map((quality) => {
            return {
                name: quality === 'Auto' ? t('settings.options.videoPlayer.options.qualityAuto') : quality,
                key: 'preferredVideoQuality',
                value: quality.toLowerCase()
            }
        })
    };
}

function speedIncrementSettings() {
    return {
        name: t('settings.options.videoPlayer.options.speedSettings.title'),
        icon: 'SLOW_MOTION_VIDEO',
        value: null,
        menuId: 'tt-speed-settings-increments',
        menuHeader: {
            title: t('settings.options.videoPlayer.options.speedSettings.title'),
            subtitle: t('settings.options.videoPlayer.options.speedSettings.subtitle')
        },
        options: [0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.45, 0.5].map((increment) => {
            return {
                name: `${increment}x`,
                key: 'speedSettingsIncrement',
                value: increment
            }
        })
    };
}

function seekIntervalSettings() {
    const title = t('settings.options.videoPlayer.options.seekInterval.title');
    return {
        name: title,
        icon: 'TIMER',
        value: null,
        menuId: 'tt-seek-interval',
        menuHeader: {
            title,
            subtitle: t('settings.options.videoPlayer.options.seekInterval.subtitle')
        },
        options: [5, 10, 15].map(seconds => ({
            name: t('settings.options.time.seconds', { count: seconds }),
            key: 'seekInterval',
            value: seconds
        }))
    };
}

function codecSettings() {
    return {
        name: t('settings.options.videoPlayer.options.preferredVideoCodec.title'),
        icon: 'VIDEO_QUALITY',
        value: null,
        menuId: 'tt-preferred-video-codec',
        menuHeader: {
            title: t('settings.options.videoPlayer.options.preferredVideoCodec.title'),
            subtitle: t('settings.options.videoPlayer.options.preferredVideoCodec.subtitle'),
        },
        options: ['any', 'vp9', 'av01', 'avc1'].map((codec) => {
            return {
                name: codec === 'any' ? t('settings.options.videoPlayer.options.codecAny') : codec.toUpperCase(),
                key: 'preferredVideoCodec',
                value: codec
            }
        })
    };
}

function frameRatePauseSettings() {
    return {
        name: t('settings.options.videoPlayer.options.afrPauseDuration.title'),
        icon: 'TIMER',
        value: null,
        menuId: 'tt-auto-frame-rate-pause-duration',
        menuHeader: {
            title: t('settings.options.videoPlayer.options.afrPauseDuration.title'),
            subtitle: t('settings.options.videoPlayer.options.afrPauseDuration.subtitle')
        },
        options: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5].map((seconds) => {
            return {
                name: t(seconds === 1 ? 'settings.options.time.second' : 'settings.options.time.seconds', { count: seconds }),
                key: 'autoFrameRatePauseVideoFor',
                value: seconds * 1000
            }
        })
    };
}
