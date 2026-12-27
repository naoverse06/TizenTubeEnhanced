// SPDX-License-Identifier: GPL-3.0-only

import { createHash } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';

const site = 'https://naoverse06.github.io/TizenTubeEnhanced/v1/';
const origin = 'https://www.youtube.com';

async function request(url, method = 'GET') {
    const response = await fetch(url, {
        method, headers: { Origin: origin }, redirect: 'error', signal: AbortSignal.timeout(15000)
    });
    if (response.status !== 200) throw Error(`${method} ${url} returned ${response.status}`);
    return response;
}

function verifyCors(response, method) {
    if (!['*', origin].includes(response.headers.get('access-control-allow-origin'))) {
        throw Error(`The ${method} response does not allow the TV origin.`);
    }
}

export async function verifyDelivery(base, expectedHash, expectedCommit) {
    // Both the anonymous script GET and the independent HEAD probe use CORS.
    const url = new URL('userScript.js', base);
    verifyCors(await request(url, 'HEAD'), 'HEAD');

    const query = '?v=' + Date.now() + '.000000';
    const info = await (await request(new URL('manifest.json' + query, base))).json();
    if (info.commit !== expectedCommit || info.sha256 !== expectedHash) {
        throw Error('Manifest does not match the intended release.');
    }
    const response = await request(url + query);
    verifyCors(response, 'GET');
    if (!/^(application|text)\/javascript(?:\s*;|$)/i.test(response.headers.get('content-type') || '')) {
        throw Error('Expected JavaScript content type.');
    }
    const bytes = Buffer.from(await response.arrayBuffer());
    if (info.bytes !== bytes.length || createHash('sha256').update(bytes).digest('hex') !== expectedHash) {
        throw Error('Delivered script does not match the expected bytes.');
    }
}

if (import.meta.main) {
    const [hash, revision] = process.argv.slice(2);
    if (!/^[a-f0-9]{64}$/.test(hash) || !/^[a-f0-9]{40}$/.test(revision)) {
        throw Error('Expected the SHA-256 and full commit ID from the build.');
    }
    for (let attempt = 1; ; attempt++) {
        try {
            await verifyDelivery(site, hash, revision);
            console.log(`Verified ${site}userScript.js (${revision})`);
            break;
        } catch (error) {
            if (attempt >= 8) throw error;
            console.warn(error.message);
            await wait(15000);
        }
    }
}
