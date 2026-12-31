// SPDX-License-Identifier: GPL-3.0-only

import { t } from 'i18next';
import { configRead, configWrite } from '../config.js';

const icons = {
  play: 'PLAY_CIRCLE',
  saveToWatchLater: 'schedule',
  removeFromWatchLater: 'WATCH_HISTORY',
  saveToPlaylist: 'BOOKMARK_BORDER',
  goToChannel: 'ACCOUNT_CIRCLE',
  addToQueue: 'LIST'
};

// Some TV menus have no icon. These are exact IDs from saved actions, never
// display text or a source of additional rows.
const nativeIcons = {
  'native:Hide': 'VISIBILITY_OFF',
  'native:非表示': 'VISIBILITY_OFF',
  'native:Remove from watch history': 'TRASH',
  'native:再生履歴から削除': 'TRASH',
  'native:Not interested': 'NOT_INTERESTED',
  'native:興味なし': 'NOT_INTERESTED'
};
const supportedNativeIcons = new Set(Object.values(nativeIcons));

export function videoMenuLabels() {
  const language = window.yt?.config_?.HL || window.navigator?.language;
  const saved = configRead('videoMenuLabels');
  return saved?.items && saved.language === language ? saved : { language, items: {} };
}

// A panel may open a chooser where the inline menu has an explicit playlist command.
// Keep either name's saved visibility and its first position when both have been seen.
function menuPreferences(items) {
  const aliases = new Map();
  for (const id of Object.keys(icons)) {
    const name = items[id]?.name;
    if (name) aliases.set('native:' + name.trim(), id);
  }
  // A previous preload could save our all-hidden fallback as a native action.
  const back = 'native:' + t('common.back');
  const resolve = id => id === back ? undefined : aliases.get(id) ?? id;
  const unique = ids => [...new Set(ids.map(resolve).filter(Boolean))];
  // Append newly discovered actions in the same order in both menus. Keep saved
  // positions even if a title hasn't arrived in the current language yet.
  const savedOrder = configRead('videoMenuOrder');
  const order = unique([...savedOrder, ...Object.keys(items), 'addToQueue']);
  const hidden = unique(configRead('hiddenVideoMenuItems'));
  return { order, manual: savedOrder.length > 0, hidden, resolve };
}

export function videoMenuChoices(saved) {
  const { order, hidden } = menuPreferences(saved);
  const items = { ...saved, addToQueue: { name: t('videoMenu.addToQueue') } };
  const actions = order.filter(id => Object.hasOwn(items, id)).map(id => {
    const { name, icon } = items[id];
    const fallback = icon === 'REMOVE' ? 'do_not_disturb_on' : icon ?? 'LIST';
    return { id, name, checked: !hidden.includes(id), icon: icons[id] ?? nativeIcons[id] ?? fallback };
  });
  return { actions, hidden, order };
}

export function isInlineQueueItem(item) {
  const endpoint = item?.menuServiceItemRenderer?.serviceEndpoint;
  return endpoint?.playlistEditEndpoint?.customAction?.action === 'ADD_TO_QUEUE';
}

export function readVideoMenu(items) {
  const { language, items: saved } = videoMenuLabels();
  let updated;
  const actions = items.map(item => {
    const { id, name, icon } = menuAction(item);
    const previous = saved[id];
    if (name && (previous?.name !== name || (icon && previous.icon !== icon))) {
      updated ??= { ...saved };
      updated[id] = { name, icon: icon ?? previous?.icon };
    }
    return { item, id };
  });
  // Keep hidden items editable after a restart without saving any of YouTube's commands.
  if (updated) configWrite('videoMenuLabels', { language, items: updated });
  return actions;
}

export function customizeMenu(items) {
  const actions = readVideoMenu(items);
  const { order, manual, hidden, resolve } = menuPreferences(videoMenuLabels().items);
  if (!hidden.length && !manual) return items;

  for (const action of actions) action.id = resolve(action.id);
  const visible = actions.filter(({ id }) => !hidden.includes(id));
  if (!manual) return visible.map(({ item }) => item);
  // Leave unidentifiable YouTube rows in their original slots.
  const sorted = visible.filter(({ id }) => order.includes(id))
    .sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  let next = 0;
  return visible.map(({ item, id }) => order.includes(id) ? sorted[next++].item : item);
}

function menuAction(item) {
  if (isInlineQueueItem(item)) return { id: 'addToQueue' };
  const tap = item?.listItemViewModel?.rendererContext?.commandContext?.onTap?.innertubeCommand
    ?? item?.menuNavigationItemRenderer?.navigationEndpoint
    ?? item?.menuServiceItemRenderer?.serviceEndpoint;
  if (!tap) return {};
  const id = commandId(tap);
  if (id === 'addToQueue') return { id };

  const renderer = item?.menuNavigationItemRenderer ?? item?.menuServiceItemRenderer ?? item?.listItemViewModel;
  const text = renderer?.text;
  const title = item?.listItemViewModel?.title?.content ?? text?.simpleText
    ?? (Array.isArray(text?.runs) && text.runs.map(run => run?.text).join(''));
  if (typeof title !== 'string' || !title.trim()) return { id };

  // Feedback commands have no stable action ID. Use their visible label, never the token.
  if (id) return { id, name: title };
  const commands = tap.commandExecutorCommand?.commands;
  const steps = Array.isArray(commands) ? commands : [tap];
  // Preloaded panels can already have passed through the page's menu hook.
  if (steps.length === 1 && steps[0]?.signalAction?.signal === 'CLOSE_POPUP') return {};
  const type = renderer?.icon?.iconType;
  let icon = supportedNativeIcons.has(type) ? type : undefined;
  if (steps.some(command => hasFeedback(command?.openPopupAction?.popup))) icon = 'REMOVE';
  return { id: 'native:' + title.trim(), name: title, icon };
}

// The channel feedback action asks for confirmation, while video feedback can be sent directly.
function hasFeedback(value) {
  if (!value || typeof value !== 'object') return false;
  return !!value.feedbackEndpoint || Object.values(value).some(hasFeedback);
}

function commandId(command) {
  const steps = command?.commandExecutorCommand?.commands;
  if (Array.isArray(steps)) {
    for (const step of steps) {
      const id = commandId(step);
      if (id) return id;
    }
  }
  const authenticated = command?.authDeterminedCommand?.authenticatedCommand;
  if (authenticated) return commandId(authenticated);
  if (command?.customAction?.action === 'ADD_TO_QUEUE') return 'addToQueue';
  if (command?.watchEndpoint?.videoId) return 'play';
  if (command?.browseEndpoint?.browseId?.startsWith?.('UC')) return 'goToChannel';
  if (command?.addToPlaylistEndpoint
      || command?.openClientOverlayAction?.type === 'CLIENT_OVERLAY_TYPE_ADD_TO_PLAYLIST') return 'saveToPlaylist';
  const edit = command?.playlistEditEndpoint;
  if (edit?.playlistId === 'WL') {
    const action = edit.actions?.[0]?.action;
    if (action === 'ACTION_ADD_VIDEO') return 'saveToWatchLater';
    if (action === 'ACTION_REMOVE_VIDEO' || action === 'ACTION_REMOVE_VIDEO_BY_VIDEO_ID') return 'removeFromWatchLater';
  }
}
