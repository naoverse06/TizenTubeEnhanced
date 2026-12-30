// SPDX-License-Identifier: GPL-3.0-only

// The Home footer replaces the whole feed, unlike a continuation that appends rows.
export function browseSurface(response) {
    return response.contents?.tvBrowseRenderer?.content?.tvSurfaceContentRenderer
        ?? response.continuationContents?.tvSurfaceContentContinuation;
}

export function filterItems(list, key, keep) {
    const rows = list?.[key];
    if (!Array.isArray(rows)) return;
    const filtered = rows.filter(keep);
    if (rows.length === filtered.length) return;
    list[key] = filtered;

    // The selected card can move even when its old index is still in range.
    const selected = rows[list.selectedIndex];
    if (selected && !selected.continuationItemRenderer) {
        const index = filtered.indexOf(selected);
        if (index >= 0) list.selectedIndex = index;
    }
    if (list.selectedIndex >= filtered.length || filtered[list.selectedIndex]?.continuationItemRenderer) {
        list.selectedIndex = 0;
    }
}

// Follow only feed containers. Menus and playback commands can contain their own copies of videos.
export function filterVideoRows(list, key, keep) {
    filterItems(list, key, row => {
        if (!keep(row)) return false;
        const section = row?.itemSectionRenderer;
        const content = row?.shelfRenderer?.content || row;
        const nested = section || content?.horizontalListRenderer || content?.gridRenderer;
        const field = section ? 'contents' : 'items';
        if (!Array.isArray(nested?.[field]) || !nested[field].length) return true;
        filterVideoRows(nested, field, keep);
        return nested[field].length || nested.continuations?.length;
    });
}

export function filterAppendedRows(actions, keep) {
    if (!Array.isArray(actions)) return;
    for (const action of actions) {
        filterVideoRows(action?.appendContinuationItemsAction, 'continuationItems', keep);
    }
}
