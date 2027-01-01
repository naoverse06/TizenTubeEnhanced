import { t } from 'i18next';
import { configRead } from '../config.js';
import { APP_NAME } from '../ui/appName.js';
import { showToast } from '../ui/components/toast.js';
import { restoreBrightness } from '../ui/screenDimming.js';
import { getPlayer, onPlayer } from '../utils/Player.js';
import { sendCommand } from '../youtube/sendCommand.js';
import { videoCardId, videoCommand } from '../youtube/videoCard.js';
import { refreshQueueShelf, selectedQueueIndex } from './videoLists.js';

const NEXT_VIDEO_DELAY_MS = 500;

export function startVideoQueue() {
    window.queuedVideos = { videos: [], index: -1, nextTimer: null };
    window.addEventListener('hashchange', () => {
        if (!canAdvanceQueue()) cancelPendingQueuePlayback(window.queuedVideos);
    });
    onPlayer(listenForPlayback);
}

export function addToQueue(item) {
    window.queuedVideos.videos.push(item);
    refreshQueueShelf();
    showToast(APP_NAME, t('toasts.videoAddedToQueue'));
}

function cancelPendingQueuePlayback(queue) {
    if (queue.nextTimer === null) return;
    clearTimeout(queue.nextTimer);
    queue.nextTimer = null;
}

export function handleQueueWatch(watchEndpoint) {
    const queue = window.queuedVideos;
    if (!queue?.videos.length) return false;
    const selected = selectedQueueIndex(watchEndpoint);
    if (selected >= 0 && queuedVideoId(queue.videos[selected]) === watchEndpoint.videoId) {
        queue.index = selected;
        cancelPendingQueuePlayback(queue);
        return false;
    }
    if (queue.nextTimer == null) return false;

    // YouTube can start autoplay during the queue delay. A manual selection of
    // the same video has a different endpoint and should take precedence.
    const player = getPlayer();
    const results = player?.getWatchNextResponse?.()?.contents?.singleColumnWatchNextResults;
    const sets = results?.autoplay?.autoplay?.sets;
    if (Array.isArray(sets) && sets.some(set =>
        set?.autoplayVideoRenderer?.autonavEndpointRenderer?.endpoint?.watchEndpoint === watchEndpoint ||
        set?.autoplayVideoRenderer?.autoplayEndpointRenderer?.endpoint?.watchEndpoint === watchEndpoint
    )) return true;

    cancelPendingQueuePlayback(queue);
    return false;
}

export function clearQueue() {
    const queue = window.queuedVideos;
    cancelPendingQueuePlayback(queue);
    queue.videos = [];
    queue.index = -1;
    refreshQueueShelf();
    showToast(APP_NAME, t('toasts.videoQueueCleared'));
}

function queuedVideoId(item) {
    return videoCommand(item)?.watchEndpoint?.videoId || videoCardId(item);
}

function canAdvanceQueue() {
    // Home previews use the same player as the watch page and the mini player.
    return window.isPipPlaying || /^#\/watch(?:\?|$)/.test(window.location.hash);
}

function listenForPlayback(player) {
    player.addEventListener('onStateChange', () => {
        const state = player.getPlayerStateObject?.();
        if (!state?.isPlaying && !state?.isEnded) return;
        if (state.isPlaying && configRead('enableScreenDimming')) restoreBrightness();

        const queue = window.queuedVideos;
        if (!queue.videos.length || !canAdvanceQueue()) return;
        const currentId = player.getVideoData().video_id;
        // Keep the requested occurrence of a repeated video, even after an unrelated video.
        if (currentId && queuedVideoId(queue.videos[queue.index]) !== currentId) {
            const index = queue.videos.findIndex(item => queuedVideoId(item) === currentId);
            if (index >= 0) queue.index = index;
        }
        if (state.isEnded) {
            playNext(queue);
        } else {
            cancelPendingQueuePlayback(queue);
        }
    });
}

function playNext(queue) {
    if (queue.nextTimer !== null) return;
    const index = queue.index + 1;
    const next = queue.videos[index];
    if (!next) return sendCommand({ customAction: { action: 'CLEAR_QUEUE' } });
    const command = videoCommand(next);
    if (!command) return;
    queue.nextTimer = setTimeout(() => {
        queue.nextTimer = null;
        if (!canAdvanceQueue()) return;
        queue.index = index;
        // A highlighted duplicate can share this endpoint. Only a click uses the card's own endpoint.
        sendCommand({ ...command, watchEndpoint: { ...command.watchEndpoint } });
    }, NEXT_VIDEO_DELAY_MS);
}
