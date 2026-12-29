// SPDX-License-Identifier: GPL-3.0-only

import { configRead } from '../config.js';

const branding = new Map();
const queue = [];
const MAX_REQUESTS = 6;
let active = 0;

async function getBranding(id) {
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller && setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch('https://sponsor.ajay.app/api/branding?videoID=' + id, {
      credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', signal: controller?.signal
    });
    if (response.ok) return await response.json();
    if (response.status === 404) return;
  } catch {
    // Keep YouTube's title and thumbnail and retry on the next visit.
  } finally {
    if (timer) clearTimeout(timer);
  }
  branding.delete(id);
}

async function loadNext() {
  if (active >= MAX_REQUESTS || !queue.length) return;
  active++;
  while (queue.length) {
    const { id, resolve } = queue.shift();
    if (configRead('enableDeArrow')) resolve(await getBranding(id));
    else {
      branding.delete(id);
      resolve();
    }
  }
  active--;
}

function preferred(entries) {
  // DeArrow ranks submissions, including votes to keep the original.
  const first = entries?.[0];
  if (!first?.original && (first?.locked === true || (Number.isFinite(first?.votes) && first.votes >= 0))) return first;
}

// After a scroll the TV may keep stale or missing card.data. Prefer the ID of
// the thumbnail actually rendered, falling back to both the ID and original title.
function updateVisibleTiles(id, previous, title, url) {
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

function replaceBranding(item, id, data) {
  if (!data || !configRead('enableDeArrow')) return;
  const tile = item.tileRenderer;
  const lockup = item.lockupViewModel;
  const submitted = preferred(data.titles)?.title;
  const title = typeof submitted === 'string' && submitted.trim();
  const text = tile?.metadata?.tileMetadataRenderer?.title || lockup?.metadata?.lockupMetadataViewModel?.title;
  const previous = tile ? text?.simpleText : text?.content;
  if (text && title) {
    if (tile) text.simpleText = title;
    else text.content = title;
  }

  const time = preferred(data.thumbnails)?.timestamp;
  const image = tile?.header?.tileHeaderRenderer?.thumbnail || lockup?.contentImage?.thumbnailViewModel?.image;
  let url;
  if (image && configRead('enableDeArrowThumbnails') && Number.isFinite(time) && time >= 0) {
    url = 'https://dearrow-thumb.ajay.app/api/v1/getThumbnail?videoID=' + id + '&time=' + time;
    image[tile ? 'thumbnails' : 'sources'] = [{ url, width: 1280, height: 720 }];
  }
  updateVisibleTiles(id, previous, title, url);
}

export function updateBranding(item, id) {
  let request = branding.get(id);
  if (!request) {
    if (branding.size >= 300) branding.delete(branding.keys().next().value);
    request = new Promise(resolve => queue.push({ id, resolve }));
    branding.set(id, request);
    loadNext();
  }
  request.then(data => replaceBranding(item, id, data)).catch(() => {});
}
