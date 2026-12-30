// SPDX-License-Identifier: GPL-3.0-only

import { iconPaths } from './iconPaths.js';

const sizes = { ads: 1.3, play_pause: 1.3, match_case: 1.25, title: 1.15, '123': 1.5 };
const icons = new Map();

export function settingsIcon(name) {
    const vector = Object.hasOwn(iconPaths, name) && iconPaths[name];
    const color = /^#[\da-f]{6}$/i.test(name);
    if (!vector && !color) return { icon: name };
    if (!icons.has(name)) {
        const url = renderIcon(vector, name);
        if (!url) return { icon: color ? 'TV' : 'SETTINGS' };
        icons.set(name, url);
    }
    return { thumbnail: { thumbnails: [{ url: icons.get(name), width: 54, height: 54 }] } };
}

function renderIcon(vector, name) {
    const canvas = document.createElement?.('canvas');
    if (!canvas?.getContext || typeof Path2D === 'undefined') return;
    canvas.width = canvas.height = 108;
    // Cobalt's default GPU canvas produces jagged edges at TV thumbnail sizes.
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    if (!vector) {
        ctx.beginPath();
        ctx.arc(54, 54, 36, 0, 2 * Math.PI);
        ctx.fillStyle = name;
        ctx.fill();
        ctx.strokeStyle = '#A0A0A0';
        ctx.lineWidth = 3.5;
        ctx.stroke();
        return canvas.toDataURL() + '#tce-color-' + name.slice(1);
    }

    const [width, ...paths] = vector;
    const scale = 72 * (sizes[name] || 1) / width;
    ctx.fillStyle = '#fff';
    ctx.translate(54, 54);
    ctx.scale(name === 'view_sidebar' ? -scale : scale, scale);
    ctx.translate(-width / 2, -width / 2);
    for (const data of paths) ctx.fill(new Path2D(data));
    return canvas.toDataURL() + '#tce-settings-' + name;
}
