import { fetchSegments } from './sponsorBlockApi.js';
import { SponsorBlockOverlay } from '../ui/sponsorBlockOverlay.js';
import { configChangeEmitter, configRead } from '../config.js';
import { skipCategories } from './sponsorBlockCategories.js';
import { showToast } from '../ui/components/toast.js';
import { t } from 'i18next';

const segmentNames = {
  sponsor: t('sponsorblock.segments.sponsor') || 'sponsored segment',
  intro: t('sponsorblock.segments.intro') || 'intro',
  outro: t('sponsorblock.segments.outro') || 'outro',
  interaction: t('sponsorblock.segments.interaction') || 'interaction reminder',
  selfpromo: t('sponsorblock.segments.selfpromo') || 'self-promotion',
  preview: t('sponsorblock.segments.preview') || 'recap or preview',
  filler: t('sponsorblock.segments.filler') || 'tangents',
  music_offtopic: t('sponsorblock.segments.music_offtopic') || 'non-music part',
  poi_highlight: t('sponsorblock.segments.poi_highlight') || 'highlight'
};

const skipEvents = ['play', 'pause', 'timeupdate', 'seeking', 'seeked'];
const categorySettings = new Map(skipCategories.map(({ id, setting }) => [id, setting]));
const SEGMENT_START_TOLERANCE_SECONDS = 0.3;
const REPEAT_SKIP_WINDOW_MS = 1000;
const END_BUFFER_SECONDS = 1;

class SponsorBlockHandler {
  video = null;
  active = true;

  attachVideoTimeout = null;
  nextSkipTimeout = null;
  lastPlaybackTime = null;
  overlay = null;
  scheduleSkipHandler = null;
  segments = null;
  skippedSegments = new Map();

  constructor(videoID) {
    this.videoID = videoID;
  }

  async init() {
    const segments = await fetchSegments(this.videoID);
    if (!this.active || !segments.length) return;

    this.segments = segments;

    this.scheduleSkipHandler = event => {
      this.overlay.updatePosition();
      this.scheduleSkip(event.type);
    };
    this.attachVideo();
  }

  attachVideo() {
    clearTimeout(this.attachVideoTimeout);
    this.attachVideoTimeout = null;

    this.video = document.querySelector('video');
    if (!this.video) {
      console.info(this.videoID, 'No video yet...');
      this.attachVideoTimeout = setTimeout(() => this.attachVideo(), 100);
      return;
    }

    this.overlay = new SponsorBlockOverlay(this.video, this.segments);
    for (const event of skipEvents) this.video.addEventListener(event, this.scheduleSkipHandler);
  }

  scheduleSkip(eventType) {
    clearTimeout(this.nextSkipTimeout);
    this.nextSkipTimeout = null;
    // A seek starts a new playback interval, even if it crosses a segment.
    if (!this.active || this.video.paused || this.video.seeking || eventType === 'seeking') {
      this.lastPlaybackTime = null;
      return;
    }

    const currentTime = this.video.currentTime;
    const next = this.nextSegment(currentTime, this.lastPlaybackTime);
    this.lastPlaybackTime = currentTime;
    if (!next) return;

    const delayMs = (next.segment[0] - currentTime) * 1000;
    if (delayMs <= 0) return this.skipSegment(next);
    this.nextSkipTimeout = setTimeout(() => this.skipSegment(next), delayMs);
  }

  nextSegment(currentTime, previousTime) {
    // A delayed timeupdate can overtake the timer even well after the segment starts.
    const earliest = Math.min(previousTime ?? currentTime, currentTime - SEGMENT_START_TOLERANCE_SECONDS);
    const upcoming = this.segments.filter(({ segment: [start, end] }) => start > earliest && end > currentTime);
    upcoming.sort((a, b) => a.segment[0] - b.segment[0]);
    return upcoming.find(segment => this.isAutomatic(segment.category));
  }

  isAutomatic(category) {
    // The viewer can change this category while a skip is already scheduled.
    const setting = categorySettings.get(category);
    return setting && configRead(setting) && !configRead('sponsorBlockManualSkips').includes(category);
  }

  skipSegment(segment) {
    if (!this.active || this.video.paused || this.video.seeking) return;
    const { category, UUID, segment: [start, end] } = segment;
    if (!this.isAutomatic(category)) return;

    const nearEnd = this.video.duration - end < END_BUFFER_SECONDS;
    const target = nearEnd ? end - END_BUFFER_SECONDS : end;
    if (this.video.currentTime < start || this.video.currentTime >= target) return;

    const name = segmentNames[category] || category;
    if (this.suppressRepeatedSkip(UUID, name)) return;

    console.info(this.videoID, 'Skipping', segment);
    if (configRead('enableSponsorBlockToasts')) {
      showToast('SponsorBlock', t('sponsorblock.toasts.skipping', { segment: name }));
    }

    // The player can ignore a seek. Let its next event confirm the new position.
    this.video.currentTime = target;
  }

  suppressRepeatedSkip(id, name) {
    const previous = this.skippedSegments.get(id);
    const now = Date.now();
    if (!previous) {
      this.skippedSegments.set(id, { count: 1, firstSkipMs: now, hasShownToast: false });
      return false;
    }

    // Repeated time updates must not extend the window after the first skip.
    previous.count++;
    if (now - previous.firstSkipMs >= REPEAT_SKIP_WINDOW_MS) return false;

    if (!previous.hasShownToast) {
      if (configRead('enableSponsorBlockToasts')) {
        showToast('SponsorBlock', t('sponsorblock.toasts.notSkipping', { segment: name, count: previous.count }));
      }
      previous.hasShownToast = true;
    }
    return true;
  }

  destroy() {
    console.info(this.videoID, 'Destroying');

    this.active = false;

    clearTimeout(this.nextSkipTimeout);
    clearTimeout(this.attachVideoTimeout);
    this.overlay?.destroy();
    if (this.video) {
      for (const event of skipEvents) this.video.removeEventListener(event, this.scheduleSkipHandler);
    }
    this.skippedSegments.clear();
  }
}

// Share the handler with the player buttons. On Chromium 38, consecutive
// hashchange events could initialize the same video twice with a local variable.
window.sponsorblock = null;

function updateSponsorBlock() {
  const videoID = configRead('enableSponsorBlock') ? location.hash.match(/[?&]v=([\w-]{11})(?:&|$)/)?.[1] : undefined;
  if (window.sponsorblock?.videoID === videoID) return;

  // Discard the previous handler on exit so a failed request can retry on the next visit.
  if (window.sponsorblock) {
    try {
      window.sponsorblock.destroy();
    } catch (err) {
      console.warn('window.sponsorblock.destroy() failed!', err);
    }
    window.sponsorblock = null;
  }

  if (!videoID) return;
  window.sponsorblock = new SponsorBlockHandler(videoID);
  window.sponsorblock.init();
}

window.addEventListener('hashchange', updateSponsorBlock);
configChangeEmitter.addEventListener('configChange', ({ detail }) => {
  if (detail.key === 'enableSponsorBlock') updateSponsorBlock();
});
updateSponsorBlock();
