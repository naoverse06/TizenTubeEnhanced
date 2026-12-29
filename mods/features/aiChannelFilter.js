// SPDX-License-Identifier: GPL-3.0-only

import { configChangeEmitter, configRead, configWrite } from '../config.js';
import { createAiList, REFRESH_MS } from './aiLists.js';
import { createUploaderIndex, filterFeed, isHome, uploaderLabel } from '../youtube/aiChannels.js';
import { createUploaderLookup, holdBrowseResponses, holdEarlyBrowse } from '../youtube/uploaderLookup.js';

const highConfidence = [createAiList('blocklist_channelids'), createAiList('blocklist')];
const moderateConfidence = [createAiList('warnlist_channelids'), createAiList('warnlist')];
const locations = ['Home', 'Search', 'Suggestions'];
let active = [];
let uploaders = createUploaderIndex();
let lookUp = createUploaderLookup(uploaders.answer);
let holding = false;
let heldEarly = false;
let loading;
let timer;

const recent = new Map();
const statsKey = 'tt-aislist-counts-v1';
let stats = { total: 0, minutes: {} };
try {
    const saved = JSON.parse(window.localStorage[statsKey] || 'null');
    if (Number.isSafeInteger(saved?.total) && saved.minutes && typeof saved.minutes === 'object') stats = saved;
} catch {
    // Counting still works without storage.
}

function trimStats() {
    const now = Math.floor(Date.now() / 60000);
    for (const minute of Object.keys(stats.minutes)) {
        if (minute <= now - 1440 || minute > now) delete stats.minutes[minute];
    }
    return now;
}

function recordHidden(channels, count) {
    for (const [key, label] of channels) {
        recent.delete(key);
        recent.delete(uploaders.alias(key));
        recent.set(key, label);
        if (recent.size > 30) recent.delete(recent.keys().next().value);
    }
    const minute = trimStats();
    stats.minutes[minute] = (stats.minutes[minute] || 0) + count;
    stats.total += count;
    // Save only aggregate counts. Recent channels stay in memory until explicitly allowed.
    try { window.localStorage[statsKey] = JSON.stringify(stats); } catch {}
}

export function toggleAllowed(key) {
    const allowed = configRead('aiAllowedUploaders');
    if (allowed.some(entry => entry.key === key)) {
        configWrite('aiAllowedUploaders', allowed.filter(entry => entry.key !== key));
    } else if (recent.has(key)) {
        configWrite('aiAllowedUploaders', allowed.concat({ key, alias: uploaders.alias(key), label: recent.get(key) }));
    }
}

function withHandle(entry) {
    const handle = [entry.key, entry.alias, uploaders.alias(entry.key)].find(value => value?.startsWith('@'));
    return { ...entry, handle };
}

export function filterStatus() {
    const lists = active.map(list => list.status());
    const state = ['loading', 'unavailable', 'stale'].find(value => lists.some(list => list.state === value));
    const allowed = configRead('aiAllowedUploaders');
    trimStats();
    return {
        state: state || (lists.length ? 'ready' : 'off'),
        updated: lists.length ? Math.min(...lists.map(list => list.updated)) : 0,
        allowed: allowed.map(withHandle),
        recent: Array.from(recent, ([key, label]) => ({ key, label })).reverse()
            .filter(item => !isAllowed(item.key, allowed)).map(withHandle),
        daily: Object.values(stats.minutes).reduce((sum, n) => sum + n, 0),
        total: stats.total
    };
}

export async function updateLists(force = false, attempt = 0) {
    if (timer) clearTimeout(timer);
    if (!configRead('enableAiChannelFilter') || !locations.some(page => configRead('aiChannel' + page))) {
        active = [];
        if (!configRead('enableAiChannelFilter')) recent.clear();
        uploaders = createUploaderIndex();
        lookUp = createUploaderLookup(uploaders.answer);
        return;
    }
    const moderate = configRead('aiChannelIncludeWarnlist') &&
        locations.some(page => configRead('aiChannel' + page) && configRead('aiChannelWarn' + page));
    const lists = active = moderate ? highConfidence.concat(moderateConfidence) : highConfidence.slice();
    holdHome();
    loading = Promise.all(lists.map(list => list.load(() => active.includes(list), force)));
    await loading;
    if (lists !== active) return;

    // Reuse the original download time after a restart. Retry failed lists after 1, 2, 4... minutes.
    const retry = Math.min(REFRESH_MS, 60000 * Math.pow(2, attempt));
    const remaining = lists.map(list => list.remaining());
    const next = Math.min(...remaining.map(ms => ms || retry));
    timer = setTimeout(() => updateLists(false, remaining.includes(0) ? attempt + 1 : 0), next);
}

export function startAiChannelFilter() {
    configChangeEmitter.addEventListener('configChange', ({ detail: { key } }) => {
        if (key === 'enableAiChannelFilter' || key.startsWith('aiChannel')) updateLists();
    });
    if (configRead('enableAiChannelFilter')) updateLists();
}

function homeEnabled() {
    return active.length && configRead('aiChannelHome') && isHome(location.hash);
}

function holdHome() {
    if (holding || !configRead('aiChannelHome')) return;
    try {
        if (!heldEarly) holdEarlyBrowse(completeHome);
        heldEarly = true;
        holding = holdBrowseResponses(completeHome, homeEnabled);
    } catch {
        // Without a compatible TV client, filter only cards that already identify the uploader.
    }
}

function completeHome(response, subscribed = () => true) {
    if (!response || !homeEnabled()) return;
    const missing = filterAiChannels(response);
    if (!missing) return;
    const lists = active.map(list => list.status());
    const pending = lists.some(list => !list.updated && list.state === 'loading');
    if (!pending && (!missing.size || !lists.some(list => list.updated))) return;
    const currentLookup = lookUp;
    const enabled = () => currentLookup === lookUp && subscribed() && homeEnabled();
    return currentLookup(Array.from(missing), pending ? loading : null, enabled).then(() => {
        if (enabled()) filterAiChannels(response);
    });
}

function isAllowed(key, allowed) {
    const alias = uploaders.alias(key);
    return allowed.some(entry => [entry.key, entry.alias].some(value => value && (value === key || value === alias)));
}

export function filterAiChannels(response) {
    if (!active.length) return;
    holdHome();
    try {
        const video = response.videoDetails;
        if (video) uploaders.remember(video.videoId, video.channelId);
        const allowed = configRead('aiAllowedUploaders');
        const hidden = new Map();
        const unnamed = new Map();
        let count = 0;
        const missing = filterFeed(response, location.hash, configRead, (key, row, moderate) => {
            const lists = moderate ? active : highConfidence;
            if (!lists.some(list => list.has(key)) || isAllowed(key, allowed)) return false;
            if (key.startsWith('@')) key = uploaders.alias(key) || key;
            const card = row.tileRenderer || row.lockupViewModel;
            const label = uploaders.name(card.contentId) || uploaderLabel(row);
            if (!label && /_SHORTS?$/.test(card.contentType) && /^[\w-]{11}$/.test(card.contentId)) {
                unnamed.set(key, card.contentId);
            }
            hidden.set(key, label || hidden.get(key) || recent.get(key) || uploaders.alias(key) || key);
            count++;
            return true;
        }, uploaders);
        // A channel allowed by handle on Home may first reveal its ID later in Search.
        if (allowed.some(entry => !entry.alias && uploaders.alias(entry.key))) {
            configWrite('aiAllowedUploaders', allowed.map(entry => ({
                ...entry, alias: entry.alias || uploaders.alias(entry.key)
            })));
        }
        if (count) recordHidden(hidden, count);
        // Shorts sometimes expose only a channel ID. Give the exception a readable name.
        if (unnamed.size) {
            const currentLookup = lookUp;
            const enabled = () => currentLookup === lookUp;
            currentLookup(Array.from(unnamed.values()), null, enabled).then(() => {
                if (!enabled()) return;
                for (const [key, id] of unnamed) {
                    const name = uploaders.name(id);
                    if (name && recent.has(key)) recent.set(key, name);
                }
            });
        }
        return missing;
    } catch {
        // Unrecognized YouTube data must not interrupt the remaining response handlers.
    }
}
