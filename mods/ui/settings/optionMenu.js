import { configRead } from '../../config.js';
import { sendCommand } from '../../youtube/sendCommand.js';
import { APP_NAME, buttonItem, overlayPanelItemListRenderer, showModal } from '../ytUI.js';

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

function optionButton(option, menu, index) {
    const label = { title: option.name, subtitle: option.subtitle };
    const icon = option.icon || 'CHEVRON_DOWN';
    if (option.value === null) {
        return buttonItem(label, { icon, secondaryIcon: 'CHEVRON_RIGHT' }, [showOptionsCommand(option, 0, false)]);
    }

    if (menu.arrayToEdit !== undefined) {
        const checked = configRead(menu.arrayToEdit).includes(option.value);
        const secondaryIcon = checked ? 'CHECK_BOX' : 'CHECK_BOX_OUTLINE_BLANK';
        const setting = { clientSettingEnum: { item: menu.arrayToEdit }, arrayValue: option.value };
        return buttonItem(label, { icon, secondaryIcon }, [
            { setClientSettingEndpoint: { settingDatas: [setting] } },
            showOptionsCommand(menu, index, true)
        ]);
    }

    const hasKey = option.key != null;
    const item = hasKey ? option.key : option.value;
    const current = configRead(item);
    const checked = hasKey ? current === option.value : current;
    const setting = { clientSettingEnum: { item } };
    let secondaryIcon;
    if (hasKey && option.offValue === undefined) {
        const selected = checked || (current === null && option.defaultWhenUnset);
        secondaryIcon = selected ? 'RADIO_BUTTON_CHECKED' : 'RADIO_BUTTON_UNCHECKED';
        setting.stringValue = option.value;
    } else {
        secondaryIcon = checked ? 'CHECK_BOX' : 'CHECK_BOX_OUTLINE_BLANK';
        if (hasKey) setting.stringValue = checked ? option.offValue : option.value;
        else setting.boolValue = !checked;
    }

    return buttonItem(label, { icon, secondaryIcon }, [
        { setClientSettingEndpoint: { settingDatas: [setting] } },
        showOptionsCommand(menu, index, true)
    ]);
}
