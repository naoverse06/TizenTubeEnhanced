// SPDX-License-Identifier: GPL-3.0-only

import { startRuntime } from './tvRuntime.mjs';

export function startResponses(settings = {}, globals = {}) {
    // The hooks replace JSON methods. Keep each TV's globals isolated from Node and other tests.
    const client = { JSON: { parse: JSON.parse } };
    const tv = {
        localStorage: { 'ytaf-configuration': JSON.stringify(settings) },
        require: () => ({ t: key => key }),
        addEventListener() {},
        ...globals,
        _yttv: { client, ...globals._yttv }
    };
    const api = startRuntime(tv, tv);
    const parse = data => client.JSON.parse(JSON.stringify(data));
    return { tv, parse, ...api };
}
