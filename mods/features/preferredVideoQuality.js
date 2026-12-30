import { configRead, configChangeEmitter } from '../config.js';
import { onPlayer } from '../utils/Player.js';

const EVENTS = {
    YT_STATE_CHANGE: 'onStateChange',
    CONFIG_CHANGE: 'configChange',
};

const CONFIG_KEYS = {
    QUALITY: 'preferredVideoQuality',
};

class PreferredQualityHandler {
    #player = null;
    #lastVideoId = null;
    #hasAppliedQuality = false;

    constructor() {
        onPlayer(player => {
            this.#player = player;
            player.addEventListener(EVENTS.YT_STATE_CHANGE, this.#handleStateChange);
            this.#handleStateChange();
        });
        this.#setupConfigListener();
    }

    #setupConfigListener() {
        configChangeEmitter.addEventListener(EVENTS.CONFIG_CHANGE, (ev) => {
            if (ev.detail?.key === CONFIG_KEYS.QUALITY) {
                this.#hasAppliedQuality = this.#applyQuality();
            }
        });
    }

    #handleStateChange = () => {
        const state = this.#player?.getPlayerStateObject?.();
        const videoData = this.#player?.getVideoData?.();
        const videoId = videoData?.video_id;

        if (videoId !== this.#lastVideoId) {
            this.#lastVideoId = videoId;
            this.#hasAppliedQuality = false;
        }

        if (!state?.isPlaying || this.#hasAppliedQuality) return;
        const stats = this.#player.getVideoStats?.();
        if (!stats || Object.values(stats).includes('shortspage')) return;
        this.#hasAppliedQuality = this.#applyQuality();
    };

    #applyQuality() {
        const preferredQuality = configRead(CONFIG_KEYS.QUALITY);
        if (!preferredQuality || preferredQuality === 'auto') return true;
        if (!this.#player) return false;

        try {
            const quality = this.#determineQuality(preferredQuality);

            if (!quality) return false;
            this.#player.setPlaybackQualityRange(quality, quality);
            return true;
        } catch (e) {
            console.warn('[PreferredQuality] Failed to apply quality:', e);
            return false;
        }
    }

    #determineQuality(preference) {
        const target = parseInt(preference, 10);
        let closest;
        let distance = Infinity;
        for (const option of this.#player.getAvailableQualityData() ?? []) {
            const height = parseInt(option?.qualityLabel, 10);
            if (!option?.quality || !(height > 0)) continue;
            const gap = Math.abs(height - target);
            // Prefer the lower resolution on a tie, regardless of the order YouTube returns.
            if (gap < distance || (gap === distance && height < target)) {
                closest = option.quality;
                distance = gap;
            }
        }
        return closest;
    }
}

window.preferredVideoQualityHandler = new PreferredQualityHandler();
