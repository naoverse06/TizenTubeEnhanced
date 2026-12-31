// SPDX-License-Identifier: GPL-3.0-only

import { t } from 'i18next';
import { requestYouTube } from '../youtube/innerTube.js';
import { videoCommand } from '../youtube/videoCard.js';
import { customizeMenu, isInlineQueueItem, readVideoMenu } from './videoMenuItems.js';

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

// Sample both lists without requesting a panel for every video in a long feed.
const MAX_PENDING_PER_LIST = 12;
const PANELS_PER_LIST_PER_OPEN = 2;
const pendingPanels = { video: new Set(), later: new Set() };
const loadingPanels = new Set();

// A video can supply a menu or just the parameters for loading it on long press.
// Only use cards YouTube has already delivered. Never request the viewer's playlists.
function rememberPanel(endpoint, watch) {
  const params = endpoint?.globalConfiguration?.params;
  if (endpoint?.identifier?.tag !== 'PAcontext_menu' || !params) return;
  if (loadingPanels.has(params)) return;
  const pending = watch.playlistId === 'WL' ? pendingPanels.later : pendingPanels.video;
  pending.add(params);
  if (pending.size > MAX_PENDING_PER_LIST) pending.delete(pending.values().next().value);
}

export function loadVideoMenuLabels() {
  for (const pending of Object.values(pendingPanels)) {
    for (const params of [...pending].slice(0, PANELS_PER_LIST_PER_OPEN)) {
      pending.delete(params);
      if (!loadingPanels.has(params)) loadPanelLabels(pending, params);
    }
  }
}

async function loadPanelLabels(pending, params) {
  loadingPanels.add(params);
  try {
    const response = await requestYouTube({ path: '/youtubei/v1/get_panel', payload: { panelId: 'PAcontext_menu', params } });
    const items = panelItems(response?.content?.engagementPanelSectionListRenderer);
    if (items?.length) {
      readVideoMenu(items);
      return;
    }
  } catch {
    // Retry on a later settings visit, behind any other available cards.
  } finally {
    loadingPanels.delete(params);
  }
  if (pending.size < MAX_PENDING_PER_LIST) pending.add(params);
}

export function addQueueToVideoMenus(items) {
  for (const [index, item] of items.entries()) {
    const command = longPressCommand(item);
    const watch = videoCommand(item)?.watchEndpoint;
    if (!command || !watch?.videoId) continue;
    const menu = command.showMenuCommand?.menu?.menuRenderer?.items;
    if (!Array.isArray(menu)) {
      rememberPanel(command.showEngagementPanelEndpoint, watch);
      continue;
    }
    if (menu.some(isInlineQueueItem)) continue;
    readVideoMenu(menu);

    // Keep the original free of queue actions even when adding a queued card again.
    const card = JSON.parse(JSON.stringify(item));
    const customAction = { action: 'ADD_TO_QUEUE', parameters: item };
    // Android TV skips menu items with a bare customAction.
    longPressCommand(card).showMenuCommand.menu.menuRenderer.items.push({ menuServiceItemRenderer: {
      text: { runs: [{ text: t('videoMenu.addToQueue') }] },
      serviceEndpoint: { clickTrackingParams: null, playlistEditEndpoint: { customAction } },
      trackingParams: null
    } });
    items[index] = card;
  }
}

export function videoMenuCommand(command) {
  const show = command.showMenuCommand;
  const renderer = show.menu?.menuRenderer;
  if (!Array.isArray(renderer?.items) || !renderer.items.some(isInlineQueueItem)) return command;
  const items = customizeMenu(renderer.items);
  if (items === renderer.items) return command;
  if (!items.length) {
    items.push({ menuNavigationItemRenderer: {
      text: { runs: [{ text: t('common.back') }] },
      navigationEndpoint: { signalAction: { signal: 'CLOSE_POPUP' } }
    } });
  }

  // A cached card can be opened again after a hidden action is restored.
  const menu = { ...show.menu, menuRenderer: { ...renderer, items } };
  return { ...command, showMenuCommand: { ...show, menu } };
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

function panelItems(panel) {
  if (panel?.header?.overlayPanelHeaderRenderer?.style !== 'OVERLAY_PANEL_HEADER_STYLE_VIDEO_THUMBNAIL') return;
  const items = panel?.content?.listViewModel?.listItems;
  if (Array.isArray(items)) return items;
}

export function updateVideoMenuPanel(panel) {
  const items = panelItems(panel);
  if (!items) return;
  const videoId = queueablePanelVideoId(items);
  if (!videoId) return;
  const matches = (menuVideos ?? panelVideos()).filter(item => videoCommand(item)?.watchEndpoint?.videoId === videoId);
  if (!matches.length) return;
  if (matches.length === 1) {
    items.push(panelAction(t('videoMenu.addToQueue'), { action: 'ADD_TO_QUEUE', parameters: matches[0] }));
  }
  // Identify the video before applying the viewer's choice to hide Play.
  const visible = customizeMenu(items);
  panel.content.listViewModel.listItems = visible.length ? visible : [panelAction(t('common.back'))];
}

function panelAction(title, customAction) {
  const commands = [{ signalAction: { signal: 'CLOSE_POPUP' } }];
  if (customAction) commands.push({ customAction });
  const onTap = { innertubeCommand: { commandExecutorCommand: { commands } } };
  return { listItemViewModel: {
    title: { content: title },
    rendererContext: { commandContext: { onTap } }
  } };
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
