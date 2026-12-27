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
        // A slow Pages response can arrive after the APK fallback has already started.
        intro: "if (window.__tceStarted) return; window.__tceStarted = true;",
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
