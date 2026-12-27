import { t } from 'i18next';
import { configRead } from '../config.js';
import { ShelfRenderer, TileRenderer } from '../ui/ytUI.js';
import { addVideoMenu } from '../ui/videoMenu.js';

export function updateBrowseContent(content) {
  if (content?.sectionListRenderer?.contents) processShelves(content.sectionListRenderer.contents);
  if (content?.gridRenderer?.items) addVideoMenu(content.gridRenderer.items);
}

export function updateVideoLists(response, showSignInReminder) {
  const { contents, continuationContents } = response;
  if (contents?.sectionListRenderer?.contents) processShelves(contents.sectionListRenderer.contents);
  const moreSections = continuationContents?.sectionListContinuation?.contents;
  if (moreSections) processShelves(moreSections);

  const moreVideos = continuationContents?.horizontalListContinuation;
  if (moreVideos?.items) updateRow(moreVideos, false);
  const moreTiles = continuationContents?.gridContinuation?.items;
  if (moreTiles) addVideoMenu(moreTiles);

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
  processShelves(related.contents, false);

  const { videos, lastVideoId } = window.queuedVideos;
  if (!videos.length) return;
  const queue = videos.slice();
  queue.unshift(TileRenderer(t('player.queue.clear'), { customAction: { action: 'CLEAR_QUEUE' } }));
  const selected = queue.findIndex(video => video.contentId === lastVideoId);
  related.contents.unshift(ShelfRenderer(t('player.queue.title'), queue, Math.max(0, selected)));
}

function processShelves(shelves, showPreviews = true) {
  for (const entry of shelves) {
    const shelf = entry.shelfRenderer;
    if (!shelf) continue;

    if (!shelf.tvhtml5Style) shelf.tvhtml5Style = { effects: {} };
    if (configRead('disableEnlargingThumbnails')) shelf.tvhtml5Style.effects.enlarge = false;
    if (configRead('enableShrinkingThumbnails')) shelf.tvhtml5Style.effects.shrink = true;

    const row = shelf.content?.horizontalListRenderer;
    if (!row?.items) continue;
    updateRow(row, showPreviews);

    if (configRead('enableShorts')) continue;
    if (shelf.tvhtml5ShelfRendererType === 'TVHTML5_SHELF_RENDERER_TYPE_SHORTS') {
      shelves.splice(shelves.indexOf(entry), 1);
      continue;
    }
    row.items = row.items.filter(item =>
      item.tileRenderer?.tvhtml5ShelfRendererType !== 'TVHTML5_TILE_RENDERER_TYPE_SHORTS' &&
      item.lockupViewModel?.contentType !== 'LOCKUP_CONTENT_TYPE_SHORT' &&
      !item.tileRenderer?.onSelectCommand?.reelWatchEndpoint
    );
  }
}

function updateRow(row, showPreviews) {
  applyDeArrow(row.items);
  useHighQualityThumbnails(row.items);
  addVideoMenu(row.items);
  if (showPreviews) addPreviews(row.items);
  row.items = filterWatchedVideos(row.items);
}

function addPreviews(items) {
  if (!configRead('enablePreviews')) return;
  for (const item of items) {
    if (item.tileRenderer) {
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

// This list-level ad removal also runs when player ad blocking is disabled.
function applyDeArrow(items) {
  for (const item of items) {
    if (item.adSlotRenderer) {
      const index = items.indexOf(item);
      items.splice(index, 1);
      continue;
    }
    if (!item.tileRenderer && item.lockupViewModel) continue;
    // Preserve the existing DeArrow guard. Changing it would enable external branding requests.
    if (!item?.lockupViewModel?.contentType !== 'LOCKUP_CONTENT_TYPE_VIDEO') continue;
    if (configRead('enableDeArrow')) {
      const videoID = item.tileRenderer.contentId || item.lockupViewModel.contentId;
      fetch(`https://sponsor.ajay.app/api/branding?videoID=${videoID}`).then(res => res.json()).then(data => {
        if (data.titles.length > 0) {
          const mostVoted = data.titles.reduce((max, title) => max.votes > title.votes ? max : title);
          item.tileRenderer ?
            item.tileRenderer.metadata.tileMetadataRenderer.title.simpleText = mostVoted.title
            : item.lockupViewModel.metadata.lockupMetadataViewModel.title.content = mostVoted.title;
        }

        if (data.thumbnails.length > 0 && configRead('enableDeArrowThumbnails')) {
          const mostVotedThumbnail = data.thumbnails.reduce((max, thumbnail) => max.votes > thumbnail.votes ? max : thumbnail);
          if (mostVotedThumbnail.timestamp) {
            item.tileRenderer ?
              item.tileRenderer.header.tileHeaderRenderer.thumbnail.thumbnails = [
                {
                  url: `https://dearrow-thumb.ajay.app/api/v1/getThumbnail?videoID=${videoID}&time=${mostVotedThumbnail.timestamp}`,
                  width: 1280,
                  height: 640
                }
              ] : item.lockupViewModel.contentImage.thumbnailViewModel.image.sources = [
                {
                  url: `https://dearrow-thumb.ajay.app/api/v1/getThumbnail?videoID=${videoID}&time=${mostVotedThumbnail.timestamp}`,
                  width: 1280,
                  height: 640
                }
              ]
          }
        }
      }).catch(() => { });
    }
  }
}

function useHighQualityThumbnails(items) {
  for (const { tileRenderer: tile, lockupViewModel: lockup } of items) {
    if (tile?.style !== 'TILE_STYLE_YTLR_DEFAULT' && lockup?.contentType !== 'LOCKUP_CONTENT_TYPE_VIDEO') continue;
    if (!configRead('enableHqThumbnails')) continue;

    const videoId = tile ? tile.onSelectCommand?.watchEndpoint?.videoId : lockup.contentId;
    const image = tile ? tile.header?.tileHeaderRenderer?.thumbnail : lockup.contentImage?.thumbnailViewModel?.image;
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

function filterWatchedVideos(items) {
  return items.filter(item => {
    if (!item.tileRenderer) return true;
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
