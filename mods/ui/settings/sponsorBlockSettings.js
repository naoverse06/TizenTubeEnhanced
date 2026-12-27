import { t } from 'i18next';

const categories = [
    { id: 'sponsor', setting: 'enableSponsorBlockSponsor', icon: 'MONEY_HEART' },
    { id: 'intro', setting: 'enableSponsorBlockIntro', icon: 'PLAY_CIRCLE' },
    { id: 'outro', setting: 'enableSponsorBlockOutro' },
    { id: 'interaction', setting: 'enableSponsorBlockInteraction' },
    { id: 'selfpromo', setting: 'enableSponsorBlockSelfPromo' },
    { id: 'preview', setting: 'enableSponsorBlockPreview' },
    { id: 'filler', setting: 'enableSponsorBlockFiller' },
    { id: 'music_offtopic', setting: 'enableSponsorBlockMusicOfftopic' }
];

export function sponsorBlockSettings() {
    const manualSkips = [];
    const enabledSegments = [];

    for (const { id, setting, icon } of categories) {
        const label = { name: t(`settings.options.sponsorblock.options.categories.${id}`) };
        if (icon) label.icon = icon;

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
