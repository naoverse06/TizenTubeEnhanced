// SPDX-License-Identifier: GPL-3.0-only

/* global navigate */
import { configRead, configWrite } from '../config.js';
import { APP_NAME } from './appName.js';
import updateStyle from './theme.js';

const arrows = { 37: 'left', 38: 'up', 39: 'right', 40: 'down' };

export function createThemePanel() {
  // The panel handles navigation so YouTube cannot also move the focus.
  window.__spatialNavigation__.keyMode = 'NONE';
  const panel = document.createElement('div');
  panel.classList.add('ytaf-ui-container');
  panel.style.display = 'none';
  panel.setAttribute('tabindex', 0);
  panel.addEventListener('keydown', handlePanelKey, true);

  try {
    panel.innerHTML = `
<h1>${APP_NAME} Theme Configuration</h1>
<label for="__barColor">Navigation Bar Color: <input type="text" id="__barColor"/></label>
<label for="__routeColor">Main Content Color: <input type="text" id="__routeColor"/></label>
<div><small>Sponsor segments skipping - https://sponsor.ajay.app</small></div>
`;
    document.body.appendChild(panel);
    bindColor(panel, '#__barColor', 'focusContainerColor');
    bindColor(panel, '#__routeColor', 'routeColor');
  } catch {
    // TV clients can restrict HTML insertion. Keep the remote controls available.
  }
  return panel;
}

function bindColor(panel, selector, key) {
  const input = panel.querySelector(selector);
  input.value = configRead(key);
  input.addEventListener('change', () => {
    configWrite(key, input.value);
    updateStyle();
  });
}

export function toggleThemePanel(panel) {
  if (panel.style.display === 'none') {
    panel.style.display = 'block';
    panel.focus();
  } else {
    panel.style.display = 'none';
    panel.blur();
  }
}

function handlePanelKey(event) {
  const { keyCode } = event;
  if (keyCode === 404 || keyCode === 172) return;
  if (keyCode in arrows) navigate(arrows[keyCode]);

  const focused = document.querySelector(':focus');
  if (keyCode === 13 || keyCode === 32) {
    if (focused?.type === 'checkbox') {
      focused.checked = !focused.checked;
      focused.dispatchEvent(new Event('change'));
    }
    event.preventDefault();
    event.stopPropagation();
    return;
  }

  if (keyCode === 27) {
    if (focused?.type === 'text') focused.value = focused.value.slice(0, -1);
    else toggleThemePanel(event.currentTarget);
  }
  if (focused?.type === 'text' && (event.key === 'Enter' || event.Uc?.key === 'Enter')) {
    focused.dispatchEvent(new Event('change'));
  }
}
