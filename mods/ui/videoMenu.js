// SPDX-License-Identifier: GPL-3.0-only

import { t } from 'i18next';
import { videoCommand } from '../youtube/videoCard.js';

function longPressCommand(item) {
  const tile = item?.tileRenderer;
  if (tile?.style === 'TILE_STYLE_YTLR_DEFAULT') {
    if (tile.contentType && tile.contentType !== 'TILE_CONTENT_TYPE_VIDEO') return;
    return tile.onLongPressCommand;
  }
  const video = item?.lockupViewModel;
  if (video?.contentType === 'LOCKUP_CONTENT_TYPE_VIDEO') {
    const press = video.rendererContext?.commandContext?.onLongPress;
    return press?.innertubeCommand ?? press;
  }
}

function inlineMenu(item) {
  return longPressCommand(item)?.showMenuCommand?.menu?.menuRenderer?.items;
}

export function addQueueToVideoMenus(items) {
  for (const [index, item] of items.entries()) {
    const menu = inlineMenu(item);
    if (!Array.isArray(menu) || !videoCommand(item)?.watchEndpoint?.videoId) continue;
    if (menu.some(entry => {
      const endpoint = entry?.menuServiceItemRenderer?.serviceEndpoint;
      return endpoint?.playlistEditEndpoint?.customAction?.action === 'ADD_TO_QUEUE';
    })) continue;

    // Keep the original free of queue actions even when adding a queued card again.
    const card = JSON.parse(JSON.stringify(item));
    const customAction = { action: 'ADD_TO_QUEUE', parameters: item };
    // Android TV skips menu items with a bare customAction.
    inlineMenu(card).push({ menuServiceItemRenderer: {
      text: { runs: [{ text: t('videoMenu.addToQueue') }] },
      serviceEndpoint: { clickTrackingParams: null, playlistEditEndpoint: { customAction } },
      trackingParams: null
    } });
    items[index] = card;
  }
}

let menuVideos;

// A canceled response can arrive after another press of the same video.
// Keep the candidates from the press until the menu closes or is replaced.
export function trackVideoMenu(command) {
  const endpoint = command.showEngagementPanelEndpoint;
  if (endpoint?.identifier?.tag === 'PAcontext_menu') {
    menuVideos = panelVideos(endpoint);
  } else if (command.signalAction?.signal === 'CLOSE_POPUP') {
    menuVideos = undefined;
  }
}

function panelVideos(pressed) {
  const exact = [];
  const candidates = [];
  const seenData = new Set();
  const params = pressed?.globalConfiguration?.params;
  for (const card of document.querySelectorAll('ytlr-tile-renderer, yt-lockup-view-model')) {
    const data = card.__instance?.props?.data;
    // Repeated queue entries share card data. Different playlists can share just the video ID.
    if (!data || seenData.has(data)) continue;
    seenData.add(data);

    const item = card.tagName === 'YT-LOCKUP-VIEW-MODEL' ? { lockupViewModel: data } : { tileRenderer: data };
    const endpoint = longPressCommand(item)?.showEngagementPanelEndpoint;
    if (endpoint?.identifier?.tag !== 'PAcontext_menu') continue;
    if (endpoint === pressed) exact.push(item);
    else if (!params || endpoint.globalConfiguration?.params === params) candidates.push(item);
  }
  // Copied commands may share request parameters across different playlists.
  return exact.length ? exact : candidates;
}

export function addQueueToPanel(panel) {
  if (panel?.header?.overlayPanelHeaderRenderer?.style !== 'OVERLAY_PANEL_HEADER_STYLE_VIDEO_THUMBNAIL') return;
  const items = panel?.content?.listViewModel?.listItems;
  if (!Array.isArray(items)) return;

  const videoId = queueablePanelVideoId(items);
  if (!videoId) return;
  const matches = (menuVideos ?? panelVideos()).filter(item => videoCommand(item)?.watchEndpoint?.videoId === videoId);
  if (matches.length !== 1) return;

  const commands = [
    { signalAction: { signal: 'CLOSE_POPUP' } },
    { customAction: { action: 'ADD_TO_QUEUE', parameters: matches[0] } }
  ];
  const onTap = { innertubeCommand: { commandExecutorCommand: { commands } } };
  items.push({ listItemViewModel: {
    title: { content: t('videoMenu.addToQueue') },
    rendererContext: { commandContext: { onTap } }
  } });
}

function queueablePanelVideoId(items) {
  let videoId;
  for (const item of items) {
    const tap = item?.listItemViewModel?.rendererContext?.commandContext?.onTap?.innertubeCommand;
    const commands = tap?.commandExecutorCommand?.commands;
    if (!Array.isArray(commands)) continue;
    for (const command of commands) {
      if (command?.customAction?.action === 'ADD_TO_QUEUE') return;
      const id = command?.watchEndpoint?.videoId;
      if (id && videoId && id !== videoId) return;
      if (id) videoId = id;
    }
  }
  return videoId;
}
