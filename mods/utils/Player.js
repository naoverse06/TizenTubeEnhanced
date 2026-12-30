// SPDX-License-Identifier: GPL-3.0-only

const PLAYER_POLL_MS = 100;
const playerWaiters = [];

export function getPlayer() {
    return document.querySelector('.html5-video-player');
}

// Wait only while a feature needs the player. Later callers can see a replacement.
export function onPlayer(callback) {
    playerWaiters.push(callback);
    if (playerWaiters.length === 1) pollForPlayer();
}

function pollForPlayer() {
    const player = getPlayer();
    if (!player) {
        setTimeout(pollForPlayer, PLAYER_POLL_MS);
        return;
    }

    for (const callback of playerWaiters.splice(0)) {
        try {
            callback(player);
        } catch (error) {
            // One unavailable player API must not block the remaining features.
            console.error('Could not initialize a player feature:', error);
        }
    }
}
