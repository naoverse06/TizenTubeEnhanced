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
const SEGMENT_START_TOLERANCE_SECONDS = 0.3;
const REPEAT_SKIP_WINDOW_MS = 1000;
const END_BUFFER_SECONDS = 1;

class SponsorBlockHandler {
  video = null;
  active = true;

  attachVideoTimeout = null;
  nextSkipTimeout = null;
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
    const videoHash = sha256(this.videoID).substring(0, 4);
    const categories = encodeURIComponent(JSON.stringify(requestedCategories));
    const response = await fetch(`${sponsorblockAPI}/skipSegments/${videoHash}?categories=${categories}`);
    const results = await response.json();
    const result = results.find(video => video.videoID === this.videoID);
    console.info(this.videoID, 'Got it:', result);

    if (!result || !result.segments || !result.segments.length) {
      console.info(this.videoID, 'No segments found.');
      return;
    }

    this.segments = result.segments;
    this.manualSkippableCategories = configRead('sponsorBlockManualSkips');
    this.skippableCategories = skipCategories
      .filter(category => configRead(category.setting))
      .map(category => category.id);

    this.scheduleSkipHandler = () => {
      const slider = document.querySelector('div[idomkey="slider"]');
      const sliderRect = slider?.getBoundingClientRect();
      const isOldUI = !document.querySelector('div[idomkey="Metadata-Section"]');
      if (isOldUI && sliderRect) {
        this.segmentsoverlay.style.setProperty('top', `${sliderRect.top}px`, 'important');
      }
      this.scheduleSkip();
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

    this.video.addEventListener('play', this.scheduleSkipHandler);
    this.video.addEventListener('pause', this.scheduleSkipHandler);
    this.video.addEventListener('timeupdate', this.scheduleSkipHandler);
    this.video.addEventListener('durationchange', this.durationChangeHandler);
  }

  buildOverlay() {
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

  scheduleSkip() {
    clearTimeout(this.nextSkipTimeout);
    this.nextSkipTimeout = null;
    if (!this.active || this.video.paused) return;

    const next = this.nextSegment();
    if (!next) return;

    const delayMs = (next.segment[0] - this.video.currentTime) * 1000;
    this.nextSkipTimeout = setTimeout(() => this.skipSegment(next), delayMs);
  }

  nextSegment() {
    // A timeupdate can replace the timer just as a segment starts.
    const earliest = this.video.currentTime - SEGMENT_START_TOLERANCE_SECONDS;
    const upcoming = this.segments.filter(({ segment: [start, end] }) => start > earliest && end > earliest);
    upcoming.sort((a, b) => a.segment[0] - b.segment[0]);
    return upcoming[0];
  }

  skipSegment(segment) {
    const { category, UUID } = segment;
    if (this.video.paused || !this.skippableCategories.includes(category)) return;
    if (this.manualSkippableCategories.includes(category)) return;

    const name = barTypes[category]?.name || category;
    if (this.suppressRepeatedSkip(UUID, name)) return;

    console.info(this.videoID, 'Skipping', segment);
    if (configRead('enableSponsorBlockToasts')) {
      showToast('SponsorBlock', t('sponsorblock.toasts.skipping', { segment: name }));
    }

    const [, end] = segment.segment;
    const nearEnd = this.video.duration - end < END_BUFFER_SECONDS;
    this.video.currentTime = nearEnd ? end - END_BUFFER_SECONDS : end;
    this.scheduleSkip();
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
      this.video.removeEventListener('play', this.scheduleSkipHandler);
      this.video.removeEventListener('pause', this.scheduleSkipHandler);
      this.video.removeEventListener('timeupdate', this.scheduleSkipHandler);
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

window.addEventListener(
  'hashchange',
  () => {
    const newURL = new URL(location.hash.substring(1), location.href);
    const videoID = newURL.search.replace('?v=', '').split('&')[0];
    const needsReload =
      videoID &&
      (!window.sponsorblock || window.sponsorblock.videoID != videoID);

    console.info(
      'hashchange',
      videoID,
      window.sponsorblock,
      window.sponsorblock ? window.sponsorblock.videoID : null,
      needsReload
    );

    if (needsReload) {
      if (window.sponsorblock) {
        try {
          window.sponsorblock.destroy();
        } catch (err) {
          console.warn('window.sponsorblock.destroy() failed!', err);
        }
        window.sponsorblock = null;
      }

      if (configRead('enableSponsorBlock')) {
        window.sponsorblock = new SponsorBlockHandler(videoID);
        window.sponsorblock.init();
      } else {
        console.info('SponsorBlock disabled, not loading');
      }
    }
  },
  false
);
