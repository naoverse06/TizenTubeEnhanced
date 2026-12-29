import { t } from 'i18next';
import { configRead } from '../config.js';
import { videoCardId, videoCommand, videoImage } from '../youtube/videoCard.js';
import { addVideoMenu } from '../ui/videoMenu.js';
import { filterAppendedRows, filterItems } from '../youtube/videoRows.js';
import { removeRowAds } from './adblock.js';
import { updateBranding } from './deArrow.js';

export function updateBrowseContent(content) {
  processShelves(content?.sectionListRenderer);
  updateGrid(content?.gridRenderer);
}

export function updateVideoLists(response, showSignInReminder) {
  const { contents, continuationContents } = response;
  updateBrowseContent(contents);
  processShelves(continuationContents?.sectionListContinuation);

  const moreVideos = continuationContents?.horizontalListContinuation;
  if (moreVideos?.items) updateRow(moreVideos, false);
  updateGrid(continuationContents?.gridContinuation);
  if (!configRead('enableShorts')) filterAppendedRows(response.onResponseReceivedActions, item => !isShort(item));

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
  processShelves(related, false);

  const { videos, lastVideoId } = window.queuedVideos;
  if (!videos.length) return;
  related.contents.unshift(queueShelf(videos, lastVideoId));
}

function queueShelf(videos, lastVideoId) {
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
  const selectedIndex = lastVideoId ? videos.findIndex(item => videoCardId(item) === lastVideoId) + 1 : 0;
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

function processShelves(sections, showPreviews = true) {
  if (!Array.isArray(sections?.contents)) return;
  filterShorts(sections, 'contents');
  for (const entry of sections.contents) {
    const shelf = entry?.shelfRenderer;
    if (!shelf) continue;

    if (!shelf.tvhtml5Style) shelf.tvhtml5Style = { effects: {} };
    if (configRead('disableEnlargingThumbnails')) shelf.tvhtml5Style.effects.enlarge = false;
    if (configRead('enableShrinkingThumbnails')) shelf.tvhtml5Style.effects.shrink = true;

    const row = shelf.content?.horizontalListRenderer;
    if (row?.items) updateRow(row, showPreviews);
    updateGrid(shelf.content?.gridRenderer);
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

function filterShorts(list, key = 'items') {
  if (!configRead('enableShorts')) filterItems(list, key, item => !isShort(item));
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

function updateGrid(grid) {
  if (!Array.isArray(grid?.items)) return;
  filterShorts(grid);
  addVideoMenu(grid.items);
  applyDeArrow(grid.items);
}

function updateRow(row, showPreviews) {
  filterShorts(row);
  // Row-level ad removal also runs when player ad blocking is disabled.
  removeRowAds(row);
  useHighQualityThumbnails(row.items);
  addVideoMenu(row.items);
  if (showPreviews) addPreviews(row.items);
  filterWatchedVideos(row);
  applyDeArrow(row.items);
}

function addPreviews(items) {
  if (!configRead('enablePreviews')) return;
  for (const item of items) {
    if (item?.tileRenderer?.onSelectCommand) {
      const watchEndpoint = item.tileRenderer.onSelectCommand;
      const copiedEndpoint = JSON.parse(JSON.stringify(watchEndpoint));
      if (item.tileRenderer?.onFocusCommand?.playbackEndpoint) continue;
      if (item.tileRenderer?.onFocusCommand?.commandExecutorCommand) continue;
      item.tileRenderer.onFocusCommand = {
        startInlinePlaybackCommand: {
          blockAdoption: true,
          caption: false,
          delayMs: 3000,
          durationMs: 40000,
          muted: false,
          restartPlaybackBeforeSeconds: 10,
          resumeVideo: true,
          playbackEndpoint: copiedEndpoint
        }
      };
    }
  }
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

function filterWatchedVideos(row) {
  if (!configRead('enableHideWatchedVideos')) return;
  filterItems(row, 'items', item => {
    if (!item?.tileRenderer) return true;
    const overlays = item.tileRenderer.header?.tileHeaderRenderer?.thumbnailOverlays;
    const progressBar = overlays?.find(overlay =>
      overlay.thumbnailOverlayResumePlaybackRenderer
    )?.thumbnailOverlayResumePlaybackRenderer;
    if (!progressBar) return true;

    const pages = configRead('hideWatchedVideosPages');
    if (!pages.length || !pages.includes(currentPage())) return true;
    const percentWatched = progressBar.percentDurationWatched || progressBar.startPercent || 0;
    return percentWatched <= configRead('hideWatchedVideosThreshold');
  });
}

function currentPage() {
  const hash = location.hash.substring(1);
  if (hash === '/') return 'home';
  if (hash.startsWith('/search')) return 'search';
  return hash.split('?')[1]?.split('&')[0]?.split('=')[1]?.replace('FE', '')?.replace('topics_', '') ?? '';
}
