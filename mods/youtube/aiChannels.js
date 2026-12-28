// SPDX-License-Identifier: GPL-3.0-only

import { isChannelId, normalizeHandle } from '../features/aiLists.js';

function inPlaylist(command, contentId) {
    const watch = command?.watchEndpoint;
    // A single music video can start its own auto-generated radio queue.
    const radio = contentId && watch?.videoId === contentId && watch.playlistId === 'RD' + contentId;
    if ((watch?.playlistId && !radio) || command?.watchPlaylistEndpoint) return true;
    const commands = command?.commandExecutorCommand?.commands;
    return Array.isArray(commands) && commands.some(child => inPlaylist(child, contentId));
}

// Some Home cards have only a video ID. Reuse exact associations seen or looked
// up during this session, without matching display names.
export function createUploaderIndex() {
    const seen = new Map();
    const aliases = new Map();
    const looked = new Map();
    const names = new Map();
    // Conflicting evidence leaves an entry unusable instead of picking a side.
    function save(map, id, key) {
        if (!map.has(id) && map.size >= 1500) map.delete(map.keys().next().value);
        map.set(id, map.has(id) && map.get(id) !== key ? null : key);
    }
    // Cards can identify the same channel by ID or by handle.
    function link(id, handle) {
        save(aliases, id, handle);
        save(aliases, handle, id);
    }
    function remember(id, key) {
        if (!/^[\w-]{11}$/.test(id || '') || !isChannelId(key)) return;
        save(seen, id, key);
        if (seen.get(id) && looked.get(id)) link(key, looked.get(id));
    }
    return {
        get: id => seen.get(id) || looked.get(id),
        name: id => names.get(id) || '',
        answer(id, url, name) {
            const match = /^https:\/\/(?:www\.)?youtube\.com\/([^?#]+)$/.exec(url);
            if (!match) return;
            if (typeof name === 'string') save(names, id, name.slice(0, 60));
            const path = match[1];
            const key = path.startsWith('channel/') ? path.slice(8) : normalizeHandle(path);
            if (isChannelId(key)) remember(id, key);
            else if (key && key[0] === '@') {
                save(looked, id, key);
                if (seen.get(id) && looked.get(id)) link(seen.get(id), key);
            }
        },
        remember,
        link,
        alias(key) {
            const other = aliases.get(key);
            return other && aliases.get(other) === key ? other : undefined;
        }
    };
}

function bylineOf(item) {
    return item.tileRenderer?.metadata?.tileMetadataRenderer?.lines?.[0]?.lineRenderer?.items?.[0]?.lineItemRenderer?.text
        || item.lockupViewModel?.metadata?.lockupMetadataViewModel?.metadata?.contentMetadataViewModel?.metadataRows?.[0]?.metadataParts?.[0]?.text;
}

function uploaderKey(item, index, missing) {
    const tile = item?.tileRenderer;
    const lockup = item?.lockupViewModel;
    const lockupMetadata = lockup?.metadata?.lockupMetadataViewModel;
    const context = lockup?.rendererContext?.commandContext;
    const command = tile?.onSelectCommand || context?.onTap?.innertubeCommand;
    if (inPlaylist(command, (tile || lockup)?.contentId)) return null;
    const videoId = command?.watchEndpoint?.videoId || tile?.contentId || lockup?.contentId;
    if (tile) {
        if (!videoId || (tile.contentType && !/^TILE_CONTENT_TYPE_(VIDEO|SHORTS|MUSIC)$/.test(tile.contentType))) return null;
    } else if (!/^LOCKUP_CONTENT_TYPE_(VIDEO|MUSIC|SHORT)$/.test(lockup?.contentType)) return null;

    const byline = bylineOf(item);
    const ids = new Set();
    const handles = new Set();
    function addHandle(text) {
        const handle = normalizeHandle(text);
        if (handle) handles.add(handle);
    }
    function readLink(link) {
        const browse = link?.browseEndpoint;
        if (isChannelId(browse?.browseId)) ids.add(browse.browseId);
        if (typeof browse?.canonicalBaseUrl === 'string' && browse.canonicalBaseUrl.startsWith('/@')) {
            addHandle(browse.canonicalBaseUrl.slice(1));
        }
    }
    // TV Search exposes the uploader in the channel navigation item. Ignore
    // unrelated commands and leave conflicting channel IDs visible.
    const press = tile?.onLongPressCommand || context?.onLongPress?.innertubeCommand;
    const menu = press?.showMenuCommand?.menu?.menuRenderer?.items;
    if (Array.isArray(menu)) {
        for (const entry of menu) readLink(entry?.menuNavigationItemRenderer?.navigationEndpoint);
    }
    const channelId = tile?.channelId || lockup?.channelId;
    if (isChannelId(channelId)) ids.add(channelId);
    readLink(tile?.channelNavigationEndpoint);
    readLink(byline?.navigationEndpoint);
    readLink(lockupMetadata?.image?.decoratedAvatarViewModel?.rendererContext?.commandContext?.onTap?.innertubeCommand);
    addHandle(typeof byline === 'string' ? byline : byline?.simpleText || byline?.content);
    if (Array.isArray(byline?.runs)) {
        for (const run of byline.runs) {
            readLink(run?.navigationEndpoint);
            addHandle(run?.text);
        }
    }
    if (Array.isArray(byline?.commandRuns)) {
        for (const run of byline.commandRuns) readLink(run?.onTap?.innertubeCommand);
    }
    if (ids.size > 1 || handles.size > 1) return null;
    const id = ids.values().next().value;
    const handle = handles.values().next().value;
    if (id) index?.remember(videoId, id);
    const known = id || index?.get(videoId);
    if (isChannelId(known) && handle) index?.link(known, handle);
    const key = id || handle || known || null;
    if (!key && /^[\w-]{11}$/.test(videoId || '')) missing.add(videoId);
    return key;
}

export function uploaderLabel(row) {
    const text = bylineOf(row);
    const label = typeof text === 'string' ? text : text?.content || text?.runs?.[0]?.text || text?.simpleText;
    return typeof label === 'string' ? label.slice(0, 60) : '';
}

function filterRows(rows, keep) {
    if (!Array.isArray(rows)) return rows;
    return rows.filter(row => {
        const section = row?.itemSectionRenderer;
        if (Array.isArray(section?.contents)) {
            const before = section.contents.length;
            section.contents = filterRows(section.contents, keep);
            return !before || section.contents.length || section.continuations?.length;
        }
        const content = row?.shelfRenderer?.content;
        const list = content?.horizontalListRenderer || content?.gridRenderer || row?.gridRenderer;
        if (Array.isArray(list?.items)) {
            const before = list.items.length;
            list.items = filterRows(list.items, keep);
            if (before && !list.items.length && !list.continuations?.length) return false;
            if (list.selectedIndex >= list.items.length && before !== list.items.length) list.selectedIndex = 0;
            return true;
        }
        if (!row?.tileRenderer && !row?.lockupViewModel) return true;
        return keep(row);
    });
}

export function isHome(hash) {
    return hash === '#/' || /^#\/browse\?c=FEwhat_to_watch(?:&|$)/.test(hash);
}

function feedLocation(response, hash) {
    if (response.contents?.singleColumnWatchNextResults?.pivot?.sectionListRenderer) return 'Suggestions';
    if (response.contents?.tvBrowseRenderer?.content?.tvSurfaceContentRenderer?.header?.channelHeaderRenderer) return;
    if (/^#\/search(?:[/?]|$)/.test(hash)) return 'Search';
    if (isHome(hash)) return 'Home';
    if (/^#\/watch\?/.test(hash) && (response.continuationContents || response.onResponseReceivedActions)) {
        return 'Suggestions';
    }
}

export function filterFeed(response, hash, enabled, blocked, index) {
    const location = feedLocation(response, hash);
    if (!location || !enabled('aiChannel' + location)) return;
    const missing = new Set();
    const moderate = enabled('aiChannelIncludeWarnlist') && enabled('aiChannelWarn' + location);
    function keep(row) {
        const key = uploaderKey(row, index, missing);
        return !key || !blocked(key, row, moderate);
    }

    const { contents, continuationContents: more, onResponseReceivedActions: actions } = response;
    // Only the pivot contains player suggestions. The playlist and playing video are separate.
    const pivot = contents?.singleColumnWatchNextResults?.pivot?.sectionListRenderer;
    if (pivot) {
        pivot.contents = filterRows(pivot.contents, keep);
        return;
    }
    const page = contents?.tvBrowseRenderer?.content?.tvSurfaceContentRenderer?.content || contents;
    const sections = page?.sectionListRenderer || more?.sectionListContinuation;
    if (sections) sections.contents = filterRows(sections.contents, keep);
    const list = page?.gridRenderer || more?.gridContinuation || more?.horizontalListContinuation;
    if (Array.isArray(list?.items)) {
        const before = list.items.length;
        list.items = filterRows(list.items, keep);
        if (before !== list.items.length && list.selectedIndex >= list.items.length) list.selectedIndex = 0;
    }
    if (Array.isArray(actions)) {
        for (const action of actions) {
            const append = action?.appendContinuationItemsAction;
            if (append) append.continuationItems = filterRows(append.continuationItems, keep);
        }
    }
    if (location === 'Home') return missing;
}
