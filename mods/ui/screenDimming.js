// SPDX-License-Identifier: GPL-3.0-only

import { configChangeEmitter, configRead } from '../config.js';
import { getPlayer } from '../utils/Player.js';

const WAKE_DELAY_MS = 1000;
const VOLUME_KEYS = new Set(['AudioVolumeUp', 'AudioVolumeDown', 'AudioVolumeMute', 'VolumeUp', 'VolumeDown', 'VolumeMute']);
const VOLUME_KEY_CODES = new Set([173, 174, 175]);
const hiddenChildren = new WeakMap();
let dimTimer;

configChangeEmitter.addEventListener('configChange', ({ detail }) => {
  if (detail.key !== 'enableScreenDimming' || detail.value) return;
  clearTimeout(dimTimer);
  restoreBrightness();
});

export function turnScreenOff() {
  for (const child of document.body.children) {
    const tag = child.tagName.toLowerCase();
    const { style } = child;
    if (tag === 'script' || tag === 'svg' || style.display === 'none') continue;
    hiddenChildren.set(child, {
      display: style.display,
      priority: style.getPropertyPriority('display')
    });
    style.setProperty('display', 'none', 'important');
  }
  window.screenTurnedOffAt = Date.now();
}

function turnScreenOn() {
  // Leave closed panels and elements created while the screen was off alone.
  for (const child of document.body.children) {
    const previous = hiddenChildren.get(child);
    if (!previous) continue;
    child.style.setProperty('display', previous.display, previous.priority);
    hiddenChildren.delete(child);
  }
  window.screenTurnedOffAt = null;
}

export function restoreBrightness(container = document.getElementById('container')) {
  container?.style.setProperty('opacity', '1', 'important');
}

export function restoreScreenOnInput({ key, keyCode } = {}) {
  // Ignore the key release that follows the Screen Off command.
  if (window.screenTurnedOffAt && Date.now() - window.screenTurnedOffAt > WAKE_DELAY_MS &&
      !VOLUME_KEYS.has(key) && !VOLUME_KEY_CODES.has(keyCode)) {
    turnScreenOn();
  }
  if (!configRead('enableScreenDimming')) return;

  clearTimeout(dimTimer);
  const container = document.getElementById('container');
  if (!container) return;
  restoreBrightness(container);
  dimTimer = setTimeout(() => {
    if (!configRead('enableScreenDimming')) return;
    const player = getPlayer();
    if (player?.getPlayerStateObject?.()?.isPlaying) return;
    container.style.setProperty('opacity', String(1 - configRead('dimmingOpacity')), 'important');
  }, configRead('dimmingTimeout') * 1000);
}
