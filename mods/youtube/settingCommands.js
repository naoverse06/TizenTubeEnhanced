// SPDX-License-Identifier: GPL-3.0-only

import { configRead, configWrite } from '../config.js';
import { sendCommand } from './sendCommand.js';

export function settingCommand(item, value) {
    const setting = { clientSettingEnum: { item }, ...value };
    return { setClientSettingEndpoint: { settingDatas: [setting] } };
}

export function applySettings(settings) {
    for (const setting of settings) {
        const key = setting.clientSettingEnum.item;
        if (!key.includes('_')) {
            for (const entry of settings) saveSetting(entry);
        } else if (key === 'I18N_LANGUAGE') {
            const expiry = new Date();
            expiry.setFullYear(expiry.getFullYear() + 10);
            document.cookie = `PREF=hl=${setting.stringValue}; expires=${expiry.toUTCString()};`;
            sendCommand({ signalAction: { signal: 'RELOAD_PAGE' } });
            return true;
        }
    }
    return false;
}

function saveSetting(setting) {
    const key = setting.clientSettingEnum.item;
    const field = Object.keys(setting).find(name => name.includes('Value'));
    const value = field === 'intValue' ? Number(setting[field]) : setting[field];

    if (field === 'arrayValue') {
        const selected = configRead(key);
        const index = selected.indexOf(value);
        if (index === -1) selected.push(value);
        else selected.splice(index, 1);
        configWrite(key, selected);
    } else {
        configWrite(key, value);
    }
}
