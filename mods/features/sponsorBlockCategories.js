// SPDX-License-Identifier: GPL-3.0-only

// enabled and manual are independent defaults.
// Highlights mark a point in the video and are never automatic or manual skip categories.
export const skipCategories = [
    { id: 'sponsor', setting: 'enableSponsorBlockSponsor', enabled: true, manual: false },
    { id: 'intro', setting: 'enableSponsorBlockIntro', enabled: true, manual: true },
    { id: 'outro', setting: 'enableSponsorBlockOutro', enabled: true, manual: true },
    { id: 'interaction', setting: 'enableSponsorBlockInteraction', enabled: true, manual: false },
    { id: 'selfpromo', setting: 'enableSponsorBlockSelfPromo', enabled: true, manual: false },
    { id: 'preview', setting: 'enableSponsorBlockPreview', enabled: true, manual: false },
    { id: 'filler', setting: 'enableSponsorBlockFiller', enabled: false, manual: true },
    { id: 'music_offtopic', setting: 'enableSponsorBlockMusicOfftopic', enabled: true, manual: false }
];
