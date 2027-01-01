import { fetchSegments } from './sponsorBlockApi.js';
import { SponsorBlockOverlay } from '../ui/sponsorBlockOverlay.js';
import { configChangeEmitter, configRead } from '../config.js';
import { skipCategories } from './sponsorBlockCategories.js';
import { showToast } from '../ui/components/toast.js';
import { t } from 'i18next';

const skipEvents = ['play', 'pause', 'timeupdate', 'seeking', 'seeked', 'emptied'];
const categorySettings = new Map(skipCategories.map(({ id, setting }) => [id, setting]));
const SEGMENT_TOLERANCE_SECONDS = 0.3;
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
  skipOrder = [];
  skipAttempts = new Map();
  pendingSeek = null;

  constructor(videoID) {
    this.videoID = videoID;
  }

  async init() {
    const segments = await fetchSegments(this.videoID);
    if (!this.active || !segments.length) return;

    this.segments = segments;
    this.skipOrder = [...segments].sort((a, b) => a.segment[0] - b.segment[0]);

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

    // Reloading the same video can cancel a seek without firing seeked.
    if (eventType === 'emptied') {
      this.pendingSeek = null;
      this.lastPlaybackTime = null;
      return;
    }

    // Cobalt clears seeking before timeupdate. Remember where the seek landed,
    // but wait for seeked before confirming a skip or starting the next one.
    let landedAt;
    if (eventType === 'seeking' || this.video.seeking) {
      this.pendingSeek ??= {};
      // A second seek replaces the automatic one, even if it ends near the target.
      if (eventType === 'seeking') {
        if (this.pendingSeek.started) this.pendingSeek.skip = null;
        this.pendingSeek.started = true;
      }
      this.pendingSeek.landing = undefined;
    } else if (eventType === 'timeupdate' && this.pendingSeek) {
      this.pendingSeek.landing ??= this.readLanding();
    } else if (eventType === 'seeked') {
      landedAt = this.finishSeek();
    }

    if (!this.active || this.video.paused || this.pendingSeek) {
      this.lastPlaybackTime = null;
      return;
    }

    const currentTime = this.video.currentTime;
    const next = this.nextSegment(currentTime, landedAt);
    this.lastPlaybackTime = currentTime;
    if (!next) return;

    const delayMs = (next.segment[0] - currentTime) * 1000;
    if (delayMs <= 0) return this.skipSegment(next);
    this.nextSkipTimeout = setTimeout(() => this.skipSegment(next), delayMs);
  }

  nextSegment(currentTime, landedAt = currentTime) {
    // Playback can advance between timeupdate and seeked. Use the landing time
    // for the start boundary, but never jump back to a segment that has ended.
    const earliest = Math.min(this.lastPlaybackTime ?? currentTime, landedAt - SEGMENT_TOLERANCE_SECONDS);
    return this.skipOrder.find(({ segment: [start, end], category }) =>
      start > earliest && end > currentTime && this.isAutomatic(category));
  }

  // Seek once across overlaps. Waiting for an intermediate seeked event can miss the next start.
  skipEnd([start, end]) {
    for (const { segment: [from, to], category } of this.skipOrder) {
      if (from >= end) break;
      if (from >= start && to > end && this.isAutomatic(category)) end = to;
    }
    return end;
  }

  isAutomatic(category) {
    // The viewer can change this category while a skip is already scheduled.
    const setting = categorySettings.get(category);
    return setting && configRead(setting) && !configRead('sponsorBlockManualSkips').includes(category);
  }

  skipSegment(segment) {
    if (!this.active || this.video.paused || this.video.seeking) return;
    const { category, UUID, segment: [start] } = segment;
    if (!this.isAutomatic(category)) return;

    const end = this.skipEnd(segment.segment);
    const nearEnd = this.video.duration - end < END_BUFFER_SECONDS;
    const target = nearEnd ? end - END_BUFFER_SECONDS : end;
    if (this.video.currentTime < start || this.video.currentTime >= target) return;

    const name = t(`sponsorblock.segments.${category}`);
    const previous = this.skipAttempts.get(UUID);
    const now = Date.now();
    if (previous && now - previous.startedAt < REPEAT_SKIP_WINDOW_MS) {
      if (previous.completed && !previous.warned && configRead('enableSponsorBlockToasts')) {
        showToast('SponsorBlock', t('sponsorblock.toasts.notSkipping', { segment: name, count: previous.count }));
        previous.warned = true;
      }
      return;
    }

    console.info(this.videoID, 'Skipping', segment);
    const attempt = { startedAt: now, count: previous?.count ?? 0, completed: false, warned: false };
    this.skipAttempts.set(UUID, attempt);
    this.pendingSeek = { skip: { attempt, name, target } };
    this.video.currentTime = target;
    if (!this.video.seeking) this.finishSeek();
  }

  readLanding() {
    const position = this.video.currentTime;
    const { skip } = this.pendingSeek;
    if (!skip) return { position };

    // Playback can advance before Cobalt delivers even the first timeupdate.
    // Only allow progress possible by that first observation, not the later seeked.
    const elapsed = Math.max(0, Date.now() - skip.attempt.startedAt) / 1000;
    const progress = elapsed * (this.video.playbackRate ?? 1);
    const offset = position - skip.target;
    if (offset >= 0 && offset <= SEGMENT_TOLERANCE_SECONDS + progress) {
      return { position: skip.target, skip };
    }
    return { position };
  }

  finishSeek() {
    if (!this.pendingSeek) return;
    const { position, skip } = this.pendingSeek.landing ?? this.readLanding();
    this.pendingSeek = null;
    if (skip) this.confirmSkip(skip);
    return position;
  }

  confirmSkip({ attempt, name }) {
    attempt.completed = true;
    attempt.count++;
    if (configRead('enableSponsorBlockToasts')) {
      showToast('SponsorBlock', t('sponsorblock.toasts.skipping', { segment: name }));
    }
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
    this.pendingSeek = null;
    this.skipAttempts.clear();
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
