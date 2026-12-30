// SPDX-License-Identifier: GPL-3.0-only

import { configRead, configWrite } from '../config.js';
import { t } from 'i18next';

const label = key => t('settings.options.uiSettings.options.theme.' + key);
const hex = '0123456789ABCDEF';
let themePanel;
let editor;

let previousFocus;

export function createThemePanel() {
  const panel = document.createElement('div');
  panel.classList.add('ytaf-ui-container');
  panel.style.display = 'none';
  panel.setAttribute('tabindex', 0);

  // YouTube TV requires TrustedHTML for innerHTML. Build the form with DOM nodes.
  const heading = document.createElement('h1');
  heading.textContent = label('title');
  panel.appendChild(heading);
  addColorInput(panel, '__barColor', label('sidebar'), 'focusContainerColor');
  addColorInput(panel, '__routeColor', label('main'), 'routeColor');

  themePanel = panel;
  document.body.appendChild(panel);
  return panel;
}

function addColorInput(panel, id, name, key) {
  const label = document.createElement('label');
  label.htmlFor = id;
  label.textContent = name + ' ';
  const input = document.createElement('input');
  input.type = 'text';
  input.id = id;
  input.dataset.setting = key;
  input.placeholder = t('common.default');
  input.value = configRead(key) || '';
  label.appendChild(input);
  panel.appendChild(label);
  input.addEventListener('change', () => {
    const value = input.value.trim();
    if (!value || CSS.supports('color', value)) configWrite(key, value || null);
    else input.value = configRead(key) || '';
  });
}

export function toggleThemePanel(panel) {
  if (panel.style.display === 'none') {
    previousFocus = document.activeElement;
    for (const input of panel.querySelectorAll('input')) {
      input.value = configRead(input.dataset.setting) || '';
    }
    panel.style.display = 'block';
    panel.focus();
  } else {
    if (editor) {
      editor.content.remove();
      panel.classList.remove('tce-editing-color');
      editor = undefined;
    }
    panel.style.display = 'none';
    previousFocus?.focus();
    previousFocus = null;
  }
}

export function handleThemeKey(panel, event) {
  // A playing preview can reclaim focus while this panel is visible.
  event.stopImmediatePropagation();
  if (event.type !== 'keydown') return;
  if (editor) return handleEditorKey(event);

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

export function openColorEditor(key, name, refresh) {
  const panel = themePanel;
  if (!panel || editor) return;
  const content = document.createElement('div');
  function line(text, tag = 'p') {
    const element = document.createElement(tag);
    element.textContent = text;
    content.appendChild(element);
    return element;
  }
  line(name, 'h1');
  line(label('hex'));
  const code = line('#', 'div');
  code.className = 'tce-hex-code';
  const sample = document.createElement('span');
  sample.className = 'tce-color-sample';
  code.prepend(sample);
  const current = configRead(key);
  const initial = /^#[\da-f]{6}$/i.test(current) ? current.toUpperCase() : '#0F0F0F';
  for (const digit of initial.slice(1)) {
    const cell = document.createElement('span');
    cell.textContent = digit;
    code.appendChild(cell);
  }
  line(label('editHint'));
  line(label('saveHint'));
  panel.appendChild(content);
  panel.classList.add('tce-editing-color');
  toggleThemePanel(panel);
  editor = { key, content, sample, digits: Array.from(code.children).slice(1), cursor: 0, refresh };
  highlightDigit();
}

function highlightDigit() {
  const { digits, sample, cursor } = editor;
  digits.forEach((digit, index) => digit.classList.toggle('active', index === cursor));
  sample.style.backgroundColor = '#' + digits.map(digit => digit.textContent).join('');
}

function handleEditorKey(event) {
  event.preventDefault();
  const { key, cursor, digits, refresh } = editor;
  const cell = digits[cursor];
  const code = event.keyCode;
  if (code === 27 || code === 13) {
    if (event.repeat) return;
    if (code === 13) configWrite(key, '#' + digits.map(digit => digit.textContent).join(''));
    toggleThemePanel(themePanel);
    if (code === 13) refresh();
    return;
  }
  if (code === 37 || code === 39) {
    editor.cursor = (cursor + (code === 37 ? 5 : 1)) % 6;
  } else if (code === 38 || code === 40) {
    cell.textContent = hex[(hex.indexOf(cell.textContent) + (code === 38 ? 1 : 15)) % 16];
  } else if ((code >= 48 && code <= 57) || (code >= 65 && code <= 70)) {
    cell.textContent = String.fromCharCode(code);
    editor.cursor = Math.min(5, cursor + 1);
  }
  highlightDigit();
}
