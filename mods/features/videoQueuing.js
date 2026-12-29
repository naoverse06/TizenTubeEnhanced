import { t } from 'i18next';
import { APP_NAME } from '../ui/appName.js';
import { showToast } from '../ui/components/toast.js';
import { restoreBrightness } from '../ui/screenDimming.js';
import { sendCommand } from '../youtube/sendCommand.js';
import { videoCardId, videoCommand } from '../youtube/videoCard.js';

const PLAYER_RETRY_MS = 250;
const NEXT_VIDEO_DELAY_MS = 500;

export function startVideoQueue() {
    window.queuedVideos = { videos: [], index: -1, nextTimer: null };
    listenForPlayback();
}

export function addToQueue(item) {
    window.queuedVideos.videos.push(item);
    showToast(APP_NAME, t('toasts.videoAddedToQueue'));
}

export function clearQueue() {
    const queue = window.queuedVideos;
    clearTimeout(queue.nextTimer);
    queue.nextTimer = null;
    queue.videos = [];
    queue.index = -1;
    showToast(APP_NAME, t('toasts.videoQueueCleared'));
}

function queuedVideoId(item) {
    return videoCommand(item)?.watchEndpoint?.videoId || videoCardId(item);
}

function listenForPlayback() {
    const player = document.querySelector('.html5-video-player');
    if (!player) {
        setTimeout(listenForPlayback, PLAYER_RETRY_MS);
        return;
    }

    player.addEventListener('onStateChange', () => {
        const queue = window.queuedVideos;
        if (!queue.videos.length) return;
        const state = player.getPlayerStateObject();
        if (!state.isPlaying && !state.isEnded) return;
        const currentId = player.getVideoData().video_id;
        // Keep the requested occurrence of a repeated video, even after an unrelated video.
        if (currentId && queuedVideoId(queue.videos[queue.index]) !== currentId) {
            const index = queue.videos.findIndex(item => queuedVideoId(item) === currentId);
            if (index >= 0) queue.index = index;
        }
        if (state.isEnded) playNext(queue);
        else restoreBrightness();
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
        queue.index = index;
        sendCommand(command);
    }, NEXT_VIDEO_DELAY_MS);
}
