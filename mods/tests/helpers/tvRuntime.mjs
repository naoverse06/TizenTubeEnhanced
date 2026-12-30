// SPDX-License-Identifier: GPL-3.0-only

import { fileURLToPath } from 'node:url';
import { runInNewContext, Script } from 'node:vm';
import { rollup } from 'rollup';
import { string } from 'rollup-plugin-string';

// Compile the real startup and command graph once, then isolate each TV's globals.
const bundle = await rollup({
    input: fileURLToPath(new URL('./tvEntry.mjs', import.meta.url)),
    plugins: [string({ include: '**/*.svg' })],
    external: ['i18next', 'qrcode-npm'],
    onwarn(warning, warn) {
        if (warning.code === 'CIRCULAR_DEPENDENCY') throw new Error(warning.message);
        warn(warning);
    }
});
const { output: [entry] } = await bundle.generate({ format: 'cjs', exports: 'named' });
await bundle.close();
const script = new Script(entry.code, { filename: 'tv-entry.js' });

export function startRuntime(window, globals) {
    window.JSON ??= runInNewContext('JSON');
    const exports = {};
    script.runInNewContext({
        document: {}, addEventListener() {}, setInterval() {}, setTimeout() {},
        MutationObserver: class { observe() {} }, CustomEvent, structuredClone,
        ...globals, exports, window, JSON: window.JSON
    });
    return exports;
}
