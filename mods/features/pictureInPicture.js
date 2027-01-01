// Picture in Picture Mode for TizenTube

import { sendCommand } from '../youtube/sendCommand.js';
import { tvServices } from '../youtube/innerTube.js';

let PlayerService = null;
let pendingEntry;
const patchedPreviews = new WeakSet();

export function supportsAndroidPip() {
    const app = window.h5vcc?.tizentube;
    return typeof app?.EnterPIP === 'function' && !!app.HasSystemFeature?.('android.software.picture_in_picture');
}

function suppressPreviewsDuringPip(previews) {
    if (patchedPreviews.has(previews)) return;
    for (const method of ['start', 'stop']) {
        const original = previews[method];
        if (typeof original !== 'function') continue;
        previews[method] = function (...args) {
            if (window.isPipPlaying) return;
            return original.apply(this, args);
        };
    }
    patchedPreviews.add(previews);
}

export function startPictureInPicture() {
    window.isPipPlaying = false;
    function observePipButton() {
        const observer = new MutationObserver(addPipButton);
        observer.observe(document.body, { childList: true, subtree: true });
    }
    if (document.body) observePipButton();
    else window.addEventListener('DOMContentLoaded', observePipButton, { once: true });
}

export function leaveMiniPlayer(videoId) {
    if (pendingEntry && pendingEntry.videoId !== videoId) pendingEntry.cancel();
    window.isPipPlaying = false;
    document.querySelector('ytlr-player-container')?.style.removeProperty('z-index');
}

function enablePip() {
    const services = tvServices();
    if (typeof services?.get !== 'function') return;
    // YouTube can throw for services it hasn't registered yet, even after page load.
    let player, previews;
    try {
        player = services.get('PlayerService');
        previews = services.get('PlaybackPreviewService');
    } catch {
        return;
    }
    if (!player || !previews) return;

    const videoElement = document.querySelector('video');
    const ytlrPlayer = document.querySelector('ytlr-player');
    const ytlrPlayerContainer = document.querySelector('ytlr-player-container');
    const videoId = player.loadedPlaybackConfig?.watchEndpoint?.videoId;
    if (!videoId || !videoElement || !ytlrPlayer || !ytlrPlayerContainer) return;
    pendingEntry?.cancel();
    suppressPreviewsDuringPip(previews);
    PlayerService = player;
    const timestamp = Math.floor(videoElement.currentTime);
    let styleTimer, resumeTimer;

    function cancel() {
        observer.disconnect();
        clearTimeout(styleTimer);
        clearTimeout(resumeTimer);
        videoElement.removeEventListener('play', onPipEnter);
        pendingEntry = undefined;
    }

    function setStyles() {
        ytlrPlayerContainer.style.zIndex = '10';
        ytlrPlayer.style.display = 'block';
        ytlrPlayer.style.backgroundColor = 'rgba(0,0,0,0)';
    }

    function onPipEnter() {
        if (player.loadedPlaybackConfig?.watchEndpoint?.videoId !== videoId) return leaveMiniPlayer();
        cancel();
        videoElement.style.removeProperty('inset');
        videoElement.style.width = `${window.innerWidth / 3.5}px`;
        videoElement.style.height = `${window.innerHeight / 3.5}px`;
        videoElement.style.top = '68vh';
        videoElement.style.left = '68vw';
        window.isPipPlaying = true;
    }

    const observer = new MutationObserver(() => {
        if (ytlrPlayer.classList.contains('ytLrPlayerEnabled')) return;
        observer.disconnect();
        setStyles();
        styleTimer = setTimeout(setStyles, 500);
        resumeTimer = setTimeout(() => {
            // YouTube can reuse the player and its configuration for another video during the delay.
            const config = player.loadedPlaybackConfig;
            if (config?.watchEndpoint?.videoId !== videoId) return leaveMiniPlayer();
            videoElement.addEventListener('play', onPipEnter);
            config.watchEndpoint.startTimeSeconds = timestamp;
            player.loadVideo(config);
        }, 1000);
    });

    pendingEntry = { videoId, cancel };
    observer.observe(ytlrPlayer, { attributeFilter: ['class'] });

    // Exit from the current video player
    sendCommand({
        signalAction: {
            signal: "HISTORY_BACK"
        }
    });
}

function pipToFullscreen() {
    const { clickTrackingParams, commandMetadata, watchEndpoint } = PlayerService.loadedPlaybackConfig;
    watchEndpoint.startTimeSeconds = Math.floor(document.querySelector('video').currentTime);
    const command = {
        clickTrackingParams,
        commandMetadata,
        watchEndpoint
    };
    sendCommand(command);
    window.isPipPlaying = false;
};

const originalClasses = {
    ytlrSearchVoice: {
        length: 0,
        classes: []
    },
    ytlrSearchVoiceMicButton: {
        length: 0,
        classes: []
    }
}

function addPipButton() {
    if (!window.isPipPlaying) return;
    const searchBar = document.querySelector('ytlr-search-bar');
    if (searchBar) {
        const pipButtonExists = document.querySelector('#tt-pip-button');
        if (!pipButtonExists) {
            const voiceButton = searchBar.querySelector('ytlr-search-voice');
            if (voiceButton) {
                const iconClassNames = Object.values(window._yttv).find(a => a instanceof Map && a.has("CLEAR_COOKIES"));
                const iconClassToBeRemoved = iconClassNames.get('MICROPHONE_ON');
                const iconClearCookiesClass = iconClassNames.get('CLEAR_COOKIES');
                const pipButton = document.createElement('ytlr-search-voice');
                for (let i = 0; i < voiceButton.classList.length; i++) {
                    if (originalClasses.ytlrSearchVoice.length === 0) {
                        originalClasses.ytlrSearchVoice.length = voiceButton.classList.length;
                    }

                    if (originalClasses.ytlrSearchVoice.length !== voiceButton.classList.length) {
                        for (const className of originalClasses.ytlrSearchVoice.classes) {
                            pipButton.classList.add(className);
                        }
                        break;
                    }

                    if (!originalClasses.ytlrSearchVoice.classes.includes(voiceButton.classList[i]))
                        originalClasses.ytlrSearchVoice.classes.push(voiceButton.classList[i]);

                    pipButton.classList.add(voiceButton.classList[i]);

                }
                pipButton.style.left = '10.25em';
                pipButton.id = 'tt-pip-button';
                const pipButtonMicButton = document.createElement('ytlr-search-voice-mic-button');
                for (let i = 0; i < voiceButton.children[0].classList.length; i++) {
                    if (originalClasses.ytlrSearchVoiceMicButton.length === 0) {
                        originalClasses.ytlrSearchVoiceMicButton.length = voiceButton.children[0].classList.length;
                    }
                    
                    if (originalClasses.ytlrSearchVoiceMicButton.length !== voiceButton.children[0].classList.length) {
                        for (const className of originalClasses.ytlrSearchVoiceMicButton.classes) {
                            pipButtonMicButton.classList.add(className);
                        }
                        break;
                    }

                    if (!originalClasses.ytlrSearchVoiceMicButton.classes.includes(voiceButton.children[0].classList[i]))
                        originalClasses.ytlrSearchVoiceMicButton.classes.push(voiceButton.children[0].classList[i]);

                    pipButtonMicButton.classList.add(voiceButton.children[0].classList[i]);
                }
                const pipIcon = document.createElement('yt-icon');
                for (let i = 0; i < voiceButton.children[0].children[0].classList.length; i++) {
                    pipIcon.classList.add(voiceButton.children[0].children[0].classList[i]);
                }
                pipIcon.classList.remove(iconClassToBeRemoved);
                pipIcon.classList.add(iconClearCookiesClass);

                pipButtonMicButton.appendChild(pipIcon);
                pipButton.appendChild(pipButtonMicButton);
                searchBar.appendChild(pipButton);
            } else {
                const pipButton = document.createElement('ytlr-search-voice');
                pipButton.style.left = '10.25em';
                pipButton.id = 'tt-pip-button';
                pipButton.setAttribute('idomkey', 'ytLrSearchBarSearchVoice');
                pipButton.setAttribute('tabindex', '0');
                pipButton.classList.add('ytLrSearchVoiceHost', 'ytLrSearchBarSearchVoice');
                const pipButtonMicButton = document.createElement('ytlr-search-voice-mic-button');
                pipButtonMicButton.setAttribute('hybridnavfocusable', 'true');
                pipButtonMicButton.setAttribute('tabindex', '-1');
                pipButtonMicButton.classList.add('ytLrSearchVoiceMicButtonHost', 'zylon-ve');
                const pipIcon = document.createElement('yt-icon');
                pipIcon.setAttribute('tabindex', '-1');
                pipIcon.classList.add('ytContribIconTvArrowLeft', 'ytContribIconHost', 'ytLrSearchVoiceMicButtonIcon');

                pipButtonMicButton.appendChild(pipIcon);
                pipButton.appendChild(pipButtonMicButton);
                searchBar.appendChild(pipButton);
            }
        }
    }
}

export {
    enablePip,
    pipToFullscreen
}
