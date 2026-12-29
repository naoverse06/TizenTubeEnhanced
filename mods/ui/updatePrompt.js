// SPDX-License-Identifier: GPL-3.0-only

import { t } from 'i18next';
import { APP_NAME } from './appName.js';
import { buttonItem } from './components/buttons.js';
import { showModal, overlayPanelItemListRenderer, overlayMessageRenderer } from './components/dialog.js';
import { showToast } from './components/toast.js';

const key = 'settings.options.updater.';

export function showUpdateStatus(name) {
    const title = t(key + name + '.title');
    const subtitle = name === 'upToDate' ? undefined : t(key + name + '.subtitle');
    showToast(title, subtitle);
}

export function offerUpdate(current, update) {
    const option = (name, icon, action) => buttonItem(
        { title: t(key + name + '.title'), subtitle: t(key + name + '.subtitle') },
        { icon },
        [
            { customAction: { action, parameters: update.code } },
            { signalAction: { signal: 'POPUP_BACK' } }
        ]
    );
    const date = new Date(update.date);
    const notes = [
        Number.isFinite(date.getTime()) ? t(key + 'releaseDate', { date: date.toLocaleString() }) : '',
        update.notes.replace(/[#*]/g, '').trim().slice(0, 4000)
    ].filter(Boolean).join('\n');
    const buttons = [
        option('updateNow', 'DOWN_ARROW', 'UPDATE_DOWNLOAD'),
        option('remindLater', 'SEARCH_HISTORY', 'UPDATE_REMIND_LATER'),
        // Keep the existing spacer to preserve the TV overlay layout after input.
        overlayMessageRenderer(' ')
    ];
    if (notes) buttons.push(overlayMessageRenderer(notes));
    const subtitleKey = key + 'updateAvailable.subtitle';
    const versions = { currentVersion: current.version, latestVersion: update.version };
    const subtitle = t(subtitleKey, versions);
    showModal(
        {
            title: t(key + 'updateAvailable.title'),
            // Older translations include the app name in a sentence. Use the version pair until they are updated.
            subtitle: subtitle.includes(APP_NAME) ? t(subtitleKey, { ...versions, lng: 'en' }) : subtitle
        },
        overlayPanelItemListRenderer(buttons),
        'tt-update-modal',
        false
    );
}
