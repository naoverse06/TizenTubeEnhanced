import css from './ui.css';
import { configRead } from '../config.js';
import { sendCommand } from '../youtube/sendCommand.js';
import { installCommandHandler } from '../youtube/commandHandler.js';
import { createThemePanel } from './themePanel.js';
import { consumeHomeRefresh, listenForRemoteKeys } from './remoteKeys.js';
import { refreshSidebar } from './customGuideAction.js';

const VIDEO_POLL_MS = 250;
const interval = setInterval(() => {
  if (!document.querySelector('video')) return;
  initializeTvUi();
  clearInterval(interval);
}, VIDEO_POLL_MS);

function initializeTvUi() {
  installStyles();
  enableTvAnimations();
  const themePanel = createThemePanel();
  listenForRemoteKeys(themePanel);
  watchAppQuality();
  installCommandHandler(() => {
    openStartupPage();
    refreshSidebar();
  });
}

function installStyles() {
  const existingStyle = document.querySelector('style[nonce]');
  if (existingStyle) {
    existingStyle.textContent += css;
  } else {
    const style = document.createElement('style');
    style.textContent = css;
    document.head.appendChild(style);
  }
}

function enableTvAnimations() {
  const ui = configRead('enableFixedUI');
  if (ui) {
    try {
      window.tectonicConfig.featureSwitches.isLimitedMemory = false;
      window.tectonicConfig.clientData.legacyApplicationQuality = 'full-animation';
      window.tectonicConfig.featureSwitches.enableAnimations = true;
      window.tectonicConfig.featureSwitches.enableOnScrollLinearAnimation = true;
      window.tectonicConfig.featureSwitches.enableListAnimations = true;
      window.tectonicConfig.featureSwitches.supportsLongPress = true;
      window.tectonicConfig.featureSwitches.enableCaptionsPersistence = true;
    } catch (e) { }
  }
}

function openStartupPage() {
  // A manual refresh opens Home once, without changing the preferred startup page.
  if (consumeHomeRefresh() || !configRead('reloadHomeOnStartup')) return;
  const page = configRead('launchToOnStartup');
  sendCommand(page ? JSON.parse(page) : { signalAction: { signal: 'SOFT_RELOAD_PAGE' } });
}

function watchAppQuality() {
  if (configRead('enableFixedUI')) {
    try {
      const observer = new MutationObserver(() => {
        const body = document.body;
        if (body.classList.contains('app-quality-root')) {
          body.classList.remove('app-quality-root');
        }
      });
      observer.observe(document.body, { attributes: true, childList: false, subtree: false });
    } catch (e) { }
  }
}
