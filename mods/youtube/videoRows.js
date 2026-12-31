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
export function nestedVideoList(row) {
    if (row?.itemSectionRenderer) return { list: row.itemSectionRenderer, key: 'contents' };
    const content = row?.shelfRenderer?.content || row;
    const list = content?.horizontalListRenderer || content?.gridRenderer;
    if (list) return { list, key: 'items' };
}

export function filterVideoRows(list, key, keep) {
    filterItems(list, key, row => {
        if (!keep(row)) return false;
        const nested = nestedVideoList(row);
        if (!nested) return true;
        const { list: child, key: field } = nested;
        if (!Array.isArray(child[field]) || !child[field].length) return true;
        filterVideoRows(child, field, keep);
        return child[field].length || child.continuations?.length;
    });
}

export function filterAppendedRows(actions, keep) {
    if (!Array.isArray(actions)) return;
    for (const action of actions) {
        filterVideoRows(action?.appendContinuationItemsAction, 'continuationItems', keep);
    }
}
