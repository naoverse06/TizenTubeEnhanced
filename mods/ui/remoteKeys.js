// SPDX-License-Identifier: GPL-3.0-only

import { pipToFullscreen } from '../features/pictureInPicture.js';
import { handleSeekKey } from '../features/seekInterval.js';
import { restoreScreenOnInput } from './screenDimming.js';
import { showSettingsMenu } from './settings/settingsMenu.js';
import { handleThemeKey, toggleThemePanel } from './themePanel.js';

const RED = 403;
const GREEN = 404;
const RIGHT = 39;

export function listenForRemoteKeys(themePanel) {
  function handleKey(event) {
    handleSeekKey(event);
    const { keyCode, type } = event;
    if (keyCode >= 48 && keyCode <= 57) {
      const video = document.querySelector('video');
      if (video) video.currentTime = (keyCode - 48) / 10 * video.duration;
    }

    restoreScreenOnInput();
    if (keyCode === RED) {
      event.preventDefault();
      event.stopPropagation();
      if (type === 'keydown') toggleThemePanel(themePanel);
      return;
    }

    if (type !== 'keydown') return;
    if (keyCode === GREEN) showSettingsMenu();
    if (keyCode === RIGHT && window.isPipPlaying && document.querySelector('ytlr-search-text-box > .zylon-focus')) {
      const player = document.querySelector('ytlr-player');
      player.style.setProperty('background-color', 'rgb(0, 0, 0)');
      pipToFullscreen();
    }
  }

  // Route input before YouTube's document handlers only while the theme panel is open.
  function handlePanelInput(event) {
    if (themePanel.style.display === 'none' || event.keyCode === RED) return;
    if (event.keyCode === GREEN) {
      toggleThemePanel(themePanel);
      return;
    }
    restoreScreenOnInput();
    handleThemeKey(themePanel, event);
  }

  for (const type of ['keydown', 'keypress', 'keyup']) {
    window.addEventListener(type, handlePanelInput, true);
    document.addEventListener(type, handleKey, true);
  }
}
