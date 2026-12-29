// SPDX-License-Identifier: GPL-3.0-only

import { configRead } from '../config.js';

const WAKE_DELAY_MS = 1000;
let dimTimer;

function setScreenDisplay(display) {
  for (const child of document.body.children) {
    const tag = child.tagName.toLowerCase();
    if (tag === 'script' || tag === 'svg') continue;
    child.style.setProperty('display', display, 'important');
  }
}

export function turnScreenOff() {
  setScreenDisplay('none');
  window.screenTurnedOffAt = Date.now();
}

export function restoreBrightness() {
  document.getElementById('container')?.style.setProperty('opacity', '1', 'important');
}

export function restoreScreenOnInput() {
  // Ignore the key release that follows the Screen Off command.
  if (window.screenTurnedOffAt && Date.now() - window.screenTurnedOffAt > WAKE_DELAY_MS) {
    setScreenDisplay('block');
    window.screenTurnedOffAt = null;
  }
  if (!configRead('enableScreenDimming')) return;

  clearTimeout(dimTimer);
  const container = document.getElementById('container');
  if (!container) return;
  restoreBrightness();
  dimTimer = setTimeout(() => {
    const player = document.querySelector('.html5-video-player');
    if (player?.getPlayerStateObject?.()?.isPlaying) return;
    container.style.setProperty('opacity', String(1 - configRead('dimmingOpacity')), 'important');
  }, configRead('dimmingTimeout') * 1000);
}
