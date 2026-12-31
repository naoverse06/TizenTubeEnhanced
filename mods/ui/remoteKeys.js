// SPDX-License-Identifier: GPL-3.0-only

import { pipToFullscreen } from '../features/pictureInPicture.js';
import { handleSeekKey } from '../features/seekInterval.js';
import { isHome } from '../youtube/aiChannels.js';
import { sendCommand } from '../youtube/sendCommand.js';
import { restoreScreenOnInput } from './screenDimming.js';
import { showSettingsMenu } from './settings/settingsMenu.js';
import { handleThemeKey, toggleThemePanel } from './themePanel.js';

const RED = 403;
const GREEN = 404;
const RIGHT = 39;
const ENTER = 13;

function homeRefreshEndpoint() {
  const surface = document.querySelector('ytlr-tv-surface-content-renderer')?.__instance?.props?.data;
  if (!surface?.targetId) return;

  // YouTube only supplies the Refresh button with the last row of Home.
  const rows = surface.content?.sectionListRenderer?.contents;
  if (!Array.isArray(rows)) return;
  const items = rows.at(-1)?.shelfRenderer?.content?.horizontalListRenderer?.items;
  if (!Array.isArray(items)) return;
  for (const item of items) {
    const endpoint = item?.gridButtonRenderer?.navigationEndpoint;
    const reload = endpoint?.loadReloadContinuationCommand;
    if (reload?.continuation && reload.targetId === surface.targetId) return endpoint;
  }
}

function refreshHome({ browseId }) {
  if (isHome(window.location.hash)) {
    const endpoint = homeRefreshEndpoint();
    if (endpoint) return sendCommand(endpoint);
  } else {
    // Opening Home alone can restore a cached feed.
    sendCommand({ browseEndpoint: { browseId } });
  }
  sendCommand({ signalAction: { signal: 'SOFT_RELOAD_PAGE' } });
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

    restoreScreenOnInput(event);
    if (keyCode === ENTER) {
      const entry = document.querySelector('ytlr-guide-entry-renderer.zylon-focus');
      const refresh = entry?.__instance?.props?.data?.tceRefresh;
      if (refreshHeld || refresh) {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (type === 'keyup') refreshHeld = false;
        if (type === 'keydown' && !refreshHeld && !event.repeat) {
          refreshHeld = true;
          refreshHome(refresh);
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
    restoreScreenOnInput(event);
    handleThemeKey(themePanel, event);
  }

  for (const type of ['keydown', 'keypress', 'keyup']) {
    window.addEventListener(type, handlePanelInput, true);
    document.addEventListener(type, handleKey, true);
  }
}
