import { string } from 'rollup-plugin-string';
import terser from '@rollup/plugin-terser';
import getBabelOutputPlugin from '@rollup/plugin-babel';
import { nodeResolve } from '@rollup/plugin-node-resolve';
import commonjs from '@rollup/plugin-commonjs';
import replace from '@rollup/plugin-replace';
import json from '@rollup/plugin-json';

export default {
    input: "userScript.js",
    output: {
        file: "../dist/userScript.js",
        format: "iife",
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
    },
    plugins: [
        // Keep embedded text assets byte-identical in Windows and Pages builds.
        {
            name: 'normalize-asset-line-endings',
            transform(code, id) {
                if (id.endsWith('.css') || id.endsWith('.svg')) return code.replace(/\r\n/g, '\n');
            }
        },
        json(),
        string({
            include: ['**/*.css', '**/*.svg'],
        }),
        nodeResolve({
            browser: true,
            preferBuiltins: false,
        }),
        commonjs({
            include: [/node_modules/, /mods/],
            transformMixedEsModules: true,
        }),
        getBabelOutputPlugin({
            babelHelpers: 'bundled',
            presets: [
                ['@babel/preset-env', {
                    targets: 'Chrome 47',
                }],
            ],
        }),
        terser({
            ecma: '5',
            mangle: true,
        }),
        replace({
            '\uFFFF': '\u0000',
        })
    ]
};
