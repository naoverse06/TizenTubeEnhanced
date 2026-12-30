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
                this.#applyQuality();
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
        this.#applyQuality();
        this.#hasAppliedQuality = true;
    };

    #applyQuality() {
        const preferredQuality = configRead(CONFIG_KEYS.QUALITY);
        if (!preferredQuality || preferredQuality === 'auto' || !this.#player) return;

        try {
            const quality = this.#determineQuality(preferredQuality);

            if (quality) {
                this.#player.setPlaybackQualityRange(quality, quality);
            }
        } catch (e) {
            console.warn('[PreferredQuality] Failed to apply quality:', e);
        }
    }

    #determineQuality(preference) {
        const availableQualities = this.#player.getAvailableQualityData();
        if (!availableQualities?.length) return 'highres';

        const getQualityValue = (label) => parseInt(label, 10) || 0;
        const targetValue = getQualityValue(preference);

        const match = availableQualities.find(q => getQualityValue(q.qualityLabel) === targetValue);

        return match ? match.quality : 'highres';
    }
}

window.preferredVideoQualityHandler = new PreferredQualityHandler();
