import { configRead } from '../config.js';
import { removePlayerAds, removeBrowseAds, removeShortsAds, removePromotedActions } from '../features/adblock.js';
import { updateBrowseContent, updateVideoLists } from '../features/videoLists.js';
import { addTceSettingsEntry } from '../ui/settings/youtubeSettingsEntry.js';
import { addSponsorBlockButtons } from '../ui/sponsorBlockButtons.js';
import { addSidebarButton } from '../ui/sidebarModification.js';

const originalParse = JSON.parse;
const originalStringify = JSON.stringify;

function updateResponse(response) {
  const blockAds = configRead('enableAdBlock');
  const showSignInReminder = configRead('enableSigninReminder');

  if (blockAds) removePlayerAds(response);
  if (response.paidContentOverlay && !configRead('enablePaidPromotionOverlay')) {
    response.paidContentOverlay = null;
  }
  if (response.streamingData?.adaptiveFormats) selectVideoCodec(response.streamingData);

  const surface = response.contents?.tvBrowseRenderer?.content?.tvSurfaceContentRenderer;
  const sections = surface?.content?.sectionListRenderer;
  if (blockAds) removeBrowseAds(sections, response);
  if (!showSignInReminder && sections?.contents) {
    sections.contents = sections.contents.filter(item => !item?.feedNudgeRenderer);
  }
  updateBrowseContent(surface?.content);

  if (response.endscreen && configRead('enableHideEndScreenCards')) response.endscreen = null;
  if (Array.isArray(response.messages) && !configRead('enableYouThereRenderer')) {
    response.messages = response.messages.filter(message => !message?.youThereRenderer);
  }
  if (blockAds) removeShortsAds(response);
  if (response.title?.runs) addTceSettingsEntry(response);
  updateVideoLists(response, showSignInReminder);

  const shortsBar = response.overlay?.reelPlayerOverlayRenderer?.buttonBar?.reelActionBarViewModel;
  if (Array.isArray(shortsBar?.buttonViewModels) &&
      configRead('enablePatchingVideoPlayer') && !configRead('enableAIAskButton')) {
    shortsBar.buttonViewModels = shortsBar.buttonViewModels.filter(item => {
      const button = item?.reelActionBarButtonViewModel?.buttonViewModel?.buttonViewModel;
      return button?.onTap?.innertubeCommand?.showEngagementPanelEndpoint?.identifier?.tag !== 'PAyouchat';
    });
  }

  const overlay = response.playerOverlays?.playerOverlayRenderer;
  if (overlay) removePromotedActions(overlay);
  addSponsorBlockButtons(overlay, response.transportControls?.transportControlsRenderer?.promotedActions);

  const channel = surface?.header?.channelHeaderRenderer;
  if (channel?.buttons) addSidebarButton(channel, response.responseContext);
}

function selectVideoCodec(streamingData) {
  const preferredCodec = configRead('preferredVideoCodec');
  if (preferredCodec === 'any') return;

  const formats = streamingData.adaptiveFormats;
  if (formats.some(format => format.mimeType.includes(preferredCodec))) {
    streamingData.adaptiveFormats = formats.filter(format =>
      format.mimeType.startsWith('audio/') || format.mimeType.includes(preferredCodec)
    );
  }
}

function parseResponse() {
  const response = originalParse.apply(this, arguments);
  try {
    if (response != null) updateResponse(response);
  } catch (error) {
    // Unexpected renderer data must not prevent YouTube from receiving the parsed response.
    console.error('An error occurred while processing the JSON:', error);
  }
  return response;
}

function stringifyRequest(value, replacer, space) {
  if (value?.playbackContext?.contentPlaybackContext) {
    const copy = JSON.parse(originalStringify(value));
    const playback = copy.playbackContext.contentPlaybackContext;
    if (!playback.isInlinePlaybackNoAd) {
      playback.isInlinePlaybackNoAd = true;
      return originalStringify.call(this, copy, replacer, space);
    }
  }
  return originalStringify.call(this, value, replacer, space);
}

// Some clients keep their own JSON reference. The sidebar wraps the global parser later.
JSON.stringify = window.JSON.stringify = stringifyRequest;
JSON.parse = window.JSON.parse = parseResponse;
for (const key in window._yttv) {
  const clientJson = window._yttv[key]?.JSON;
  if (clientJson?.parse) clientJson.parse = parseResponse;
}
