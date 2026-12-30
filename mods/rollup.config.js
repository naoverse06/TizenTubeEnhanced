import { string } from 'rollup-plugin-string';
import terser from '@rollup/plugin-terser';
import { nodeResolve } from '@rollup/plugin-node-resolve';
import commonjs from '@rollup/plugin-commonjs';
import json from '@rollup/plugin-json';
import { startupGuard } from './delivery/startupGuard.mjs';

export default {
    input: "userScript.js",
    output: {
        file: "../dist/userScript.js",
        format: "iife",
        ...startupGuard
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
        terser({ ecma: 2020 })
    ]
};
