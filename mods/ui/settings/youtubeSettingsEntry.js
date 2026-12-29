import { APP_NAME } from '../appName.js';
import { t } from 'i18next';
import tceIcon from '../tceIcon.svg';

const settingsIcon = 'data:image/svg+xml,' + encodeURIComponent(tceIcon) + '#tce-settings';

export function addTceSettingsEntry(settings) {
    const settingActionRenderer = {
        title: { runs: [{ text: 'TizenTube Enhanced' }] },
        secondaryTitle: { runs: [{ text: APP_NAME }] },
        serviceEndpoint: { customAction: { action: 'TT_SETTINGS_SHOW', parameters: [] } },
        trackingParams: 'null',
        actionLabel: { runs: [{ text: t('settings.ttSettings.open') }] },
        itemId: 'tizentube_open_action',
        thumbnail: { thumbnails: [{ url: settingsIcon }] }
    };
    settings.items.unshift({
        settingCategoryCollectionRenderer: {
            items: [{ settingActionRenderer }],
            categoryId: 'tizentube_category',
            focused: false,
            trackingParams: 'null'
        }
    });
}
