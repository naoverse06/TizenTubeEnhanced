// SPDX-License-Identifier: GPL-3.0-only

import { configRead, configWriteMany } from '../../config.js';
import { sendCommand } from '../../youtube/sendCommand.js';
import { buttonItem } from '../components/buttons.js';
import { showModal, overlayPanelItemListRenderer } from '../components/dialog.js';
import { settingsIcon } from './settingsIcons.js';

export function toggle(name, icon, key, subtitle, { on = true, off = false } = {}) {
    const checked = configRead(key) === on;
    return { name, icon, subtitle, checked, changes: { [key]: checked ? off : on } };
}

export function choiceMenu(name, icon, key, choices) {
    const current = typeof key === 'string' ? configRead(key) : key.current;
    const options = choices.map(choice => ({
        ...choice,
        icon: choice.icon || icon,
        selected: choice.value === current,
        changes: typeof key === 'string' ? { [key]: choice.value } : key.changes(choice.value)
    }));
    return { name, icon, options, subtitle: options.find(option => option.selected)?.name };
}

function menuCommand(parameters) {
    return { customAction: { action: 'OPTIONS_SHOW', parameters } };
}

function optionButton(option, path, index) {
    const label = { title: option.name, subtitle: option.subtitle };
    let secondaryIcon;
    if (option.options || option.link) secondaryIcon = 'CHEVRON_RIGHT';
    else if (option.checked !== undefined) secondaryIcon = option.checked ? 'CHECK_BOX' : 'CHECK_BOX_OUTLINE_BLANK';
    else if (option.selected) secondaryIcon = 'CHECK';

    const commands = option.commands || [menuCommand(option.options
        ? { path: [...path, index] }
        : { path, index, select: true })];
    return buttonItem(label, { ...settingsIcon(option.icon), secondaryIcon }, commands);
}

function rows(menu) {
    const options = typeof menu.options === 'function' ? menu.options() : menu.options;
    return options.filter(Boolean);
}

// Pass the path, not a snapshot of every submenu, through YouTube's command router.
// Rebuild the visible rows after a change so dependent labels and check marks stay current.
export function showOptionMenu(root, { path = [], index, select = false, update = false } = {}) {
    let menu = root;
    for (const position of path) {
        menu = rows(menu)[position];
        if (!menu?.options) return;
    }
    if (!select && !update) menu.onOpen?.();
    const options = rows(menu);
    if (select) {
        const option = options[index];
        if (option?.onSelect) {
            return option.onSelect(() => showOptionMenu(root, { path, index, update: true }));
        }
        if (!option?.changes) return;
        configWriteMany(option.changes);
        if (option.close) {
            sendCommand({ signalAction: { signal: 'POPUP_BACK' } });
            return showOptionMenu(root, {
                path: path.slice(0, -1), index: option.returnIndex ?? path.at(-1), update: true
            });
        }
        return showOptionMenu(root, { path, index, update: true });
    }

    const selectedIndex = index ?? Math.max(0, options.findIndex(option => option.selected));
    const buttons = options.map((option, i) => optionButton(option, path, i));
    const back = path.length ? { commandExecutorCommand: { commands: [
        { signalAction: { signal: 'POPUP_BACK' } },
        menuCommand({ path: path.slice(0, -1), index: path.at(-1), update: true })
    ] } } : undefined;
    showModal(
        menu.menuHeader || menu.name,
        overlayPanelItemListRenderer(buttons, selectedIndex),
        menu.menuId || 'tt-settings-' + path.join('-'),
        update,
        back
    );
}
