// SPDX-License-Identifier: GPL-3.0-only

import { configRead } from '../config.js';
import { onPlayer } from '../utils/Player.js';

function frameRateControl() {
    if (!window.location.href.includes('watch') || !configRead('autoFrameRate')) return;
    const app = window.h5vcc?.tizentube;
    if (typeof app?.SetFrameRate === 'function') return app;
}

onPlayer(player => {
    player.addEventListener('onPlaybackStartExternal', () => {
        const app = frameRateControl();
        if (!app) return;
        try {
            const resolution = player.getStatsForNerds?.()?.resolution;
            const match = resolution?.match(/\d+x\d+@([\d.]+)/);
            if (!match) return;

            const pauseFor = configRead('autoFrameRatePauseVideoFor');
            if (pauseFor > 0) {
                const video = document.querySelector('video');
                if (video) {
                    video.pause();
                    setTimeout(() => video.play(), pauseFor);
                }
            }
            app.SetFrameRate(parseFloat(match[1]));
        } catch (error) {
            console.error('Error in auto frame rate handling:', error);
        }
    });

    window.addEventListener('hashchange', () => frameRateControl()?.SetFrameRate(0));
});
