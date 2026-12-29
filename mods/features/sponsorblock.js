import sha256 from '../tiny-sha256.js';
import { configRead } from '../config.js';
import { skipCategories } from './sponsorBlockCategories.js';
import { showToast } from '../ui/ytUI.js';
import { t } from 'i18next';

// Copied from https://github.com/ajayyy/SponsorBlock/blob/da1a535de784540ee10166a75a3eb8537073838c/src/config.ts#L113-L134
const barTypes = {
  sponsor: {
    color: '#00d400',
    opacity: '0.7',
    name: t('sponsorblock.segments.sponsor') || 'sponsored segment'
  },
  intro: {
    color: '#00ffff',
    opacity: '0.7',
    name: t('sponsorblock.segments.intro') || 'intro'
  },
  outro: {
    color: '#0202ed',
    opacity: '0.7',
    name: t('sponsorblock.segments.outro') || 'outro'
  },
  interaction: {
    color: '#cc00ff',
    opacity: '0.7',
    name: t('sponsorblock.segments.interaction') || 'interaction reminder'
  },
  selfpromo: {
    color: '#ffff00',
    opacity: '0.7',
    name: t('sponsorblock.segments.selfpromo') || 'self-promotion'
  },
  preview: {
    color: '#008fd6',
    opacity: '0.7',
    name: t('sponsorblock.segments.preview') || 'recap or preview'
  },
  filler: {
    color: "#7300FF",
    opacity: "0.9",
    name: t('sponsorblock.segments.filler') || 'tangents'
  },
  music_offtopic: {
    color: '#ff9900',
    opacity: '0.7',
    name: t('sponsorblock.segments.music_offtopic') || 'non-music part'
  },
  poi_highlight: {
    color: '#9b044c',
    opacity: '0.7',
    name: t('sponsorblock.segments.poi_highlight') || 'highlight'
  }
};

const sponsorblockAPI = 'https://sponsor.ajay.app/api';
const requestedCategories = [...skipCategories.map(category => category.id), 'poi_highlight'];
const skipEvents = ['play', 'pause', 'timeupdate', 'seeking', 'seeked'];
const SEGMENT_START_TOLERANCE_SECONDS = 0.3;
const REPEAT_SKIP_WINDOW_MS = 1000;
const END_BUFFER_SECONDS = 1;

async function fetchSegments(videoID) {
  const videoHash = sha256(videoID).substring(0, 4);
  const categories = encodeURIComponent(JSON.stringify(requestedCategories));
  let results;
  try {
    const response = await fetch(`${sponsorblockAPI}/skipSegments/${videoHash}?categories=${categories}`);
    if (!response.ok) return [];
    results = await response.json();
  } catch {
    // Playback can continue without segments when offline or given invalid JSON.
    return [];
  }

  if (!Array.isArray(results)) return [];
  const match = results.find(video => video?.videoID === videoID);
  return Array.isArray(match?.segments) ? match.segments.filter(isValidSegment) : [];
}

function isValidSegment(item) {
  if (!Array.isArray(item?.segment) || !requestedCategories.includes(item.category)) return false;
  const [start, end] = item.segment;
  // A highlight can mark a single instant.
  return Number.isFinite(start) && start >= 0 && Number.isFinite(end) && end >= start;
}

class SponsorBlockHandler {
  video = null;
  active = true;

  attachVideoTimeout = null;
  nextSkipTimeout = null;
  lastPlaybackTime = null;
  sliderInterval = null;

  observer = null;
  scheduleSkipHandler = null;
  durationChangeHandler = null;
  segments = null;
  skippableCategories = [];
  manualSkippableCategories = [];
  skippedSegments = new Map();

  constructor(videoID) {
    this.videoID = videoID;
  }

  async init() {
    const segments = await fetchSegments(this.videoID);
    if (!this.active || !segments.length) return;

    this.segments = segments;
    this.manualSkippableCategories = configRead('sponsorBlockManualSkips');
    this.skippableCategories = skipCategories
      .filter(category => configRead(category.setting))
      .map(category => category.id);

    this.scheduleSkipHandler = event => {
      const slider = document.querySelector('div[idomkey="slider"]');
      const sliderRect = slider?.getBoundingClientRect();
      const isOldUI = !document.querySelector('div[idomkey="Metadata-Section"]');
      if (isOldUI && sliderRect && this.segmentsoverlay) {
        this.segmentsoverlay.style.setProperty('top', `${sliderRect.top}px`, 'important');
      }
      this.scheduleSkip(event.type);
    };
    this.durationChangeHandler = () => this.buildOverlay();

    this.attachVideo();
    this.buildOverlay();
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

    console.info(this.videoID, 'Video found, binding...');

    for (const event of skipEvents) this.video.addEventListener(event, this.scheduleSkipHandler);
    this.video.addEventListener('durationchange', this.durationChangeHandler);
  }

  buildOverlay() {
    if (!this.active) return;
    if (this.segmentsoverlay) {
      console.info('Overlay already built');
      return;
    }

    if (!this.video || !this.video.duration) {
      console.info('No video duration yet');
      return;
    }

    const videoDuration = this.video.duration;
    const slider = document.querySelector('div[idomkey="slider"]');
    if (!slider) return setTimeout(() => this.buildOverlay(), 100);

    this.segmentsoverlay = document.createElement('div');

    this.segmentsoverlay.classList.add('ytLrProgressBarSlider', 'ytLrProgressBarSliderRectangularProgressBar');
    this.segmentsoverlay.style.setProperty('z-index', '10', 'important');
    this.segmentsoverlay.style.setProperty('background-color', 'rgba(0, 0, 0, 0)', 'important');
    this.segmentsoverlay.style.setProperty('width', '72rem', 'important');
    this.segmentsoverlay.style.setProperty('left', '4rem', 'important');
    const sliderRect = slider.getBoundingClientRect();
    if (!slider.classList.contains('ytLrProgressBarSlider')) {
      for (let i = 0; i < slider.classList.length; i++) {
        this.segmentsoverlay.classList.add(slider.classList[i]);
      }
      this.segmentsoverlay.style.setProperty('height', `${sliderRect.height}px`, 'important');
      this.segmentsoverlay.style.setProperty('bottom', `${sliderRect.bottom - sliderRect.top}px`, 'important');      
    }
    this.segments.forEach((segment) => {
      const [start, end] = segment.segment;
      const barType = barTypes[segment.category] || {
        color: 'blue',
        opacity: 0.7
      };

      const leftPercent = videoDuration ? (100.0 * start) / videoDuration : 0;
      const widthPercent = videoDuration ? (100.0 * (end - start)) / videoDuration : 0;

      const elm = document.createElement('div');
      elm.style.setProperty('background-color', barType.color, 'important');
      elm.style.setProperty('opacity', barType.opacity, 'important');
      elm.style.setProperty('height', '100%', 'important');
      elm.style.setProperty('width', `${segment.category === 'poi_highlight' ? 1 : widthPercent}%`, 'important');
      elm.style.setProperty('left', `${leftPercent}%`, 'important');
      elm.style.setProperty('position', 'absolute', 'important');
      console.info('Generated element', elm, 'from', segment);
      this.segmentsoverlay.appendChild(elm);
    });

    this.observer = new MutationObserver((mutations) => {
      mutations.forEach((m) => {
        if (m.removedNodes) {
          for (const node of m.removedNodes) {
            if (node === this.segmentsoverlay) {
              console.info('bringing back segments overlay');
              this.slider.appendChild(this.segmentsoverlay);
            }
          }
        }

        if (document.querySelector('ytlr-progress-bar').getAttribute('hybridnavfocusable') === 'false') {
          this.segmentsoverlay.style.setProperty('display', 'none', 'important');
        } else {
          this.segmentsoverlay.style.setProperty('display', 'block', 'important');
        }
      });
    });

    this.sliderInterval = setInterval(() => {
      this.slider = document.querySelector('ytlr-redux-connect-ytlr-progress-bar');
      if (this.slider) {
        clearInterval(this.sliderInterval);
        this.sliderInterval = null;
        this.observer.observe(this.slider, {
          childList: true,
          subtree: true
        });
        this.slider.appendChild(this.segmentsoverlay);
      }
    }, 500);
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
    return this.skippableCategories.includes(category) && !this.manualSkippableCategories.includes(category);
  }

  skipSegment(segment) {
    if (!this.active || this.video.paused || this.video.seeking) return;
    const { category, UUID, segment: [start, end] } = segment;
    if (!this.isAutomatic(category)) return;

    const nearEnd = this.video.duration - end < END_BUFFER_SECONDS;
    const target = nearEnd ? end - END_BUFFER_SECONDS : end;
    if (this.video.currentTime < start || this.video.currentTime >= target) return;

    const name = barTypes[category]?.name || category;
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

    if (this.nextSkipTimeout) {
      clearTimeout(this.nextSkipTimeout);
      this.nextSkipTimeout = null;
    }

    if (this.attachVideoTimeout) {
      clearTimeout(this.attachVideoTimeout);
      this.attachVideoTimeout = null;
    }

    if (this.sliderInterval) {
      clearInterval(this.sliderInterval);
      this.sliderInterval = null;
    }

    if (this.observer) {
      this.observer.disconnect();
      this.observer = null;
    }

    if (this.segmentsoverlay) {
      this.segmentsoverlay.remove();
      this.segmentsoverlay = null;
    }

    if (this.video) {
      for (const event of skipEvents) this.video.removeEventListener(event, this.scheduleSkipHandler);
      this.video.removeEventListener(
        'durationchange',
        this.durationChangeHandler
      );
    }

    this.skippedSegments.clear();
  }
}

// Share the handler with the player buttons. On Chromium 38, consecutive
// hashchange events could initialize the same video twice with a local variable.
window.sponsorblock = null;

window.addEventListener('hashchange', () => {
  const videoID = location.hash.match(/[?&]v=([\w-]{11})(?:&|$)/)?.[1];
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

  if (!videoID || !configRead('enableSponsorBlock')) return;
  window.sponsorblock = new SponsorBlockHandler(videoID);
  window.sponsorblock.init();
});
