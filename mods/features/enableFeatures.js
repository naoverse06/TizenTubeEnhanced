import { configRead, configChangeEmitter } from '../config.js';

const previewKey = 'ENABLE_PREVIEWS_WITH_SOUND';
let override;

function updatePreviews() {
    const enabled = configRead('enablePreviews');
    if (enabled == null) {
        if (override && override.map.get(previewKey) === override.applied) {
            override.map.set(previewKey, override.original);
        }
        override = undefined;
        return;
    }

    if (!window._yttv) return setTimeout(updatePreviews, 250);
    const map = Object.values(window._yttv).find(item => item instanceof Map && item.has(previewKey));
    if (!map) return;
    if (override?.map !== map || map.get(previewKey) !== override.applied) {
        override = { map, original: map.get(previewKey) };
    }
    override.applied = enabled;
    map.set(previewKey, enabled);
}

configChangeEmitter.addEventListener('configChange', ({ detail }) => {
    if (detail.key === 'enablePreviews') updatePreviews();
});

if (document.readyState === 'complete') updatePreviews();
else window.addEventListener('load', updatePreviews);
