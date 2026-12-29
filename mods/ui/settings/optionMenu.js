import { settingCommand } from '../../youtube/settingCommands.js';
import { configRead } from '../../config.js';
import { sendCommand } from '../../youtube/sendCommand.js';
import { APP_NAME } from '../appName.js';
import { buttonItem } from '../components/buttons.js';
import { showModal, overlayPanelItemListRenderer } from '../components/dialog.js';

export function showOptionMenu(menu, update) {
    if (menu.action) return sendCommand(menu.action);

    const buttons = [];
    for (const option of menu.options) {
        if (!option) continue;
        buttons.push(option.compactLinkRenderer ? option : optionButton(option, menu, buttons.length));
    }

    showModal(
        menu.menuHeader || APP_NAME,
        overlayPanelItemListRenderer(buttons, menu.selectedIndex),
        menu.menuId || 'tt-settings-options',
        update
    );
}

export function showOptionsCommand(menu, selectedIndex, update) {
    return {
        customAction: {
            action: 'OPTIONS_SHOW',
            parameters: {
                options: menu.options,
                selectedIndex,
                update,
                menuId: menu.menuId,
                arrayToEdit: menu.arrayToEdit,
                menuHeader: menu.menuHeader,
                action: menu.action
            }
        }
    };
}

function checkboxIcon(checked) {
    return checked ? 'CHECK_BOX' : 'CHECK_BOX_OUTLINE_BLANK';
}

function optionButton(option, menu, index) {
    const label = { title: option.name, subtitle: option.subtitle };
    const icon = option.icon || 'CHEVRON_DOWN';
    if (option.value === null) {
        return buttonItem(label, { icon, secondaryIcon: 'CHEVRON_RIGHT' }, [showOptionsCommand(option, 0, false)]);
    }

    function settingButton(item, secondaryIcon, change) {
        return buttonItem(label, { icon, secondaryIcon }, [
            settingCommand(item, change),
            showOptionsCommand(menu, index, true)
        ]);
    }

    if (menu.arrayToEdit !== undefined) {
        const checked = configRead(menu.arrayToEdit).includes(option.value);
        return settingButton(menu.arrayToEdit, checkboxIcon(checked), { arrayValue: option.value });
    }

    if (option.key != null) {
        const current = configRead(option.key);
        const checked = current === option.value;
        if (option.offValue === undefined) {
            const selected = checked || (current === null && option.defaultWhenUnset);
            const radioIcon = selected ? 'RADIO_BUTTON_CHECKED' : 'RADIO_BUTTON_UNCHECKED';
            // The TV command also carries numeric choices such as seek seconds in stringValue.
            return settingButton(option.key, radioIcon, { stringValue: option.value });
        }

        const next = checked ? option.offValue : option.value;
        return settingButton(option.key, checkboxIcon(checked), { stringValue: next });
    }

    const settingKey = option.value;
    const enabled = configRead(settingKey);
    return settingButton(settingKey, checkboxIcon(enabled), { boolValue: !enabled });
}
