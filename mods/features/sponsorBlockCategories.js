// SPDX-License-Identifier: GPL-3.0-only

// Highlights mark a point in the video and are never automatic or manual skip categories.
export const skipCategories = [
    { id: 'sponsor', setting: 'enableSponsorBlockSponsor' },
    { id: 'intro', setting: 'enableSponsorBlockIntro' },
    { id: 'outro', setting: 'enableSponsorBlockOutro' },
    { id: 'interaction', setting: 'enableSponsorBlockInteraction' },
    { id: 'selfpromo', setting: 'enableSponsorBlockSelfPromo' },
    { id: 'preview', setting: 'enableSponsorBlockPreview' },
    { id: 'filler', setting: 'enableSponsorBlockFiller' },
    { id: 'music_offtopic', setting: 'enableSponsorBlockMusicOfftopic' }
];
