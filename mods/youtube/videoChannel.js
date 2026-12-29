// SPDX-License-Identifier: GPL-3.0-only

import { requestYouTube, tvServices } from './innerTube.js';
import { sendCommand } from './sendCommand.js';
import { videoCardId, videoCommand } from './videoCard.js';

export async function requestNextAndNavigateChannel(item) {
    const videoId = videoCardId(item);
    const watch = videoCommand(item)?.watchEndpoint;
    if (!videoId || !watch) return;

    const response = await loadWatchPage(videoId, watch.params).catch(() => null);
    const contents = response?.contents?.singleColumnWatchNextResults?.results?.results?.contents;
    if (!Array.isArray(contents)) return;
    const section = contents.find(item => item?.itemSectionRenderer)?.itemSectionRenderer;
    if (!Array.isArray(section?.contents)) return;
    const metadata = section.contents.find(item => item?.videoMetadataRenderer)?.videoMetadataRenderer;
    const navigation = metadata?.owner?.videoOwnerRenderer?.navigationEndpoint;
    if (navigation) sendCommand(navigation);
}

async function loadWatchPage(videoId, params) {
    const services = tvServices();
    const identity = await services.get('CurrentIdentityService').get();
    return requestYouTube({
        identity,
        isPrefetch: false,
        path: '/youtubei/v1/next',
        payload: {
            videoId,
            params,
            racyCheckOk: true,
            contentCheckOk: true,
            playbackContext: { lactMilliseconds: Math.floor(Math.random() * 2000), isLyricsMode: false },
            autonavState: 'STATE_NONE',
            mdxContext: { mdxReceiverContext: { mdxConnectedDevices: [] } }
        },
        clickTracking: { clickTrackingParams: null }
    }, services);
}
