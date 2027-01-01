import { configRead, configWrite, configChangeEmitter } from '../config.js';
import { EVENTS, refreshRawKeys } from '../utils/Captions.js';
import { onPlayer } from '../utils/Player.js'

const CONFIG_KEYS = {
    ENABLED: 'enableCaptionStylePersistence',
    STYLE: 'captionStyleSettings',
};

const YT_KEYS = [
    'yt-player-caption-display-settings',
];

const LOG_PREFIX = '[CaptionStyle]';

const SAVE_DEBOUNCE_MS = 500;
const APPLY_RETRY_MS = 500;
const APPLY_MAX_ATTEMPTS = 20;

function restoreAndRefreshRawKeys() {
    if (!configRead(CONFIG_KEYS.ENABLED)) return;

    refreshRawKeys(YT_KEYS, LOG_PREFIX);
}

class CaptionStyleHandler {
    #player = null;
    #videoId;
    #saveTimeout = null;
    #pendingStyle = null;
    #applyTimeout = null;
    #applyAttempts = 0;
    #hasAppliedStyle = false;
    #waitingForTracks = false;

    constructor() {
        this.init();
    }

    init() {
        onPlayer((player) => this.#attachToPlayer(player));
        this.#setupConfigListener();
    }

    #attachToPlayer(player) {
        this.#player = player;

        this.#player.addEventListener(EVENTS.YT_CAPTIONS_SETTINGS_CHANGED, this.#handleSettingsChanged);
        this.#player.addEventListener(EVENTS.YT_CAPTIONS_TRACKLIST_CHANGED, this.#handleTrackListChanged);
        this.#player.addEventListener(EVENTS.YT_STATE_CHANGE, this.#handleStateChange);
        this.#handleStateChange();
    }

    #setupConfigListener() {
        configChangeEmitter.addEventListener(EVENTS.CONFIG_CHANGE, (ev) => {
            if (ev.detail?.key !== CONFIG_KEYS.ENABLED) return;
            this.#cancelSave();
            clearTimeout(this.#applyTimeout);
            if (!ev.detail.value) return;
            restoreAndRefreshRawKeys();
            this.#hasAppliedStyle = false;
            this.#applyAttempts = 0;
            this.#tryApplyStyle();
        });
    }

    #checkVideo() {
        const id = this.#player?.getVideoData?.()?.video_id;
        if (!id || id === this.#videoId) return;
        clearTimeout(this.#applyTimeout);
        if (this.#pendingStyle) this.#saveStyle();
        this.#videoId = id;
        this.#hasAppliedStyle = false;
        this.#waitingForTracks = !!configRead(CONFIG_KEYS.STYLE);
        this.#applyAttempts = 0;
    }

    #handleSettingsChanged = () => {
        if (!configRead(CONFIG_KEYS.ENABLED)) return;
        this.#checkVideo();
        // YouTube can announce defaults after playback starts, long before the track list.
        // Keep edits made while paused, but never queue a reset for the delayed save.
        const restoring = this.#waitingForTracks || !this.#hasAppliedStyle;
        if (restoring && configRead(CONFIG_KEYS.STYLE) && !this.#player.getPlayerStateObject?.()?.isPaused) return;
        const settings = this.#player.getSubtitlesUserSettings?.();
        if (!settings) return;
        // Capture the user's choice now. The player may have switched videos by save time.
        this.#pendingStyle = JSON.parse(JSON.stringify(settings));
        clearTimeout(this.#saveTimeout);
        this.#saveTimeout = setTimeout(() => this.#saveStyle(), SAVE_DEBOUNCE_MS);
    };

    #handleTrackListChanged = () => {
        if (!configRead(CONFIG_KEYS.ENABLED)) return;
        this.#checkVideo();
        // Playback can start before YouTube resets the style for the new tracks.
        if (this.#waitingForTracks) {
            this.#waitingForTracks = false;
            this.#hasAppliedStyle = false;
        }
        this.#applyAttempts = 0;
        this.#tryApplyStyle();
    };

    #handleStateChange = () => {
        if (this.#player?.getPlayerStateObject?.()?.isPlaying) this.#tryApplyStyle();
    };

    #cancelSave() {
        clearTimeout(this.#saveTimeout);
        this.#pendingStyle = null;
    }

    #saveStyle() {
        const settings = this.#pendingStyle;
        this.#cancelSave();

        if (JSON.stringify(settings) !== JSON.stringify(configRead(CONFIG_KEYS.STYLE))) {
            console.log(`${LOG_PREFIX} saving new caption style`, settings);
            configWrite(CONFIG_KEYS.STYLE, settings);
        }
        this.#hasAppliedStyle = true;
        restoreAndRefreshRawKeys();
    }

    #tryApplyStyle = () => {
        clearTimeout(this.#applyTimeout);
        if (!configRead(CONFIG_KEYS.ENABLED)) return;
        this.#checkVideo();
        if (this.#hasAppliedStyle || this.#pendingStyle) return;

        const savedStyle = configRead(CONFIG_KEYS.STYLE);
        if (!savedStyle) return;
        if (!this.#player) {
            console.info(`${LOG_PREFIX} no player, not applying subtitle styles`);
        }

        const settings = this.#player?.getSubtitlesUserSettings?.();
        if (!settings) {
            console.warn(`${LOG_PREFIX} couldn't get subtitle user settings yet, retrying in ${APPLY_RETRY_MS} (attempt ${this.#applyAttempts})`);
            if (this.#applyAttempts < APPLY_MAX_ATTEMPTS) {
                this.#applyAttempts++;
                this.#applyTimeout = setTimeout(this.#tryApplyStyle, APPLY_RETRY_MS);
            } else {
                console.error(`${LOG_PREFIX} hit max attempts to apply caption style, giving up`);
            }
            return;
        }

        if (JSON.stringify(settings) === JSON.stringify(savedStyle)) {
            this.#hasAppliedStyle = true;
            return;
        }
        try {
            this.#player.updateSubtitlesUserSettings(JSON.parse(JSON.stringify(savedStyle)), true);
            this.#hasAppliedStyle = true;
            console.log(`${LOG_PREFIX} applied caption style`);
        } catch (e) {
            console.warn(`${LOG_PREFIX} failed to apply caption style:`, e);
        }
    };
}

restoreAndRefreshRawKeys();

window.captionStyleHandler = new CaptionStyleHandler();
