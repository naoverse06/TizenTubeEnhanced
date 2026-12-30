import { configRead, configChangeEmitter } from '../config.js';

let style;

export function watchThemeColors() {
    updateStyle();
    configChangeEmitter.addEventListener('configChange', ({ detail }) => {
        if (detail.key === 'focusContainerColor' || detail.key === 'routeColor') updateStyle();
    });
}

function updateStyle() {
    const sidebar = configRead('focusContainerColor');
    const page = configRead('routeColor');
    const rules = [];
    if (sidebar && CSS.supports('color', sidebar)) {
        rules.push(`ytlr-guide-response yt-focus-container { background-color: ${sidebar}; }`);
    }
    if (page && CSS.supports('color', page)) {
        rules.push(`#container { background-color: ${page} !important; }`);
    }

    if (!rules.length) {
        style?.remove();
        style = undefined;
        return;
    }
    if (!style) {
        style = document.createElement('style');
        const nonce = document.querySelector('style[nonce]')?.nonce;
        if (nonce) style.nonce = nonce;
        document.head.appendChild(style);
    }
    style.textContent = rules.join('\n');
}
