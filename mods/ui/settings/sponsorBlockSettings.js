import { t } from 'i18next';
import { skipCategories } from '../../features/sponsorBlockCategories.js';

const categoryIcons = { sponsor: 'MONEY_HEART', intro: 'PLAY_CIRCLE' };

export function sponsorBlockSettings() {
    const manualSkips = [];
    const enabledSegments = [];

    for (const { id, setting } of skipCategories) {
        const label = { name: t(`settings.options.sponsorblock.options.categories.${id}`) };
        if (categoryIcons[id]) label.icon = categoryIcons[id];

        // Manual skips store category IDs in an array. Each enabled segment has its own switch.
        manualSkips.push({ ...label, value: id });
        enabledSegments.push({ ...label, value: setting });
    }

    enabledSegments.push({
        name: t('settings.options.sponsorblock.options.categories.highlights'),
        icon: 'LOCATION_POINT',
        value: 'enableSponsorBlockHighlight'
    });

    return {
        icon: 'MONEY_HAND',
        value: null,
        menuId: 'tt-sponsorblock-settings',
        options: [
            {
                name: t('settings.options.sponsorblock.options.enableSB'),
                icon: 'MONEY_HAND',
                value: 'enableSponsorBlock'
            },
            {
                name: t('settings.options.sponsorblock.options.manualSkip'),
                icon: 'DOLLAR_SIGN',
                value: null,
                arrayToEdit: 'sponsorBlockManualSkips',
                menuId: 'tt-sponsorblock-manual-segment-skip',
                options: manualSkips
            },
            {
                name: t('settings.options.sponsorblock.options.segments'),
                icon: 'SETTINGS',
                value: null,
                menuId: 'tt-sponsorblock-segments',
                options: enabledSegments
            },
            {
                name: t('settings.options.sponsorblock.options.showSBToasts'),
                value: 'enableSponsorBlockToasts'
            }
        ]
    };
}
