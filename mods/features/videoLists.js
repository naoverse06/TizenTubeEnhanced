import { t } from 'i18next';
import { configRead } from '../config.js';
import { tvServices } from '../youtube/innerTube.js';
import { videoCardId, videoCommand, videoImage } from '../youtube/videoCard.js';
import { addVideoMenu } from '../ui/videoMenu.js';
import { refreshComponent } from '../ui/refreshComponents.js';
import { isHome } from '../youtube/aiChannels.js';
import { holdEarlyBrowse } from '../youtube/uploaderLookup.js';
import { browseSurface, filterAppendedRows, filterItems, filterVideoRows } from '../youtube/videoRows.js';
import { removeRowAds } from './adblock.js';
import { updateBranding } from './deArrow.js';

export function filterStartupShorts() {
  if (!hideShortsOn('home')) return;

  // YouTube can start loading Home before the URL identifies the page.
  holdEarlyBrowse(response => {
    if (!response || !isHome(window.location?.hash)) return;
    const page = browseSurface(response)?.content ?? response.contents;
    filterShorts(page?.sectionListRenderer, 'contents');
    filterShorts(page?.gridRenderer, 'items');
  });

  if (!isHome(window.location?.hash)) return;
  const list = document.querySelector?.('ytlr-tv-surface-content-renderer ytlr-section-list-renderer')?.__instance;
  if (filterShorts(list?.props?.data, 'contents')) refreshComponent(list);
}

export function updateBrowseContent(content) {
  processShelves(content?.sectionListRenderer);
  if (content?.gridRenderer) updateGrid(content.gridRenderer, videoFilter());
  filterPlaylist(content?.twoColumnRenderer?.rightColumn?.playlistVideoListRenderer);
}

export function updateVideoLists(response, showSignInReminder) {
  const { contents, continuationContents } = response;
  updateBrowseContent(contents);
  processShelves(continuationContents?.sectionListContinuation);

  const moreVideos = continuationContents?.horizontalListContinuation;
  if (moreVideos?.items) updateRow(moreVideos, false, videoFilter());
  if (continuationContents?.gridContinuation) updateGrid(continuationContents.gridContinuation, videoFilter());
  filterPlaylist(continuationContents?.playlistVideoListContinuation);
  if (response.onResponseReceivedActions) {
    const keep = videoFilter();
    if (keep) filterAppendedRows(response.onResponseReceivedActions, keep);
  }

  const sections = contents?.tvBrowseRenderer?.content?.tvSecondaryNavRenderer?.sections;
  if (sections) updateSubscriptionTabs(sections);

  const related = contents?.singleColumnWatchNextResults?.pivot?.sectionListRenderer;
  if (related) updateRelatedVideos(related, showSignInReminder);
}

function updateSubscriptionTabs(sections) {
  for (const section of sections) {
    const tabs = section.tvSecondaryNavSectionRenderer?.tabs;
    if (!tabs) continue;

    if (configRead('sortSubscriptionsByAlphabet')) {
      tabs.sort((a, b) => {
        if (a.tabRenderer.selected && !b.tabRenderer.selected) return -1;
        if (b.tabRenderer.selected && !a.tabRenderer.selected) return 1;
        return a.tabRenderer.title.localeCompare(b.tabRenderer.title);
      });
    }

    for (const tab of tabs) {
      updateBrowseContent(tab.tabRenderer.content?.tvSurfaceContentRenderer?.content);
    }
  }
}

function updateRelatedVideos(related, showSignInReminder) {
  if (configRead('hideRelatedVideosPlayer')) {
    related.contents = [{}];
    related.continuations = [];
  }
  if (!showSignInReminder) related.contents = related.contents.filter(item => !item.alertWithActionsRenderer);
  // The first suggestions can arrive while the URL still points to the previous page.
  processShelves(related, 'related');

  const { videos, index } = window.queuedVideos;
  if (!videos.length) return;
  related.contents.unshift(queueShelf(videos, index));
}

function queueShelf(videos, index = -1) {
  const clearQueue = {
    tileRenderer: {
      contentType: 'TILE_CONTENT_TYPE_VIDEO',
      metadata: { tileMetadataRenderer: { title: { simpleText: t('player.queue.clear') } } },
      onSelectCommand: { customAction: { action: 'CLEAR_QUEUE' } },
      style: 'TILE_STYLE_YTLR_DEFAULT'
    }
  };
  const items = [clearQueue, ...videos];
  // Clear Queue occupies index zero, including when there is no current video.
  const selectedIndex = index + 1;
  return {
    shelfRenderer: {
      shelfHeaderRenderer: { title: { simpleText: t('player.queue.title') } },
      tvhtml5ShelfRendererType: 'TVHTML5_SHELF_RENDERER_TYPE_GRID',
      content: {
        horizontalListRenderer: { items, selectedIndex, visibleItemCount: 3 }
      }
    }
  };
}

function processShelves(sections, page) {
  if (!Array.isArray(sections?.contents)) return;
  page ??= currentPage();
  if (hideShortsOn(page)) filterShorts(sections, 'contents');
  const keep = hideWatchedOn(page) ? item => !isWatched(item) : undefined;
  for (const entry of sections.contents) {
    const shelf = entry?.shelfRenderer;
    if (!shelf) continue;

    const noZoom = configRead('disableEnlargingThumbnails');
    const shrink = configRead('enableShrinkingThumbnails');
    if (noZoom || shrink) {
      shelf.tvhtml5Style ??= {};
      const effects = shelf.tvhtml5Style.effects ??= {};
      if (noZoom) effects.enlarge = false;
      if (shrink) effects.shrink = true;
    }

    const row = shelf.content?.horizontalListRenderer;
    if (row?.items) updateRow(row, page !== 'related' && !isShort(entry), keep);
    updateGrid(shelf.content?.gridRenderer, keep);
  }
}

function isShort(item) {
  const tile = item?.tileRenderer;
  return item?.shelfRenderer?.tvhtml5ShelfRendererType === 'TVHTML5_SHELF_RENDERER_TYPE_SHORTS' ||
    tile?.tvhtml5ShelfRendererType === 'TVHTML5_TILE_RENDERER_TYPE_SHORTS' ||
    tile?.contentType === 'TILE_CONTENT_TYPE_SHORTS' ||
    !!tile?.onSelectCommand?.reelWatchEndpoint ||
    item?.lockupViewModel?.contentType === 'LOCKUP_CONTENT_TYPE_SHORT';
}

function hideShortsOn(page) {
  return configRead('hideShortsPages').includes(page);
}

function filterShorts(list, key) {
  let changed = false;
  filterVideoRows(list, key, item => {
    if (!isShort(item)) return true;
    changed = true;
    return false;
  });
  return changed;
}

function hideWatchedOn(page) {
  return configRead('enableHideWatchedVideos') && configRead('hideWatchedVideosPages').includes(page);
}

function videoFilter() {
  const page = currentPage();
  const hideShorts = hideShortsOn(page);
  const hideWatched = hideWatchedOn(page);
  if (!hideShorts && !hideWatched) return;
  return item => {
    if (hideShorts && isShort(item)) return false;
    if (hideWatched && isWatched(item)) return false;
    return true;
  };
}

function filterPlaylist(list) {
  if (!Array.isArray(list?.contents) || !configRead('enableHideWatchedVideos')) return;
  // A playlist URL contains the list ID, not the Library or More page that opened it.
  const pages = configRead('hideWatchedVideosPages');
  if (pages.includes('library') || pages.includes('more')) {
    filterItems(list, 'contents', item => !isWatched(item));
  }
}

function applyDeArrow(items) {
  if (configRead('enableDeArrow') !== true) return;
  for (const item of items) {
    if (isShort(item)) continue;
    const tile = item?.tileRenderer;
    const lockup = item?.lockupViewModel;
    if (tile) {
      const video = tile.contentType ? tile.contentType === 'TILE_CONTENT_TYPE_VIDEO' : tile.style === 'TILE_STYLE_YTLR_DEFAULT';
      if (!video) continue;
    } else if (lockup?.contentType !== 'LOCKUP_CONTENT_TYPE_VIDEO') continue;
    const id = (tile && videoCommand(item)?.watchEndpoint?.videoId) || videoCardId(item);
    if (typeof id === 'string' && /^[\w-]{11}$/.test(id)) updateBranding(item, id);
  }
}

function updateGrid(grid, keep) {
  if (!Array.isArray(grid?.items)) return;
  if (keep) filterItems(grid, 'items', keep);
  addVideoMenu(grid.items);
  applyDeArrow(grid.items);
}

function updateRow(row, showPreviews, keep) {
  if (keep) filterItems(row, 'items', keep);
  // Row-level ad removal also runs when player ad blocking is disabled.
  removeRowAds(row);
  useHighQualityThumbnails(row.items);
  addVideoMenu(row.items);
  if (showPreviews) addPreviews(row.items);
  applyDeArrow(row.items);
}

function canExpandPreviews() {
  if (configRead('enablePreviews') !== true) return false;
  // Additional rows look like Home shelves. Check again on focus before taking over the player.
  if (/^#\/watch(?:\?|$)/.test(window.location?.hash)) return false;
  // The defaults map can still say true after the viewer turns previews off.
  try {
    return tvServices()?.get('ClientSettingService')?.isEnabled('ENABLE_PREVIEWS_WITH_SOUND') === true;
  } catch {
    return false;
  }
}

function addPreviews(items) {
  for (const item of items) {
    const tile = item?.tileRenderer;
    if (!tile?.onSelectCommand?.watchEndpoint?.videoId || tile.onFocusCommand || isShort(item)) continue;
    if (tile.contentType && tile.contentType !== 'TILE_CONTENT_TYPE_VIDEO') continue;

    // YouTube reuses loaded rows. Read both settings on focus and keep our command out of cached JSON.
    let preview;
    Object.defineProperty(tile, 'onFocusCommand', {
      configurable: true,
      enumerable: false,
      get() {
        if (!canExpandPreviews()) return;
        return preview ??= previewCommand(this.onSelectCommand);
      },
      set(command) {
        Object.defineProperty(this, 'onFocusCommand', {
          value: command, writable: true, configurable: true, enumerable: true
        });
      }
    });
  }
}

function previewCommand(endpoint) {
  return {
    startInlinePlaybackCommand: {
      blockAdoption: true,
      caption: false,
      delayMs: 3000,
      durationMs: 40000,
      muted: false,
      restartPlaybackBeforeSeconds: 10,
      resumeVideo: true,
      playbackEndpoint: structuredClone(endpoint)
    }
  };
}

function useHighQualityThumbnails(items) {
  if (!configRead('enableHqThumbnails')) return;
  for (const item of items) {
    const tile = item?.tileRenderer;
    const lockup = item?.lockupViewModel;
    if (tile?.style !== 'TILE_STYLE_YTLR_DEFAULT' && lockup?.contentType !== 'LOCKUP_CONTENT_TYPE_VIDEO') continue;
    const videoId = tile ? videoCommand(item)?.watchEndpoint?.videoId : videoCardId(item);
    const image = videoImage(item);
    const source = tile ? image?.thumbnails?.[0]?.url : image?.sources?.[0]?.url;
    if (!videoId || !source) continue;

    const query = source.split('?')[1];
    const thumbnail = {
      url: `https://i.ytimg.com/vi/${videoId}/sddefault.jpg${query ? `?${query}` : ''}`,
      width: 640,
      height: 480
    };
    if (tile) image.thumbnails = [thumbnail];
    else image.sources = [thumbnail];
  }
}

function isWatched(item) {
  const overlays = item?.tileRenderer?.header?.tileHeaderRenderer?.thumbnailOverlays;
  if (!Array.isArray(overlays)) return false;
  const progress = overlays.find(overlay => overlay?.thumbnailOverlayResumePlaybackRenderer)
    ?.thumbnailOverlayResumePlaybackRenderer;
  if (!progress) return false;
  const percent = progress.percentDurationWatched || progress.startPercent || 0;
  return percent >= 100 || percent > configRead('hideWatchedVideosThreshold');
}

function currentPage() {
  const hash = window.location?.hash ?? '';
  if (isHome(hash)) return 'home';
  if (/^#\/search(?:[/?]|$)/.test(hash)) return 'search';
  if (/^#\/watch(?:\?|$)/.test(hash)) return 'related';
  return hash.match(/^#\/browse\?c=FE(?:topics_)?([^&]+)/)?.[1] ?? '';
}
