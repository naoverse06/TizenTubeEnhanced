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
    #appliedPreference = null;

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
            if (ev.detail?.key === CONFIG_KEYS.QUALITY) this.#applyQuality(true);
        });
    }

    #handleStateChange = () => {
        if (this.#player.getPlayerStateObject?.()?.isPlaying) this.#applyQuality();
    };

    #applyQuality(explicitSelection = false) {
        if (!this.#player) return;
        const videoId = this.#player.getVideoData?.()?.video_id;
        if (videoId !== this.#lastVideoId) {
            this.#lastVideoId = videoId;
            this.#appliedPreference = null;
        }

        const preference = configRead(CONFIG_KEYS.QUALITY) || 'auto';
        if (preference === this.#appliedPreference && (!explicitSelection || preference === 'auto')) return;
        const stats = this.#player.getVideoStats?.();
        if (!stats || Object.values(stats).includes('shortspage')) return;

        try {
            if (preference === 'auto') {
                // Only release a range that TCE previously set on this video.
                if (this.#appliedPreference) this.#player.setPlaybackQualityRange('auto', 'auto');
            } else {
                const quality = this.#determineQuality(preference);
                if (!quality) return;
                this.#player.setPlaybackQualityRange(quality, quality);
            }
            this.#appliedPreference = preference;
        } catch (e) {
            console.warn('[PreferredQuality] Failed to apply quality:', e);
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
