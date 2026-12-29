// SPDX-License-Identifier: GPL-3.0-only

// Look up the active TV client for each request. Switching profiles can replace it.
export function tvServices() {
    return Object.values(window._yttv || {}).find(service => service?.mappings);
}

export function requestYouTube(request, services = tvServices()) {
    return new Promise((resolve, reject) => {
        const client = services.get('KabukiInnerTubeClient');
        client.fetch(request).subscribe(resolve, reject);
    });
}

export function getGuide() {
    return requestYouTube({ path: '/youtubei/v1/guide' });
}
