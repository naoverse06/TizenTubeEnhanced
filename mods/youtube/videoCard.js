// SPDX-License-Identifier: GPL-3.0-only

// YouTube uses tiles and lockups for the same video in different lists.
// The card's content ID can differ from the destination of a click.
export function videoCardId(item) {
    return item?.tileRenderer?.contentId || item?.lockupViewModel?.contentId;
}

export function videoCommand(item) {
    if (item?.tileRenderer) return item.tileRenderer.onSelectCommand;
    return item?.lockupViewModel?.rendererContext?.commandContext?.onTap?.innertubeCommand;
}

export function videoImage(item) {
    if (item?.tileRenderer) return item.tileRenderer.header?.tileHeaderRenderer?.thumbnail;
    return item?.lockupViewModel?.contentImage?.thumbnailViewModel?.image;
}
