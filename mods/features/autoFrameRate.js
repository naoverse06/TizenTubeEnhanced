// SPDX-License-Identifier: GPL-3.0-only

import { configChangeEmitter, configRead } from '../config.js';
import { onPlayer } from '../utils/Player.js';

function watchVideo() {
    const url = window.location.href;
    if (/#\/watch(?:\?|$)/.test(url)) return url.match(/[?&]v=([^&]+)/)?.[1] ?? '';
}

onPlayer(player => {
    const app = window.h5vcc?.tizentube;
    if (typeof app?.SetFrameRate !== 'function') return;
    let activeVideo;

    // On older Android TVs this request changes the entire window, including the Home screen.
    function release() {
        if (activeVideo === undefined) return;
        activeVideo = undefined;
        app.SetFrameRate(0);
    }

    player.addEventListener('onPlaybackStartExternal', () => {
        const id = watchVideo();
        if (id === undefined || !configRead('autoFrameRate')) return;
        try {
            const resolution = player.getStatsForNerds?.()?.resolution;
            const match = resolution?.match(/\d+x\d+@([\d.]+)/);
            const rate = Number(match?.[1]);
            if (!Number.isFinite(rate) || rate <= 0) return release();

            const pauseFor = configRead('autoFrameRatePauseVideoFor');
            if (pauseFor > 0) {
                const video = document.querySelector('video');
                if (video) {
                    video.pause();
                    setTimeout(() => {
                        if (watchVideo() === id && document.querySelector('video') === video) video.play();
                    }, pauseFor);
                }
            }
            app.SetFrameRate(rate);
            activeVideo = id;
        } catch (error) {
            console.error('Error in auto frame rate handling:', error);
        }
    });

    window.addEventListener('hashchange', () => {
        if (activeVideo !== watchVideo()) release();
    });
    player.addEventListener('onStateChange', () => {
        if (activeVideo !== undefined && player.getPlayerStateObject?.()?.isEnded) release();
    });
    configChangeEmitter.addEventListener('configChange', ({ detail }) => {
        if (detail.key === 'autoFrameRate' && !detail.value) release();
    });
});
