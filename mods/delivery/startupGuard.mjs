// SPDX-License-Identifier: GPL-3.0-only

// Wrap the entire generated script, including modules with import-time effects.
export const startupGuard = {
    // Blink runs the network script in a script element. Android evaluates the asset directly.
    intro: `
        if (window.__tceStarted || window.__tceStarting) return;
        const tceScript = window.document && window.document.currentScript;
        const tceRemote = tceScript && tceScript.id === 'tce-userscript';
        if (tceRemote && window.__tceFallback) return;
        const tceRetry = 'tce-use-bundled-once';
        const canRetry = tceRemote && window.TceScript && typeof window.TceScript.load === 'function';
        if (canRetry) {
            try {
                if (window.sessionStorage.getItem(tceRetry)) {
                    window.sessionStorage.removeItem(tceRetry);
                    return;
                }
                window.sessionStorage.setItem(tceRetry, '1');
            } catch (_) {
                // Let Blink select the asset before installing hooks if a safe retry is impossible.
                return;
            }
        } else if (window.__tceFallback) {
            try { window.sessionStorage.removeItem(tceRetry); } catch (_) {}
        }
        window.__tceStarting = true;
        try {
    `,
    // Partially installed hooks and listeners cannot safely be installed again in the same page.
    outro: `
            window.__tceStarted = true;
        } finally {
            delete window.__tceStarting;
            if (canRetry) {
                if (window.__tceStarted) {
                    window.sessionStorage.removeItem(tceRetry);
                } else {
                    window.__tceFallback = true;
                    window.location.reload();
                }
            }
        }
    `,
};
