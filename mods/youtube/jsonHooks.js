import { configRead } from '../config.js';
import { browseSurface } from './videoRows.js';
import { removePlayerAds, removeBrowseAds, removeShortsAds } from '../features/adblock.js';
import { updateBrowseContent, updateVideoLists } from '../features/videoLists.js';
import { filterAiChannels } from '../features/aiChannelFilter.js';
import { addTceSettingsEntry } from '../ui/settings/youtubeSettingsEntry.js';
import { updateVideoMenuPanel } from '../ui/videoMenu.js';
import { addSponsorBlockButtons } from '../ui/sponsorBlockButtons.js';
import { configureShortsButtons } from '../ui/shortsButtons.js';
import { addSidebarButton } from '../ui/sidebarModification.js';
import { updateGuide } from '../ui/customGuideAction.js';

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

  const surface = browseSurface(response);
  const sections = surface?.content?.sectionListRenderer;
  if (blockAds) removeBrowseAds(sections, response);
  if (!showSignInReminder && sections?.contents) {
    sections.contents = sections.contents.filter(item => !item?.feedNudgeRenderer);
  }
  // Filter server cards before menus and previews are built or the user's queue is inserted.
  if (response.contents || response.continuationContents || response.onResponseReceivedActions || response.videoDetails) {
    filterAiChannels(response);
  }
  updateBrowseContent(surface?.content);

  if (response.endscreen && configRead('enableHideEndScreenCards')) response.endscreen = null;
  if (Array.isArray(response.messages) && !configRead('enableYouThereRenderer')) {
    response.messages = response.messages.filter(message => !message?.youThereRenderer);
  }
  if (blockAds) removeShortsAds(response);
  if (response.title?.runs) addTceSettingsEntry(response);
  updateVideoMenuPanel(response.content?.engagementPanelSectionListRenderer);
  updateVideoLists(response, showSignInReminder);

  configureShortsButtons(response.overlay?.reelPlayerOverlayRenderer);

  const overlay = response.playerOverlays?.playerOverlayRenderer;
  if (Array.isArray(overlay?.timelyActionRenderers) && configRead('enablePatchingVideoPlayer')
      && configRead('hideSuperThanksButton')) {
    overlay.timelyActionRenderers = overlay.timelyActionRenderers.filter(item =>
      item?.timelyActionRenderer?.type !== 'TIMELY_ACTION_TYPE_SHOPPING');
  }
  addSponsorBlockButtons(overlay, response.transportControls?.transportControlsRenderer?.promotedActions);

  const channel = surface?.header?.channelHeaderRenderer;
  if (Array.isArray(channel?.buttons) && configRead('showChannelSidebarButton')) {
    addSidebarButton(channel, response.responseContext);
  }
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

function parsePageResponse() {
  const response = parseResponse.apply(this, arguments);
  updateGuide(response);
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

export function installResponseHooks() {
  // Only the page parser receives guide changes. Some TV clients keep a separate JSON.
  for (const key in window._yttv) {
    const clientJson = window._yttv[key]?.JSON;
    if (clientJson?.parse) clientJson.parse = parseResponse;
  }
  JSON.stringify = window.JSON.stringify = stringifyRequest;
  JSON.parse = window.JSON.parse = parsePageResponse;
}
