// SPDX-License-Identifier: GPL-3.0-only

import { t } from 'i18next';
import { configRead } from '../../config.js';
import { formatClock } from '../clockFormat.js';
import { choiceMenu, toggle } from './optionMenu.js';
import { themeSettings } from './themeSettings.js';

const label = key => t('settings.options.uiSettings.options.' + key);
const status = key => t(configRead(key) ? 'common.on' : 'common.off');

export function interfaceSettings() {
    return [
        themeSettings(),
        { name: label('clock.title'), icon: 'schedule', subtitle: status('enableClock'), options: clockSettings },
        {
            name: label('screenDimming.title'),
            icon: 'dark_mode',
            subtitle: status('enableScreenDimming'),
            menuHeader: { title: label('screenDimming.title'), subtitle: label('screenDimming.subtitle') },
            options: dimmingSettings
        },
        toggle(label('hideVoiceSearchButton'), 'mic', 'hideVoiceSearchButton', label('microphoneHint')),
        toggle(t('settings.options.misc.options.fixUI'), 'animation', 'enableFixedUI',
            t('settings.options.misc.options.fixUISubtitle'))
    ];
}

function clockSettings() {
    const text = key => label('clock.options.' + key);
    const sample = new Date(2000, 0, 1, 14, 5, 30);
    const time = formatClock(sample, false, false);
    return [
        ['enableClock', 'schedule', text('enableClockHint')],
        ['isClock12HourFormat', 'routine', time + ' → ' + formatClock(sample, true, false)],
        ['clockShowSeconds', 'TIMER', time + ' → ' + formatClock(sample, false, true)],
        ['clockHideWhenVideoPlaying', 'VISIBILITY_OFF']
    ].map(([key, icon, hint]) => toggle(text(key), icon, key, hint));
}

function dimmingSettings() {
    const text = key => label('screenDimming.options.' + key);
    const timeouts = [10, 20, 30, 60, 120, 180, 240, 300].map(value => {
        const unit = value < 60 ? 'seconds' : value === 60 ? 'minute' : 'minutes';
        return { name: t('settings.options.time.' + unit, { count: value < 60 ? value : value / 60 }), value };
    });
    const levels = Array.from({ length: 10 }, (_, i) => ({ name: (i + 1) * 10 + '%', value: (i + 1) / 10 }));
    return [
        toggle(t('common.enable'), 'dark_mode', 'enableScreenDimming', text('description')),
        choiceMenu(text('dimmingTimeout.title'), 'TIMER', 'dimmingTimeout', timeouts),
        choiceMenu(text('dimmingOpacity.title'), 'contrast', 'dimmingOpacity', levels)
    ];
}

export function navigationSettings() {
    const text = key => t('settings.options.navigation.' + key);
    const guideMenu = (name, subtitle, icon, parameters) => ({
        name, subtitle, icon, link: true,
        commands: [{ customAction: { action: 'SHOW_GUIDE_SETTINGS', parameters } }]
    });
    return [
        guideMenu(label('customizeSidebar.title'), text('itemsHint'), 'view_sidebar', 'disabledSidebarContents'),
        guideMenu(label('sortSidebarContents.title'), text('orderHint'), 'swap_vert', 'sortSidebarContents'),
        toggle(label('disableChannelsOnSidebar'), 'PEOPLE', 'disableChannelsOnSidebar', text('channelsHint')),
        toggle(text('pinButton'), 'PERSON_ADD', 'showChannelSidebarButton', text('pinHint')),
        toggle(label('sortSubscriptionsByAlphabet'), 'sort_by_alpha', 'sortSubscriptionsByAlphabet', text('sortHint'))
    ];
}
