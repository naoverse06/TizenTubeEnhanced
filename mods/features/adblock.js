import { filterItems } from '../youtube/videoRows.js';

/**
 * This is a minimal reimplementation of the following uBlock Origin rule:
 * https://github.com/uBlockOrigin/uAssets/blob/3497eebd440f4871830b9b45af0afc406c6eb593/filters/filters.txt#L116
 *
 * This in turn calls the following snippet:
 * https://github.com/gorhill/uBlock/blob/bfdc81e9e400f7b78b2abc97576c3d7bf3a11a0b/assets/resources/scriptlets.js#L365-L470
 */
export function removePlayerAds(response) {
  if (response.adPlacements) response.adPlacements = [];
  if (response.playerAds) response.playerAds = false;
  if (response.adSlots) response.adSlots = [];
}

export function removeBrowseAds(surfaceSections, { contents, continuationContents }) {
  removeSectionAds(surfaceSections);
  removeSectionAds(contents?.sectionListRenderer);
  removeSectionAds(continuationContents?.tvSurfaceContentContinuation?.content?.sectionListRenderer);
  removeSectionAds(continuationContents?.sectionListContinuation);
  removeRowAds(continuationContents?.horizontalListContinuation);
}

function removeSectionAds(sections) {
  if (!Array.isArray(sections?.contents)) return;
  filterItems(sections, 'contents', entry => !entry?.adSlotRenderer);
  for (const entry of sections.contents) {
    removeRowAds(entry?.shelfRenderer?.content?.horizontalListRenderer);
  }
}

export function removeRowAds(list) {
  filterItems(list, 'items', item => !item?.adSlotRenderer);
}

export function removeShortsAds(response) {
  if (!Array.isArray(response) && response?.entries) {
    response.entries = response.entries.filter(entry => !entry?.command?.reelWatchEndpoint?.adClientParams?.isAd);
  }
}

export function removePromotedActions(overlay) {
  const actions = overlay.timelyActionRenderers || [];
  overlay.timelyActionRenderers = actions.filter(({ timelyActionRenderer }) =>
    timelyActionRenderer.type !== 'TIMELY_ACTION_TYPE_SHOPPING' &&
    timelyActionRenderer.type !== 'TIMELY_ACTION_TYPE_NFL_WATERMARK'
  );
}
