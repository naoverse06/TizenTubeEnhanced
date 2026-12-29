// SPDX-License-Identifier: GPL-3.0-only

// After a scroll the TV may keep stale or missing card.data. Prefer the ID of
// the thumbnail actually rendered, falling back to both the ID and original title.
export function updateVisibleTiles(id, previous, title, url) {
  if (!window.document || (!title && !url)) return;
  for (const card of document.querySelectorAll('ytlr-tile-renderer, yt-lockup-view-model')) {
    const lockup = card.tagName === 'YT-LOCKUP-VIEW-MODEL';
    const image = card.querySelector(lockup ? 'thumbnail image' : 'ytlr-tile-header-renderer ytlr-thumbnail-details');
    const shownId = image?.style.backgroundImage.match(/\/vi(?:_webp)?\/([\w-]{11})\//)?.[1];
    if ((shownId || card.data?.contentId) !== id) continue;
    const label = card.querySelector(lockup
      ? 'yt-lockup-metadata-view-model > yt-core-attributed-string'
      : 'ytlr-tile-metadata-renderer yt-formatted-string');
    if (title && label && (shownId || label.textContent === previous)) label.textContent = title;
    if (url && shownId) image.style.backgroundImage = 'url("' + url + '")';
  }
}
