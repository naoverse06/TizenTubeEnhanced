// SPDX-License-Identifier: GPL-3.0-only

import { t } from 'i18next';
import { configRead } from '../../config.js';
import { openColorEditor } from '../themePanel.js';
import { choiceMenu } from './optionMenu.js';

const label = key => t('settings.options.uiSettings.options.theme.' + key);
const presets = [
    ['#0F0F0F', 'nearBlack'],
    ['#000000', 'black'],
    ['#303238', 'charcoal'],
    ['#172E50', 'navy'],
    ['#123B31', 'green'],
    ['#35244B', 'purple'],
    ['#4A202C', 'red']
];

export function themeSettings() {
    return {
        name: label('title'),
        subtitle: label('description'),
        icon: 'appearance',
        options: () => [
            colorMenu(label('sidebar'), 'view_sidebar', 'focusContainerColor'),
            colorMenu(label('main'), 'TV', 'routeColor'),
            {
                name: label('reset'), icon: 'REPLAY', subtitle: label('resetHint'),
                menuHeader: { title: label('resetTitle'), subtitle: label('resetDescription') },
                options: [
                    { name: t('common.cancel'), icon: 'ARROW_BACK', commands: [{ signalAction: { signal: 'POPUP_BACK' } }] },
                    {
                        name: label('reset'), icon: 'REPLAY', close: true,
                        changes: { focusContainerColor: null, routeColor: null }
                    }
                ]
            }
        ]
    };
}

function colorMenu(name, icon, key) {
    const current = configRead(key)?.toUpperCase() || null;
    const menu = choiceMenu(name, icon, { current, changes: value => ({ [key]: value }) }, [
        { name: t('common.default'), icon: 'VIDEO_YOUTUBE', value: null },
        ...presets.map(([value, color]) => ({ name: label(color), icon: value, subtitle: value, value }))
    ]);
    const custom = !menu.subtitle;
    menu.options.push({
        name: label('custom'), subtitle: custom ? current : label('customHint'),
        icon: 'appearance', selected: custom, link: !custom,
        onSelect: refresh => openColorEditor(key, name, refresh)
    });
    if (current) menu.subtitle = (menu.subtitle || label('custom')) + '  ·  ' + current;
    return menu;
}
