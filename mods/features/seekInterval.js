import { configRead } from '../config.js';

let previewAt;
let heldKey;
let restoreSeek;

// YouTube exports its absolute preview helper under a different name in each build.
// It handles clip boundaries and live windows without committing the seek.
function findPreview() {
    return Object.values(window._yttv || {}).find(value => {
        if (typeof value !== 'function') return false;
        const source = value.toString();
        return source.includes('.progress.current') &&
            /['"]rw['"],\s*['"]touch['"]/.test(source) &&
            /['"]fw['"],\s*['"]touch['"]/.test(source);
    });
}

export function resetSeekKey() {
    restoreSeek?.();
    heldKey = null;
}

export function handleSeekKey(event) {
    const { keyCode, type } = event;
    if (type === 'keyup' && heldKey === keyCode) resetSeekKey();
    if (type !== 'keydown' || heldKey === keyCode || event.repeat) return;
    if (![37, 39, 227, 228, 74, 76].includes(keyCode)) return;
    resetSeekKey();

    const seconds = configRead('seekInterval');
    if (seconds !== 5 && seconds !== 15) return;
    const service = document.querySelector('ytlr-progress-bar')?.__instance?.seek;
    if (typeof service?.seek !== 'function') return;
    if (!previewAt) previewAt = findPreview();
    if (!previewAt) return;

    // Only replace the first relative step. YouTube still decides whether the key
    // moves focus, opens the bar or seeks, and handles acceleration on repeats.
    const original = service.seek;
    heldKey = keyCode;
    restoreSeek = () => {
        service.seek = original;
        restoreSeek = null;
    };
    service.seek = function (direction) {
        restoreSeek();
        const current = this.progress?.current;
        if (!Number.isFinite(current) || (direction !== 'forward' && direction !== 'rewind')) {
            return original.apply(this, arguments);
        }
        return previewAt(this, current + (direction === 'forward' ? seconds : -seconds));
    };
}
