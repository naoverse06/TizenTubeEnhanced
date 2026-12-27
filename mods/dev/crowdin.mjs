// SPDX-License-Identifier: GPL-3.0-only

import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, readdir, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

const resources = fileURLToPath(new URL('../translations/resources/', import.meta.url));
const staging = fileURLToPath(new URL('../dist/crowdin/', import.meta.url));
const config = new URL('../../crowdin.yml', import.meta.url);
const read = async path => JSON.parse(await readFile(path, 'utf8'));
const encode = value => JSON.stringify(value, null, 4) + '\n';
const marker = 'download-source.txt';

function sourceId(english) {
    const { GITHUB_RUN_ID, GITHUB_RUN_ATTEMPT } = process.env;
    return createHash('sha256').update(JSON.stringify([GITHUB_RUN_ID, GITHUB_RUN_ATTEMPT, english])).digest('hex');
}

export async function prepare(source, stage, seed) {
    const locales = join(stage, 'locales');
    await mkdir(locales, { recursive: true });
    if ((await readdir(locales)).length) throw Error('Use an empty Crowdin staging folder');
    if ((await readdir(stage)).includes(marker)) throw Error('Previous Crowdin download is still pending');
    await copyFile(config, join(stage, 'crowdin.yml'));
    for (const file of await readdir(source)) {
        if (!file.endsWith('.json') || (!seed && file !== 'en.json')) continue;
        const strings = await read(join(source, file));
        delete strings.__contributors;
        await writeFile(join(file === 'en.json' ? stage : locales, file), encode(strings));
    }
    if (!seed) {
        const english = await read(join(stage, 'en.json'));
        await writeFile(join(stage, marker), sourceId(english), { flag: 'wx' });
    }
}

function merge(reference, current, incoming, path) {
    if (typeof reference === 'string') {
        // Crowdin keeps untranslated i18next keys as "" even with --skip-untranslated-strings.
        if (incoming === '') return current;
        const vars = value => [...value.matchAll(/{{([^{}]+)}}/g)].map(m => m[1].trim()).sort();
        if (typeof incoming !== 'string' || !incoming.trim() ||
            /{{|}}/.test(incoming.replace(/{{[^{}]+}}/g, '')) ||
            JSON.stringify(vars(reference)) !== JSON.stringify(vars(incoming))) {
            throw Error('Invalid translation or variables at ' + path);
        }
        return incoming;
    }
    if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) {
        throw Error('Invalid translation group at ' + path);
    }
    const updates = {};
    for (const [key, value] of Object.entries(incoming)) {
        if (!Object.hasOwn(reference, key) || key === '__contributors' || key === '__proto__') {
            throw Error('Unknown key at ' + path + '.' + key);
        }
        const previous = current?.[key];
        const translated = merge(reference[key], previous, value, path + '.' + key);
        if (translated !== previous) updates[key] = translated;
    }
    return Object.keys(updates).length ? { ...current, ...updates } : current;
}

// Validate the entire download before writing any language file.
export async function importTranslations(source, stage) {
    const english = await read(join(source, 'en.json'));
    delete english.__contributors;
    const stamp = await readFile(join(stage, marker), 'utf8').catch(error => {
        if (error.code !== 'ENOENT') throw error;
    });
    if (stamp !== sourceId(english)) throw Error('Missing or stale Crowdin download');
    // Keys and variables can stay unchanged when the meaning of the English text changes.
    for (const folder of ['source-before', 'source-after']) {
        const remote = await read(join(stage, folder, 'en.json'));
        if (!isDeepStrictEqual(remote, english)) {
            throw Error('Crowdin English differs from dev (' + folder + '). Check upload-english before retrying.');
        }
    }
    const locales = join(stage, 'locales');
    const allowed = new Set(await readdir(source));
    const pending = [];
    for (const entry of await readdir(locales, { withFileTypes: true })) {
        const name = entry.name;
        if (!entry.isFile() || name === 'en.json' || !name.endsWith('.json') || !allowed.has(name)) {
            throw Error('Unexpected language file ' + name);
        }
        const path = join(source, name);
        const original = await readFile(path, 'utf8');
        const current = JSON.parse(original);
        const merged = merge(english, current, await read(join(locales, name)), name);
        if (merged !== current) {
            const indent = original.match(/\n([ \t]+)"/)?.[1] || '    ';
            const text = JSON.stringify(merged, null, indent) + (original.endsWith('\n') ? '\n' : '');
            pending.push([path, original.includes('\r\n') ? text.replaceAll('\n', '\r\n') : text]);
        }
    }
    for (const [path, data] of pending) await writeFile(path, data);
    return pending.length;
}

if (import.meta.main) {
    const mode = process.argv[2];
    // The workflow on main runs this script from dev and expects the existing directory name.
    const stage = join(staging, mode === 'seed' ? 'seed' : 'approved');
    if (mode === 'prepare' || mode === 'seed') {
        await prepare(resources, stage, mode === 'seed');
    } else if (mode === 'import') {
        const count = await importTranslations(resources, stage);
        await unlink(join(stage, marker));
        console.log('Changed languages', count);
    } else {
        throw Error('Expected prepare, seed or import');
    }
}
