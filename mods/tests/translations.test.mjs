// SPDX-License-Identifier: GPL-3.0-only

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import json from '@rollup/plugin-json';
import { createInstance } from 'i18next';
import { rollup } from 'rollup';
import { importTranslations, prepare } from '../dev/crowdin.mjs';

const root = new URL('../translations/resources/', import.meta.url);
const files = (await readdir(root)).filter(file => file.endsWith('.json')).sort();
const appName = 'TizenTube Cobalt Enhanced';

test('Crowdin rejects seed data, old unmarked downloads and a changed English source', async t => {
    const source = await mkdtemp(join(tmpdir(), 'tce-stale-'));
    t.after(() => rm(source, { recursive: true, force: true }));
    const ja = join(source, 'ja.json');
    const en = join(source, 'en.json');
    await writeFile(ja, '{}');
    await writeFile(en, '{"text":"Current"}');
    const seed = join(source, 'seed');
    const old = join(source, 'old');
    const download = join(source, 'download');
    await prepare(source, seed, true);
    await mkdir(join(old, 'locales'), { recursive: true });
    await copyFile(en, join(old, 'en.json'));
    await prepare(source, download, false);
    await writeFile(en, '{"text":"Revised"}');
    for (const folder of [seed, old, download]) {
        await writeFile(join(folder, 'locales/ja.json'), '{"text":"Outdated translation"}');
        await assert.rejects(importTranslations(source, folder), /missing or stale/i);
        assert.equal(await readFile(ja, 'utf8'), '{}');
    }
});

test('Crowdin must have the same English text before and after downloading translations', async t => {
    const source = await mkdtemp(join(tmpdir(), 'tce-remote-'));
    t.after(() => rm(source, { recursive: true, force: true }));
    const stage = join(source, 'download');
    const ja = join(source, 'ja.json');
    const current = '{"text":"Show {{name}}","other":"Keep"}';
    const stale = '{"text":"Hide {{name}}","other":"Keep"}';
    await writeFile(join(source, 'en.json'), current);
    await writeFile(ja, '{}');
    await prepare(source, stage, false);
    await writeFile(join(stage, 'locales/ja.json'), '{"text":"{{name}} (hidden)"}');
    for (const folder of ['source-before', 'source-after']) await mkdir(join(stage, folder));
    for (const [before, after] of [[stale, current], [current, stale], [current, '{}']]) {
        await writeFile(join(stage, 'source-before/en.json'), before);
        await writeFile(join(stage, 'source-after/en.json'), after);
        await assert.rejects(importTranslations(source, stage), /Crowdin English/);
        assert.equal(await readFile(ja, 'utf8'), '{}');
    }
});

test('Crowdin empty strings preserve existing translations and leave missing keys absent', async t => {
    const source = await mkdtemp(join(tmpdir(), 'tce-empty-'));
    t.after(() => rm(source, { recursive: true, force: true }));
    const stage = join(source, 'download');
    const ar = join(source, 'ar.json');
    const current = { page: { title: 'Existing' } };
    await writeFile(ar, JSON.stringify(current));
    await writeFile(join(source, 'en.json'), JSON.stringify({
        common: { back: 'Back' }, page: { title: 'Title', message: 'Hi {{name}}' }
    }));
    await prepare(source, stage, false);
    for (const folder of ['source-before', 'source-after']) {
        await mkdir(join(stage, folder));
        await copyFile(join(stage, 'en.json'), join(stage, folder, 'en.json'));
    }
    const incoming = join(stage, 'locales/ar.json');
    const partial = { common: { back: '' }, page: { title: '', message: '' } };
    await writeFile(incoming, JSON.stringify(partial));
    assert.equal(await importTranslations(source, stage), 0);
    assert.deepEqual(JSON.parse(await readFile(ar, 'utf8')), current);

    partial.page.message = 'Hello {{name}}';
    await writeFile(incoming, JSON.stringify(partial));
    assert.equal(await importTranslations(source, stage), 1);
    assert.deepEqual(JSON.parse(await readFile(ar, 'utf8')), {
        page: { title: 'Existing', message: 'Hello {{name}}' }
    });
});

test('an empty English source cannot retire every translation', async t => {
    const source = await mkdtemp(join(tmpdir(), 'tce-empty-source-'));
    t.after(() => rm(source, { recursive: true, force: true }));
    await writeFile(join(source, 'en.json'), '{"__contributors":["credit"]}');
    await assert.rejects(prepare(source, join(source, 'download'), false), /empty English source/i);
});

test('a verified Crowdin import removes deleted English keys even in languages omitted from the download', async t => {
    const source = await mkdtemp(join(tmpdir(), 'tce-removed-'));
    t.after(() => rm(source, { recursive: true, force: true }));
    const stage = join(source, 'download');
    const en = join(source, 'en.json');
    const ja = join(source, 'ja.json');
    const es = join(source, 'es.json');
    const saved = {
        __contributors: ['credit'],
        page: { title: 'Existing', note: 'Keep', old: 'Removed' },
        previous: { old: 'Obsolete group' }
    };
    const english = { page: { title: 'Title', note: 'Note' }, another: { title: 'Other title' } };
    await writeFile(en, JSON.stringify(english));
    await writeFile(ja, JSON.stringify(saved));
    await writeFile(es, JSON.stringify(saved));
    const seed = join(source, 'seed');
    await prepare(source, seed, true);
    assert.deepEqual(JSON.parse(await readFile(join(seed, 'locales/ja.json'), 'utf8')), {
        page: { title: 'Existing', note: 'Keep' }
    });
    await prepare(source, stage, false);
    for (const folder of ['source-before', 'source-after']) {
        await mkdir(join(stage, folder));
        await copyFile(en, join(stage, folder, 'en.json'));
    }

    const incoming = join(stage, 'locales/ja.json');
    await writeFile(incoming, '{"page":{"old":"Outdated"}}');
    await assert.rejects(importTranslations(source, stage), /Unknown key/);
    for (const file of [ja, es]) assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), saved);

    await writeFile(incoming, '{"page":{"title":"Updated","note":""}}');
    assert.equal(await importTranslations(source, stage), 2);
    for (const file of [ja, es]) {
        assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), {
            __contributors: ['credit'], page: { title: file === ja ? 'Updated' : 'Existing', note: 'Keep' }
        });
    }
    assert.equal(await importTranslations(source, stage), 0);
    assert.deepEqual(JSON.parse(await readFile(en, 'utf8')), english);
});

test('Crowdin excludes credits, validates partial translations and keeps existing text', async t => {
    const temp = await mkdtemp(join(tmpdir(), 'tce-crowdin-'));
    t.after(() => rm(temp, { recursive: true, force: true }));
    const seed = join(temp, 'seed');
    await prepare(fileURLToPath(root), seed, true);
    const targets = files.filter(name => name !== 'en.json');
    assert.deepEqual((await readdir(join(seed, 'locales'))).sort(), targets);
    for (const name of files) {
        const copy = await readFile(join(seed, name === 'en.json' ? '' : 'locales', name), 'utf8');
        assert.ok(!('__contributors' in JSON.parse(copy)));
    }
    const original = { __contributors: ['credit'], page: { text: 'Old {{name}}', other: 'Keep this translation' } };
    const ja = join(temp, 'ja.json');
    await writeFile(ja, JSON.stringify(original));
    await writeFile(join(temp, 'en.json'), '{"__contributors":["credit"],"page":{"text":"Hi {{name}}","other":"Keep"}}');
    const stage = join(temp, 'download');
    await prepare(temp, stage, false);
    assert.deepEqual(await readdir(join(stage, 'locales')), []);
    for (const folder of ['source-before', 'source-after']) {
        await mkdir(join(stage, folder));
        await writeFile(join(stage, folder, 'en.json'), '{"page":{"other":"Keep","text":"Hi {{name}}"}}');
    }
    const incoming = join(stage, 'locales/ja.json');
    for (const invalid of [
        { page: { text: 'missing' } }, { page: { other: ' ' } }, { page: { other: null } },
        { page: '' }, { extra: '' }, { extra: 'x' }, { __contributors: 'x' }
    ]) {
        await writeFile(incoming, JSON.stringify(invalid));
        await assert.rejects(importTranslations(temp, stage), /Invalid translation|Unknown key/);
        assert.deepEqual(JSON.parse(await readFile(ja, 'utf8')), original);
    }
    await writeFile(incoming, '{"page":{"text":"Updated — {{name}}"}}');
    assert.equal(await importTranslations(temp, stage), 1);
    original.page.text = 'Updated — {{name}}';
    assert.deepEqual(JSON.parse(await readFile(ja, 'utf8')), original);
    assert.equal(await importTranslations(temp, stage), 0);
});

async function messages(file) {
    const result = new Map();
    function visit(value, path) {
        if (typeof value === 'string') {
            assert.ok(value.trim(), file + ' empty string at ' + path);
            assert.doesNotMatch(value, /\b(?:TCE|TT)\b|ТТ/, 'Abbreviated app name at ' + path);
            assert.doesNotMatch(value.replaceAll(appName, ''), /TizenTube|ТизенТубе/i,
                'Unexpected app name at ' + path);
            if (path === 'settings.options.updater.title') {
                assert.ok(value.includes(appName), 'Missing app name at ' + path);
            }
            const variables = [...value.matchAll(/{{([^{}]+)}}/g)].map(m => m[1].trim()).sort();
            assert.doesNotMatch(value.replace(/{{[^{}]+}}/g, ''), /{{|}}/, file + ' invalid variable at ' + path);
            assert.ok(!result.has(path), file + ' conflicting key ' + path);
            result.set(path, { value, variables });
            return;
        }
        assert.ok(value && typeof value === 'object' && !Array.isArray(value), file + ' invalid value at ' + path);
        for (const [key, child] of Object.entries(value)) {
            if (!path && key === '__contributors') continue;
            visit(child, path ? path + '.' + key : key);
        }
    }
    visit(JSON.parse(await readFile(new URL(file, root), 'utf8')), '');
    return result;
}

function displayedMessage(i18next, key, lng) {
    // Match the Updates heading in ui/settings/settingsMenu.js.
    if (key === 'settings.options.updater.label' &&
        !i18next.exists(key, { lng, fallbackLng: false })) {
        key = key.replace(/\.label$/, '.title');
    }
    return i18next.t(key, { lng, returnDetails: true });
}

function reportFallbacks(t, i18next, reference) {
    // Use the registered languages (e.g. da for dk.json) and the TV's actual lookup order.
    const languages = Object.keys(i18next.options.resources);
    assert.equal(languages.length, files.length);
    const englishByKey = new Map();
    let direct = 0;
    let english = 0;
    let regional = 0;
    for (const lng of languages) {
        if (lng === 'en') continue;
        for (const key of reference.keys()) {
            const { usedLng, usedKey } = displayedMessage(i18next, key, lng);
            assert.equal(typeof i18next.getResource(usedLng, 'translation', usedKey), 'string', lng + ' ' + key);
            if (usedLng === lng) {
                direct++;
            } else if (usedLng === 'en') {
                english++;
                englishByKey.set(key, (englishByKey.get(key) ?? 0) + 1);
            } else {
                regional++;
                t.diagnostic('Language fallback ' + lng + ' -> ' + usedLng + ' for ' + key);
            }
        }
    }
    t.diagnostic(languages.length + ' languages, ' + reference.size + ' messages');
    t.diagnostic(`Translations by source (direct ${direct}, parent language ${regional}, English ${english})`);
    for (const [key, count] of englishByKey) t.diagnostic(`English fallback count for ${key} = ${count}`);
}

test('menu counts use the translated title before English and prefer a new short label', async () => {
    const i18next = createInstance();
    await i18next.init({ lng: 'es-419', fallbackLng: 'en', resources: {} });
    const section = 'settings.options.updater';
    const label = section + '.label';
    const title = section + '.title';
    i18next.addResource('en', 'translation', label, 'Short');
    i18next.addResource('en', 'translation', title, 'Full title');
    const check = (language, key) => {
        const result = displayedMessage(i18next, label, 'es-419');
        assert.equal(result.usedLng, language);
        assert.equal(result.usedKey, key);
        assert.equal(result.res, i18next.t(label, { fallbackLng: false, defaultValue: i18next.t(title) }));
    };
    check('en', title);
    i18next.addResource('es', 'translation', title, 'Título completo');
    check('es', title);
    i18next.addResource('es', 'translation', label, 'Corto');
    check('es', label);
    i18next.addResource('es-419', 'translation', label, 'Breve');
    check('es-419', label);
});

test('the clock follows time zone changes and keeps the selected localized format', async t => {
    const bundle = await rollup({ input: fileURLToPath(new URL('../ui/clock.js', import.meta.url)) });
    t.after(() => bundle.close());
    const { output: [script] } = await bundle.generate({ format: 'iife' });
    const previousZone = process.env.TZ;
    t.after(() => {
        if (previousZone === undefined) delete process.env.TZ;
        else process.env.TZ = previousZone;
    });
    process.env.TZ = 'Asia/Tokyo';
    t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: Date.parse('2026-01-01T05:05:30Z') });
    function clock(isClock12HourFormat, clockShowSeconds) {
        const settings = { enableClock: true, isClock12HourFormat, clockShowSeconds, clockHideWhenVideoPlaying: false };
        const localStorage = { 'ytaf-configuration': JSON.stringify(settings) };
        const element = () => ({ style: {}, appendChild(child) { this.child = child; } });
        const document = { body: element(), createElement: element, getElementById() {}, querySelector() {} };
        runInNewContext(script.code, {
            window: { localStorage, yt: { config_: { HL: 'ja' } }, navigator: { language: 'en-US' } },
            document, Date, setInterval
        });
        return document.body.child.child;
    }
    const twelveHour = clock(true, false);
    const withSeconds = clock(false, true);
    assert.equal(twelveHour.textContent, '午後02:05');
    assert.equal(withSeconds.textContent, '14:05:30');
    process.env.TZ = 'Asia/Singapore';
    t.mock.timers.tick(1000);
    assert.equal(twelveHour.textContent, '午後01:05');
    assert.equal(withSeconds.textContent, '13:05:31');
    t.mock.timers.setTime(new Date(2026, 0, 2, 0, 5).getTime());
    assert.equal(clock(true, true).textContent, '午前12:05:00');
    assert.equal(clock(false, false).textContent, '00:05');
});

test('the TV uses the YouTube or device language and falls back to English for missing messages', async t => {
    const bundle = await rollup({
        input: fileURLToPath(new URL('../translations/index.js', import.meta.url)),
        external: ['i18next'],
        plugins: [json()]
    });
    try {
        const imports = new Set(bundle.watchFiles);
        for (const file of files) {
            assert.ok(imports.has(fileURLToPath(new URL(file, root))), 'Not imported: ' + file);
        }
        const { output: [script] } = await bundle.generate({
            format: 'iife', name: 'tvTranslations', globals: { i18next: 'i18next' }
        });
        const reference = await messages('en.json');
        const english = createInstance();
        runInNewContext(script.code, {
            i18next: english, window: { yt: { config_: { HL: 'en-US' } } }, navigator: { language: 'ja-JP' }
        });
        for (const key of reference.keys()) {
            const { usedLng, res } = displayedMessage(english, key, english.language);
            assert.equal(usedLng, 'en', key);
            assert.doesNotMatch(res, /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u, key);
        }

        const i18next = createInstance();
        runInNewContext(script.code, {
            i18next, window: { yt: { config_: { HL: 'ja' } } }, navigator: { language: 'zh-HK' }
        });
        reportFallbacks(t, i18next, reference);
        i18next.addResource('en', 'translation', 'newMessage', 'New message');
        assert.equal(i18next.t('newMessage'), 'New message');
        i18next.addResource('ja', 'translation', 'newMessage', 'ja');
        assert.equal(i18next.t('newMessage'), 'ja');

        assert.equal(i18next.hasResourceBundle('tlh', 'translation'), false);
        assert.equal(i18next.t('newMessage', { lng: 'tlh' }), 'New message');

        for (const [language, locale] of [
            ['hi-IN', 'hi'], ['zh-HK', 'zh-HK'], ['th-TH', 'th'], ['fil-PH', 'fil'],
            ['bn-BD', 'bn'], ['ur-PK', 'ur'], ['nl-NL', 'nl'], ['ms-MY', 'ms'],
            ['fa-IR', 'fa'], ['ta-IN', 'ta'], ['te-IN', 'te'], ['mr-IN', 'mr'],
            ['sw-KE', 'sw'], ['gu-IN', 'gu'], ['kn-IN', 'kn'], ['ml-IN', 'ml'],
            ['sv-SE', 'sv'], ['nb-NO', 'nb'], ['no', 'nb'], ['no-NO', 'nb']
        ]) {
            const tv = createInstance();
            runInNewContext(script.code, { i18next: tv, window: {}, navigator: { language } });
            assert.ok(tv.hasResourceBundle(locale, 'translation'), language);
            tv.addResource(locale, 'translation', 'newMessage', locale);
            assert.equal(tv.t('newMessage'), locale, language);
        }
    } finally {
        await bundle.close();
    }
});

// A retired translation must be unchanged since it was last saved, when the
// English key still existed. A shallow checkout may start after the deletion.
function savedTranslations(file) {
    function git(...args) {
        const result = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
        return result.status === 0 ? result.stdout.trim() : '';
    }
    const [revision, parent] = git('log', '-1', '--format=%H %P', '--', file).split(' ');
    if (!revision) return () => false;
    const saved = JSON.parse(git('show', revision + ':./' + file));
    const boundary = !parent && git('rev-parse', '--is-shallow-repository') === 'true';
    const english = boundary ? null : JSON.parse(git('show', revision + ':./en.json'));
    return (key, value) => {
        const lookup = data => key.split('.').reduce((entry, part) => entry?.[part], data);
        return lookup(saved) === value && (boundary || typeof lookup(english) === 'string');
    };
}

test('translated strings preserve the English keys and variables', async t => {
    const reference = await messages('en.json');
    assert.ok(reference.size && files.includes('ja.json'));
    const problems = [];
    const retired = new Set();
    for (const file of files) {
        if (file === 'en.json') continue;
        let localized, wasTranslated;
        try {
            localized = await messages(file);
        } catch (error) {
            problems.push(file + ' ' + error.message);
            continue;
        }
        for (const [key, { value, variables }] of localized) {
            const expected = reference.get(key)?.variables;
            if (!expected) {
                wasTranslated ??= savedTranslations(file);
                if (wasTranslated(key, value)) retired.add(key);
                else problems.push(file + ' unknown key ' + key);
            } else if (JSON.stringify(variables) !== JSON.stringify(expected)) {
                problems.push(file + ' variables at ' + key + ' [' + variables + '] / en [' + expected + ']');
            }
        }
    }
    if (retired.size) t.diagnostic(retired.size + ' retired keys pending Crowdin import');
    assert.equal(problems.length, 0, problems.join('\n'));
});
