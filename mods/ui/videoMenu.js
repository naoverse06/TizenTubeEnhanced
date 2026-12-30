import { t } from 'i18next';
import { APP_NAME } from './appName.js';
import { buttonItem } from './components/buttons.js';
import { showModal, overlayPanelItemListRenderer } from './components/dialog.js';
import { showToast } from './components/toast.js';
import { findFeedbackToken, getFeedbackPanelTokens, sendFeedbackToken } from '../youtube/videoFeedback.js';
import { videoCardId, videoCommand, videoImage } from '../youtube/videoCard.js';
import { configRead } from '../config.js';
import { sendCommand } from '../youtube/sendCommand.js';

export function addVideoMenu(items) {
  if (!configRead('enableLongPress')) return;
  for (const item of items) {
    const tile = item?.tileRenderer;
    const video = item?.lockupViewModel;
    if (tile?.style !== 'TILE_STYLE_YTLR_DEFAULT' && video?.contentType !== 'LOCKUP_CONTENT_TYPE_VIDEO') continue;

    const commands = video?.rendererContext?.commandContext;
    const longPress = tile ? tile.onLongPressCommand : commands?.onLongPress?.innertubeCommand;
    const existingItems = longPress?.showMenuCommand?.menu?.menuRenderer?.items;
    if (Array.isArray(existingItems)) {
      // The queue needs a copy without its own menu entry.
      const copy = JSON.parse(JSON.stringify(item));
      existingItems.push(videoMenuAction(t('videoMenu.addToQueue'), 'ADD_TO_QUEUE', copy));
      restoreFeedbackMenuItems(item, existingItems);
      continue;
    }

    if (!tile?.metadata?.tileMetadataRenderer && !video?.metadata?.lockupMetadataViewModel) continue;
    if (!videoImage(item)?.[tile ? 'thumbnails' : 'sources']) continue;
    if (!videoCommand(item)?.watchEndpoint) continue;

    const menu = buildVideoMenu(JSON.parse(JSON.stringify(item)));
    if (!menu) continue;
    restoreFeedbackMenuItems(item, menu.showMenuCommand.menu.menuRenderer.items);
    if (tile) tile.onLongPressCommand = menu;
    else commands.onLongPress = { innertubeCommand: menu };
  }
}

// Android TV skips menu items with a bare customAction. Use the same endpoint as Add to Queue.
function videoMenuAction(text, action, parameters) {
  return serviceItem(text, {
    clickTrackingParams: null,
    playlistEditEndpoint: {
      customAction: { action, parameters }
    }
  });
}

function buildVideoMenu(item) {
  const tile = item.tileRenderer;
  const video = item.lockupViewModel;
  const metadata = tile?.metadata?.tileMetadataRenderer;
  const videoMetadata = video?.metadata?.lockupMetadataViewModel;
  const thumbnails = videoImage(item)[tile ? 'thumbnails' : 'sources'];
  const { watchEndpoint } = videoCommand(item);

  const subtitle = tile
    ? metadata?.lines?.[0]?.lineRenderer?.items?.[0]?.lineItemRenderer?.text
    : videoMetadata?.metadata?.contentMetadataViewModel?.metadataRows?.[0]?.metadataParts?.[0]?.text?.content;
  if (!subtitle) return;

  const videoId = videoCardId(item);
  if (!videoId) return;
  const title = metadata?.title?.simpleText || videoMetadata?.title?.content;
  const items = [
    navigationItem(t('videoMenu.play'), { clickTrackingParams: null, watchEndpoint }),
    watchLaterItem(videoId, watchEndpoint.playlistId === 'WL'),
    navigationItem(t('videoMenu.saveToPlaylist'), { clickTrackingParams: null, addToPlaylistEndpoint: { videoId } }),
    videoMenuAction(t('videoMenu.addToQueue'), 'ADD_TO_QUEUE', item),
    videoMenuAction(t('videoMenu.goToChannel'), 'GO_TO_CHANNEL', item)
  ];

  return {
    clickTrackingParams: null,
    showMenuCommand: {
      contentId: videoId,
      thumbnail: { thumbnails },
      title: { simpleText: title },
      subtitle: { simpleText: typeof subtitle === 'string' ? subtitle : subtitle.runs?.[0]?.text ?? subtitle.simpleText },
      menu: {
        menuRenderer: {
          items,
          trackingParams: null,
          accessibility: { accessibilityData: { label: t('videoMenu.videoOptions') } }
        }
      }
    }
  };
}

function watchLaterItem(videoId, remove) {
  const label = remove ? t('videoMenu.removeFromWatchLater') : t('videoMenu.saveToWatchLater');
  const action = remove
    ? { removedVideoId: videoId, action: 'ACTION_REMOVE_VIDEO_BY_VIDEO_ID' }
    : { addedVideoId: videoId, action: 'ACTION_ADD_VIDEO' };
  return serviceItem(label, {
    clickTrackingParams: null,
    commandMetadata: { webCommandMetadata: { sendPost: true, apiUrl: '/youtubei/v1/browse/edit_playlist' } },
    playlistEditEndpoint: { playlistId: 'WL', actions: [action] }
  });
}

function navigationItem(text, navigationEndpoint) {
  return { menuNavigationItemRenderer: { text: { runs: [{ text }] }, navigationEndpoint, trackingParams: null } };
}

function serviceItem(text, serviceEndpoint) {
  return { menuServiceItemRenderer: { text: { runs: [{ text }] }, serviceEndpoint, trackingParams: null } };
}

// Newer menus point to a panel. Its feedback tokens are only needed when a user selects an action.
function getFeedbackPanel(item) {
  const onLongPress = item?.tileRenderer
    ? item.tileRenderer.onLongPressCommand
    : item?.lockupViewModel?.rendererContext?.commandContext?.onLongPress;
  const endpoint = onLongPress?.showEngagementPanelEndpoint
    ?? onLongPress?.innertubeCommand?.showEngagementPanelEndpoint;
  if (endpoint?.identifier?.tag && endpoint?.globalConfiguration?.params) {
    return {
      panelId: endpoint.identifier.tag,
      params: endpoint.globalConfiguration.params
    };
  }
  return null;
}

function restoreFeedbackMenuItems(item, menuItems) {
  const panel = getFeedbackPanel(item);
  if (!panel || menuHasFeedbackItems(menuItems)) return;
  menuItems.push(
    videoMenuAction(t('videoMenu.notInterested'), 'NOT_INTERESTED', panel),
    videoMenuAction(t('videoMenu.dontRecommendChannel'), 'DONT_RECOMMEND_CHANNEL', panel)
  );
}

function menuHasFeedbackItems(menuItems) {
  // Only look at the endpoints of the menu items themselves, not their
  // parameters (which may embed a full copy of the video item).
  return menuItems?.some((menuItem) =>
    !!findFeedbackToken(menuItem?.menuServiceItemRenderer?.serviceEndpoint)
      || !!findFeedbackToken(menuItem?.menuNavigationItemRenderer?.navigationEndpoint));
}

// The feedback panel supplies token 0 for "Not interested" and token 1 for "Don't recommend channel".
export async function markFeedback(parameters, tokenIndex, showReasons) {
  try {
    const tokens = await getFeedbackPanelTokens(parameters.panelId, parameters.params);
    const token = tokens[tokenIndex];
    if (!token) {
      showToast(APP_NAME, t('toasts.feedbackUnavailable'));
      return;
    }

    const response = await sendFeedbackToken(token);
    if (!showReasons) return;

    const dismissal = response?.feedbackResponses?.[0]?.followUpDialog?.dismissalFollowUpRenderer;
    const reasons = dismissal?.reasons;
    if (!Array.isArray(reasons) || !reasons.length) return;

    const buttons = [];
    for (const entry of reasons) {
      const reason = entry?.dismissalReasonTextRenderer ?? entry;
      const title = extractText(reason?.text ?? reason?.title);
      const reasonToken = reason?.feedback?.feedbackEndpoint?.feedbackToken ?? reason?.token;
      if (!title || !reasonToken) continue;
      buttons.push(buttonItem({ title }, null, [
        { signalAction: { signal: 'POPUP_BACK' } },
        { customAction: { action: 'FEEDBACK_REASON', parameters: { token: reasonToken } } }
      ]));
    }
    if (!buttons.length) return;
    showModal(extractText(dismissal.dismissalReasonsPrompt), overlayPanelItemListRenderer(buttons), 'tt-feedback-reasons');
  } catch (err) {
    console.error('TizenTube: failed to mark feedback:', err);
  }
}

function extractText(text) {
  if (!text) return '';
  if (text.simpleText) return text.simpleText;
  if (text.content) return text.content;
  if (Array.isArray(text.runs)) return text.runs.map((run) => run?.text ?? '').join('');
  return String(text);
}

export function submitFeedbackReason(token) {
  sendFeedbackToken(token)
    .then(() => {
      sendCommand({ signalAction: { signal: 'POPUP_BACK' } });
      showToast(APP_NAME, t('toasts.feedbackSent'));
    })
    .catch(err => console.error('TizenTube: failed to send feedback:', err));
}
