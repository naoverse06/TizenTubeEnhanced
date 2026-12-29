// SPDX-License-Identifier: GPL-3.0-only

// Copied from https://github.com/ajayyy/SponsorBlock/blob/da1a535de784540ee10166a75a3eb8537073838c/src/config.ts#L113-L134
const colors = {
  sponsor: { color: '#00d400', opacity: '0.7' },
  intro: { color: '#00ffff', opacity: '0.7' },
  outro: { color: '#0202ed', opacity: '0.7' },
  interaction: { color: '#cc00ff', opacity: '0.7' },
  selfpromo: { color: '#ffff00', opacity: '0.7' },
  preview: { color: '#008fd6', opacity: '0.7' },
  filler: { color: '#7300FF', opacity: '0.9' },
  music_offtopic: { color: '#ff9900', opacity: '0.7' },
  poi_highlight: { color: '#9b044c', opacity: '0.7' }
};

const SLIDER_RETRY_MS = 100;
const sliderSelector = 'div[idomkey="slider"]';

function segmentBar({ category, segment: [start, end] }, duration) {
  const { color, opacity } = colors[category] || { color: 'blue', opacity: '0.7' };
  const width = category === 'poi_highlight' ? 1 : 100 * (end - start) / duration;
  const bar = document.createElement('div');
  bar.style.setProperty('background-color', color, 'important');
  bar.style.setProperty('opacity', opacity, 'important');
  bar.style.setProperty('height', '100%', 'important');
  bar.style.setProperty('width', `${width}%`, 'important');
  bar.style.setProperty('left', `${100 * start / duration}%`, 'important');
  bar.style.setProperty('position', 'absolute', 'important');
  return bar;
}

function createOverlay(slider, duration, segments) {
  const overlay = document.createElement('div');
  overlay.classList.add('ytLrProgressBarSlider', 'ytLrProgressBarSliderRectangularProgressBar');
  overlay.style.setProperty('z-index', '10', 'important');
  overlay.style.setProperty('background-color', 'rgba(0, 0, 0, 0)', 'important');
  overlay.style.setProperty('width', '72rem', 'important');
  overlay.style.setProperty('left', '4rem', 'important');

  if (!slider.classList.contains('ytLrProgressBarSlider')) {
    const rect = slider.getBoundingClientRect();
    for (const name of slider.classList) overlay.classList.add(name);
    overlay.style.setProperty('height', `${rect.height}px`, 'important');
    overlay.style.setProperty('bottom', `${rect.bottom - rect.top}px`, 'important');
  }

  for (const segment of segments) overlay.appendChild(segmentBar(segment, duration));
  return overlay;
}

// The TV player can recreate the progress bar without replacing the video.
export class SponsorBlockOverlay {
  constructor(video, segments) {
    this.video = video;
    this.segments = segments;
    this.refresh = () => this.render();
    video.addEventListener('durationchange', this.refresh);
    this.render();
  }

  render() {
    if (!this.video) return;
    clearTimeout(this.retry);
    const { duration } = this.video;
    const slider = document.querySelector(sliderSelector);
    const host = document.querySelector('ytlr-redux-connect-ytlr-progress-bar');
    if (!duration || !slider || !host) {
      this.detach();
      if (duration) this.retry = setTimeout(this.refresh, SLIDER_RETRY_MS);
      return;
    }

    if (this.host !== host || this.slider !== slider || this.duration !== duration) {
      this.detach();
      this.host = host;
      this.slider = slider;
      this.duration = duration;
      this.overlay = createOverlay(slider, duration, this.segments);
      this.observer = new MutationObserver(this.refresh);
      this.observer.observe(host, {
        childList: true, subtree: true, attributeFilter: ['hybridnavfocusable']
      });
      if (host.parentNode) this.observer.observe(host.parentNode, { childList: true });
    }
    if (this.overlay.parentNode !== host) host.appendChild(this.overlay);

    const progress = document.querySelector('ytlr-progress-bar');
    const hidden = progress?.getAttribute('hybridnavfocusable') === 'false';
    this.overlay.style.setProperty('display', hidden ? 'none' : 'block', 'important');
    this.alignWithSlider();
  }

  updatePosition() {
    if (!this.overlay) return;
    if (this.host.isConnected === false || this.slider.isConnected === false) this.render();
    else this.alignWithSlider();
  }

  alignWithSlider() {
    if (!document.querySelector('div[idomkey="Metadata-Section"]')) {
      this.overlay.style.setProperty('top', `${this.slider.getBoundingClientRect().top}px`, 'important');
    }
  }

  detach() {
    this.observer?.disconnect();
    this.overlay?.remove();
    this.observer = this.overlay = this.host = this.slider = null;
  }

  destroy() {
    clearTimeout(this.retry);
    this.video.removeEventListener('durationchange', this.refresh);
    this.video = null;
    this.detach();
  }
}
