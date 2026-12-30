// SPDX-License-Identifier: GPL-3.0-only

import { pipToFullscreen } from '../features/pictureInPicture.js';
import { handleSeekKey } from '../features/seekInterval.js';
import { restoreScreenOnInput } from './screenDimming.js';
import { sendCommand } from '../youtube/sendCommand.js';
import { showSettingsMenu } from './settings/settingsMenu.js';
import { handleThemeKey, toggleThemePanel } from './themePanel.js';

const RED = 403;
const GREEN = 404;
const RIGHT = 39;
const ENTER = 13;
const HOME_REFRESH_KEY = 'tce-refresh-home';

function refreshHome() {
  // RELOAD_PAGE keeps the current route, even when it is a different feed.
  window.history.replaceState(null, '', '#/');
  try {
    window.sessionStorage.setItem(HOME_REFRESH_KEY, '1');
  } catch {
    // The page can still reload when session storage is unavailable.
  }
  sendCommand({ signalAction: { signal: 'RELOAD_PAGE' } });
}

export function consumeHomeRefresh() {
  try {
    if (!window.sessionStorage.getItem(HOME_REFRESH_KEY)) return false;
    window.sessionStorage.removeItem(HOME_REFRESH_KEY);
    return true;
  } catch {
    return false;
  }
}

export function listenForRemoteKeys(themePanel) {
  // Android can send another keydown without the repeat flag while a key is held.
  let redHeld = false;
  let refreshHeld = false;
  window.addEventListener('blur', () => {
    redHeld = false;
    refreshHeld = false;
  });

  function handleKey(event) {
    handleSeekKey(event);
    const { keyCode, type } = event;
    if (keyCode >= 48 && keyCode <= 57) {
      const video = document.querySelector('video');
      if (video) video.currentTime = (keyCode - 48) / 10 * video.duration;
    }

    restoreScreenOnInput();
    if (keyCode === ENTER) {
      const entry = document.querySelector('ytlr-guide-entry-renderer.zylon-focus');
      if (refreshHeld || entry?.__instance?.props?.data?.tceRefresh) {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (type === 'keyup') refreshHeld = false;
        if (type === 'keydown' && !refreshHeld && !event.repeat) {
          refreshHeld = true;
          refreshHome();
        }
        return;
      }
    }

    if (keyCode === RED) {
      event.preventDefault();
      event.stopPropagation();
      if (type === 'keyup') redHeld = false;
      if (type === 'keydown' && !redHeld && !event.repeat) {
        redHeld = true;
        toggleThemePanel(themePanel);
      }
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
    // A seek key pressed before the panel opened may be released inside it.
    if (event.type === 'keyup') handleSeekKey(event);
    restoreScreenOnInput();
    handleThemeKey(themePanel, event);
  }

  for (const type of ['keydown', 'keypress', 'keyup']) {
    window.addEventListener(type, handlePanelInput, true);
    document.addEventListener(type, handleKey, true);
  }
}
