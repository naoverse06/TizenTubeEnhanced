// SPDX-License-Identifier: GPL-3.0-only

import { t } from 'i18next';
import { filterStatus, toggleAllowed, updateLists } from '../../features/aiChannelFilter.js';
import { configRead } from '../../config.js';
import { toggle } from './optionMenu.js';
import { buttonItem } from '../components/buttons.js';
import { showModal, overlayPanelItemListRenderer } from '../components/dialog.js';

const label = (key, values) => t('settings.options.aiChannelFilter.' + key, values);

function panelButton(title, subtitle, icon, parameters) {
    return buttonItem({ title, subtitle }, icon, [
        { customAction: { action: 'AI_CHANNEL_PANEL', parameters } }
    ]);
}

export function aiChannelSettings() {
    const locations = prefix => [['Home', 'HOME'], ['Search', 'SEARCH'], ['Suggestions', 'PLAY_CIRCLE']]
        .map(([page, icon]) => toggle(label(page.toLowerCase()), icon, prefix + page,
            page === 'Home' && prefix === 'aiChannel' ? label('privacy') : undefined));
    function panel(key, icon) {
        return {
            name: label(key), icon, link: true,
            commands: [{ customAction: { action: 'AI_CHANNEL_PANEL', parameters: { panel: key } } }]
        };
    }

    const status = t(configRead('aiChannelIncludeWarnlist') ? 'common.on' : 'common.off');
    return {
        name: label('title'),
        icon: 'filter_alt',
        menuId: 'tt-ai-channel-filter',
        menuHeader: { title: label('title'), subtitle: label('reopen') },
        options: [
            toggle(label('enable'), 'filter_alt', 'enableAiChannelFilter', label('description')),
            ...locations('aiChannel'),
            {
                name: label('locations'),
                icon: 'tune',
                subtitle: label('moderate', { status }),
                menuHeader: { title: label('locations'), subtitle: label('locationsHelp') },
                options: [
                    toggle(label('warnlist'), 'tune', 'aiChannelIncludeWarnlist', label('warnlistDescription')),
                    ...locations('aiChannelWarn')
                ]
            },
            panel('exceptions', 'PERSON_ADD'),
            panel('lists', 'bar_chart')
        ]
    };
}

export function showAiChannelPanel({ panel, selectedIndex, toggle, refresh }) {
    const lists = panel === 'lists';
    if (!lists && toggle) toggleAllowed(toggle);
    if (lists && refresh) {
        updateLists(true).then(() => showAiChannelPanel({ panel, selectedIndex }));
    }
    const info = filterStatus();
    const rows = [];
    function add(title, subtitle, icon, action) {
        rows.push(panelButton(title, subtitle, { icon }, { panel, selectedIndex: rows.length, ...action }));
    }
    if (lists) {
        const time = info.updated && new Date(info.updated).toLocaleString();
        add(label(info.state), time ? label('last', { time }) : label('never'), 'INFO');
        if (info.state === 'loading') {
            add(label('check'), '', 'INFO');
        } else if (info.state !== 'off') {
            add(label('refresh'), '', 'REPLAY', { refresh: true });
        }
        add(label('counts', { daily: info.daily, total: info.total }), label('scope'), 'VISIBILITY_OFF');
        add(label('credit'), 'https://github.com/Override92/AiSList', 'INFO');
    } else {
        for (const { key, label: name, handle } of info.allowed) {
            add(label('remove', { name }), handle, 'CHECK_BOX', { toggle: key });
        }
        for (const { key, label: name, handle } of info.recent) {
            add(label('allow', { name }), handle, 'CHECK_BOX_OUTLINE_BLANK', { toggle: key });
        }
        if (!rows.length) add(label('empty'), '', 'INFO');
    }
    const header = { title: label(panel), subtitle: label(lists ? 'help' : 'guide') };
    const selected = Math.min(selectedIndex || 0, rows.length - 1);
    showModal(header, overlayPanelItemListRenderer(rows, selected), 'tt-ai-' + panel, selectedIndex !== undefined);
}
