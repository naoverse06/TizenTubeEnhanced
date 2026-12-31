// SPDX-License-Identifier: GPL-3.0-only

import { t } from 'i18next';
import { videoMenuChoices, videoMenuLabels } from '../videoMenuItems.js';

// Commands refer to row numbers. Defer newly discovered items until the editor opens again.
let labels;

export function videoMenuSettings() {
    const name = t('videoMenu.customize');
    return {
        name,
        icon: 'MORE_HORIZ',
        onOpen() { labels = videoMenuLabels().items; },
        get menuHeader() {
            const { actions } = videoMenuChoices(labels);
            return { title: name, subtitle: t(actions.length > 1 ? 'common.showChecked' : 'videoMenu.discover') };
        },
        options: videoMenuOptions
    };
}

function videoMenuOptions() {
    const { actions, hidden, order } = videoMenuChoices(labels);
    const name = t('videoMenu.order');
    const sortLabel = key => t('settings.options.uiSettings.options.sortSidebarContents.' + key);
    function moveAction(index, target, name, icon) {
        const next = order.slice();
        const from = order.indexOf(actions[index].id);
        const to = order.indexOf(actions[target].id);
        [next[from], next[to]] = [next[to], next[from]];
        return { name, icon, changes: { videoMenuOrder: next }, close: true, returnIndex: target };
    }

    const orderMenu = actions.length > 1 && {
        name, icon: 'swap_vert', subtitle: t('settings.options.navigation.orderHint'),
        menuHeader: { title: name, subtitle: sortLabel('subtitle') },
        options: () => actions.map(({ name, icon, checked }, index) => ({
            name, icon, subtitle: checked ? undefined : t('settings.options.navigation.hidden'),
            options: () => [
                index > 0 && moveAction(index, index - 1, sortLabel('moveUp.title'), 'arrow_upward'),
                index < actions.length - 1 && moveAction(index, index + 1, sortLabel('moveDown.title'), 'arrow_downward')
            ]
        }))
    };
    return [orderMenu, ...actions.map(({ id, name, icon, checked }) => ({
        name, icon, checked,
        changes: { hiddenVideoMenuItems: checked ? [...hidden, id] : hidden.filter(key => key !== id) }
    }))];
}
