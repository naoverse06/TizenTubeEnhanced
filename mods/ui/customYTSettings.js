import { APP_NAME, SettingActionRenderer, SettingsCategory } from './ytUI.js';
import { t } from 'i18next';
import tceIcon from './tceIcon.svg';

const settingsIcon = 'data:image/svg+xml,' + encodeURIComponent(tceIcon) + '#tce-settings';

function PatchSettings(settingsObject) {
    const tizentubeOpenAction = SettingActionRenderer(
        'TizenTube Enhanced',
        APP_NAME,
        t('settings.ttSettings.open'),
        'tizentube_open_action',
        {
            customAction: {
                action: 'TT_SETTINGS_SHOW',
                parameters: []
            }
        },
        settingsIcon
    )

    const tizenTubeCategory = SettingsCategory(
        'tizentube_category',
        [tizentubeOpenAction]
    );
    // Add it as the first item in the settings object
    settingsObject.items.unshift(tizenTubeCategory);

}

export {
    PatchSettings
}
