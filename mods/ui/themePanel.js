// SPDX-License-Identifier: GPL-3.0-only

import { configRead, configWrite } from '../config.js';
import { APP_NAME } from './appName.js';
import updateStyle from './theme.js';

let previousFocus;

export function createThemePanel() {
  // The panel handles navigation so YouTube cannot also move the focus.
  window.__spatialNavigation__.keyMode = 'NONE';
  const panel = document.createElement('div');
  panel.classList.add('ytaf-ui-container');
  panel.style.display = 'none';
  panel.setAttribute('tabindex', 0);

  // YouTube TV requires TrustedHTML for innerHTML. Build the form with DOM nodes.
  const heading = document.createElement('h1');
  heading.textContent = `${APP_NAME} Theme Configuration`;
  panel.appendChild(heading);
  addColorInput(panel, '__barColor', 'Navigation Bar Color', 'focusContainerColor');
  addColorInput(panel, '__routeColor', 'Main Content Color', 'routeColor');

  const footer = document.createElement('div');
  const note = document.createElement('small');
  note.textContent = 'Sponsor segments skipping - https://sponsor.ajay.app';
  footer.appendChild(note);
  panel.appendChild(footer);
  document.body.appendChild(panel);
  return panel;
}

function addColorInput(panel, id, name, key) {
  const label = document.createElement('label');
  label.htmlFor = id;
  label.textContent = name + ': ';
  const input = document.createElement('input');
  input.type = 'text';
  input.id = id;
  input.value = configRead(key);
  label.appendChild(input);
  panel.appendChild(label);
  input.addEventListener('change', () => {
    configWrite(key, input.value);
    updateStyle();
  });
}

export function toggleThemePanel(panel) {
  if (panel.style.display === 'none') {
    previousFocus = document.activeElement;
    panel.style.display = 'block';
    panel.focus();
  } else {
    panel.style.display = 'none';
    previousFocus?.focus();
    previousFocus = null;
  }
}

export function handleThemeKey(panel, event) {
  // A playing preview can reclaim focus while this panel is visible.
  event.stopImmediatePropagation();
  if (event.type !== 'keydown') return;

  const inputs = Array.from(panel.querySelectorAll('input'));
  const index = inputs.indexOf(document.activeElement);
  const focused = inputs[index];
  switch (event.keyCode) {
    case 38: // Up
    case 40: { // Down
      event.preventDefault();
      const next = event.keyCode === 40 ? index + 1 : index - 1;
      inputs[Math.max(0, Math.min(inputs.length - 1, next))].focus();
      break;
    }
    case 13: // OK
      if (focused) focused.dispatchEvent(new Event('change'));
      else inputs[0].focus();
      break;
    case 27: // Back
      event.preventDefault();
      if (focused) focused.value = focused.value.slice(0, -1);
      else toggleThemePanel(panel);
      break;
  }
}
