// SPDX-License-Identifier: GPL-3.0-only

import { t } from 'i18next';
import { filterStatus, toggleAllowed, updateLists } from '../../features/aiChannelFilter.js';
import { buttonItem } from '../components/buttons.js';
import { showModal, overlayPanelItemListRenderer } from '../components/dialog.js';

const label = (key, values) => t('settings.options.aiChannelFilter.' + key, values);

function panelButton(title, subtitle, icon, parameters) {
    return buttonItem({ title, subtitle }, icon, [
        { customAction: { action: 'AI_CHANNEL_PANEL', parameters } }
    ]);
}

export function aiChannelSettings() {
    const locations = prefix => ['Home', 'Search', 'Suggestions'].map(page => ({
        name: label(page.toLowerCase()),
        value: prefix + page,
        subtitle: page === 'Home' && prefix === 'aiChannel' ? label('privacy') : undefined
    }));
    const panelIcon = { icon: 'CHEVRON_DOWN', secondaryIcon: 'CHEVRON_RIGHT' };
    return {
        icon: 'VISIBILITY_OFF',
        menuId: 'tt-ai-channel-filter',
        value: null,
        options: [
            { name: label('enable'), subtitle: label('description'), value: 'enableAiChannelFilter' },
            { name: label('warnlist'), subtitle: label('warnlistDescription'), value: 'aiChannelIncludeWarnlist' },
            ...locations('aiChannel'),
            {
                name: label('locations'),
                subtitle: label('locationsHelp'),
                menuId: 'tt-ai-locations',
                menuHeader: label('locations'),
                value: null,
                options: locations('aiChannelWarn')
            },
            panelButton(label('exceptions'), '', panelIcon, { panel: 'exceptions' }),
            panelButton(label('lists'), label('credit'), panelIcon, { panel: 'lists' })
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
