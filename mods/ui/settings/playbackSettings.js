// SPDX-License-Identifier: GPL-3.0-only

import i18next, { t } from 'i18next';
import { configRead } from '../../config.js';
import { supportsAndroidPip } from '../../features/pictureInPicture.js';
import { choiceMenu, toggle } from './optionMenu.js';

const label = (key, values) => t('settings.options.videoPlayer.options.' + key, values);
const buttonLabel = key => label('patching.options.' + key);

export function playbackSettings() {
    const frameRate = typeof window.h5vcc?.tizentube?.SetFrameRate === 'function';
    const qualities = ['auto', '2160p', '1440p', '1080p', '720p', '480p', '360p', '240p', '144p'];
    const steps = [0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.45, 0.5];
    const codecs = ['any', 'vp9', 'av01', 'avc1'];
    const formatSeconds = secondsFormatter();
    function secondsLabel(count) {
        const key = count === 1 ? 'settings.options.time.second' : 'settings.options.time.seconds';
        return t(key, { count: formatSeconds(count) });
    }

    return [
        playerChoice('preferredVideoQuality', 'VIDEO_QUALITY', 'preferredVideoQuality', qualities,
            value => value === 'auto' ? label('qualityAuto') : value),
        {
            ...playerChoice('seekInterval', 'fast_forward', 'seekInterval', [5, 10, 15], secondsLabel),
            subtitle: label('seekInterval.perPress', { count: formatSeconds(configRead('seekInterval')) })
        },
        playerChoice('speedSettings', 'speed', 'speedSettingsIncrement', steps, value => value + '×'),
        {
            name: label('patching.title'),
            icon: 'play_pause',
            subtitle: label('patching.description'),
            options: playerButtonSettings
        },
        playerOverlays(),
        playerChoice('preferredVideoCodec', 'memory', 'preferredVideoCodec', codecs,
            value => value === 'any' ? label('codecAny') : value.toUpperCase()),
        frameRate && toggle(label('afr'), 'shutter_speed', 'autoFrameRate', label('afrHint')),
        frameRate && playerChoice('afrPauseDuration', 'TIMER', 'autoFrameRatePauseVideoFor',
            Array.from({ length: 11 }, (_, i) => i * 500), ms => secondsLabel(ms / 1000))
    ];
}

function secondsFormatter() {
    try {
        return new Intl.NumberFormat(i18next.language || 'en').format;
    } catch {
        return String;
    }
}

function playerChoice(text, icon, key, values, format) {
    const title = label(text + '.title');
    const choices = values.map(value => ({ name: format(value), value }));
    const menuHeader = { title, subtitle: label(text + '.subtitle') };
    return { ...choiceMenu(title, icon, key, choices), menuHeader };
}

function playerButtonSettings() {
    const customize = toggle(buttonLabel('enableVPUIPatching'), 'tune', 'enablePatchingVideoPlayer',
        buttonLabel('enableVPUIPatchingHint'));
    return [
        customize,
        customize.checked && toggle(buttonLabel('showSpeedCtrlBtn'), 'speed', 'enableSpeedControlsButton',
            buttonLabel('showSpeedCtrlBtnHint')),
        customize.checked && miniPlayerSettings(),
        customize.checked && hiddenButtons(),
        { name: label('patching.gear'), icon: 'SETTINGS', options: gearSettings }
    ];
}

function miniPlayerSettings() {
    const supportsPip = supportsAndroidPip();
    const choices = [
        { name: buttonLabel('noButton'), icon: 'do_not_disturb_on', value: 'off' },
        {
            name: buttonLabel('miniPlayer'), icon: 'picture_in_picture_alt',
            subtitle: buttonLabel('miniPlayerHint'), value: 'mini'
        }
    ];
    if (supportsPip) choices.push({
        name: buttonLabel('androidPip'), icon: 'pip', subtitle: buttonLabel('androidPipHint'), value: 'pip'
    });
    const usePip = supportsPip && configRead('enableSwapMPWithPIP');
    return choiceMenu(buttonLabel('mini'), 'picture_in_picture_alt', {
        current: !configRead('enableMPButton') ? 'off' : usePip ? 'pip' : 'mini',
        changes: value => ({ enableMPButton: value !== 'off', enableSwapMPWithPIP: value === 'pip' })
    }, choices);
}

function hiddenButtons() {
    const title = label('patching.hide');
    const options = [
        ['hidePreviousNextButtons', 'SKIP_NEXT'],
        ['hideSubscribeButton', 'SUBSCRIPTIONS', 'hideSubscribeButtonHint'],
        ['hideLikeButton', 'LIKE'],
        ['hideDislikeButton', 'DISLIKE'],
        ['hideSaveButton', 'BOOKMARK_BORDER'],
        ['hideSuperThanksButton', 'MONEY_HEART', 'hideSuperThanksButtonHint'],
        ['hideAIAskButton', 'SPARK'],
        ['hideRemixButton', 'YOUTUBE_SHORTS_FILL_24', 'hideRemixButtonHint']
    ].map(([key, icon, hint]) => toggle(buttonLabel(key), icon, key, hint && buttonLabel(hint)));
    const count = options.filter(item => item.checked).length;
    return {
        name: title, icon: 'VISIBILITY_OFF', options,
        menuHeader: { title, subtitle: label('patching.hideHint') },
        subtitle: count ? t('common.selected', { count }) : t('common.noneSelected')
    };
}

function gearSettings() {
    return [
        toggle(buttonLabel('miniPlayer'), 'picture_in_picture_alt', 'showMiniPlayerInMenu'),
        supportsAndroidPip() && toggle(buttonLabel('androidPip'), 'pip', 'showPipInMenu'),
        toggle(label('patching.screenOff'), 'dark_mode', 'showScreenOffInMenu'),
        toggle(label('patching.share'), 'OPEN_IN_NEW', 'showShareInMenu'),
        toggle(label('patching.customSpeed'), 'speed', 'useCustomSpeedMenu', label('patching.customSpeedHint'))
    ];
}

function playerOverlays() {
    const title = label('overlays.title');
    const visible = { on: false, off: true };
    return {
        name: title,
        icon: 'display_settings',
        subtitle: label('overlays.description'),
        menuHeader: { title, subtitle: t('common.showChecked') },
        options: [
            toggle(label('overlays.related'), 'video_library', 'hideRelatedVideosPlayer', label('overlays.relatedHint'), visible),
            toggle(label('overlays.endCards'), 'grid_view', 'enableHideEndScreenCards', label('overlays.endCardsHint'), visible),
            toggle(label('overlays.paidPromo'), 'sell', 'enablePaidPromotionOverlay', label('overlays.paidPromoHint')),
            toggle(label('overlays.inactivity'), 'HELP', 'enableYouThereRenderer', label('overlays.inactivityHint'))
        ]
    };
}
