import { t } from 'i18next';
import { APP_NAME } from '../ui/appName.js';
import { showToast } from '../ui/components/toast.js';
import { restoreBrightness } from '../ui/screenDimming.js';
import { sendCommand } from '../youtube/sendCommand.js';
import { videoCardId, videoCommand } from '../youtube/videoCard.js';

const PLAYER_RETRY_MS = 250;
const NEXT_VIDEO_DELAY_MS = 500;

export function startVideoQueue() {
    window.queuedVideos = { videos: [], lastVideoId: null };
    listenForPlayback();
}

export function addToQueue(item) {
    window.queuedVideos.videos.push(item);
    showToast(APP_NAME, t('toasts.videoAddedToQueue'));
}

export function clearQueue() {
    window.queuedVideos.videos = [];
    window.queuedVideos.lastVideoId = null;
    showToast(APP_NAME, t('toasts.videoQueueCleared'));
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
        const currentId = player.getVideoData().video_id;
        if (state.isEnded) {
            playNext(queue, currentId);
        } else if (state.isPlaying) {
            restoreBrightness();
            if (currentId && queue.videos.some(item => videoCardId(item) === currentId)) {
                queue.lastVideoId = currentId;
            }
        }
    });
}

function playNext({ videos, lastVideoId }, currentId) {
    let index = videos.findIndex(item => videoCardId(item) === currentId);
    // A video outside the queue may finish before the next queued video.
    if (index === -1 && lastVideoId) {
        index = videos.findIndex(item => videoCardId(item) === lastVideoId);
        if (index === -1) return sendCommand({ customAction: { action: 'CLEAR_QUEUE' } });
    }

    const next = videos[index + 1];
    if (!next) return sendCommand({ customAction: { action: 'CLEAR_QUEUE' } });
    const command = videoCommand(next);
    if (command) setTimeout(() => sendCommand(command), NEXT_VIDEO_DELAY_MS);
}
