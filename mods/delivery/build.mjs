// SPDX-License-Identifier: GPL-3.0-only

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Script } from 'node:vm';
import { rollup } from 'rollup';
import buildConfig from '../rollup.config.js';

process.chdir(fileURLToPath(new URL('../', import.meta.url)));
const site = 'dist/tce-pages';
const pkg = JSON.parse(await readFile('../package.json', 'utf8'));
const source = 'https://github.com/naoverse06/TizenTubeEnhanced';
const release = process.argv.includes('--release');
let commit = null;
if (release) {
    const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
    if (git('status', '--porcelain', '--untracked-files=normal', '--', '..')) {
        throw Error('Use a clean checkout for a release.');
    }
    commit = git('rev-parse', 'HEAD');
}

const { output, ...config } = buildConfig;
// A Crowdin import can advance dev while the build PC stays on its own branch.
// Read only the approved JSON data from Git. Keep build scripts and plugins local.
const translations = process.env.TCE_TRANSLATIONS_REVISION;
if (translations) {
    if (release || !/^[0-9a-f]{40}$/.test(translations)) throw Error('Invalid APK translation revision.');
    const git = (...args) => execFileSync('git', args, { encoding: 'utf8' });
    const changed = new Set(git('diff', '--relative', '--name-only', '-z', 'HEAD', translations,
        '--', 'translations/resources').split('\0').filter(Boolean));
    config.plugins = [{
        name: 'apk-translations',
        load(id) {
            const file = relative(process.cwd(), id).split(sep).join('/');
            if (!changed.has(file)) return null;
            if (!/^translations\/resources\/(?!en\.json$)[A-Za-z0-9-]+\.json$/.test(file)) {
                throw Error('Only translated resources may be supplied by Crowdin.');
            }
            return git('show', translations + ':mods/' + file);
        }
    }, ...config.plugins];
}
const bundle = await rollup(config);
let script;
try {
    const { output: files } = await bundle.generate(output);
    if (files.length !== 1 || files[0].type !== 'chunk' || !files[0].isEntry) {
        throw Error('Expected a single self-contained userscript.');
    }
    script = files[0].code;
} finally {
    await bundle.close();
}

new Script(script);
if (!script.includes('naoverse06/TizenTubeCobaltEnhanced') || !script.includes('TceUpdater') ||
    /__APK_UPDATES_ENABLED__|api\.github\.com\/repos\/reisxd\/TizenTubeCobalt|InstallAppFromURL/.test(script)) {
    throw Error('Invalid bundle or upstream APK updater is still present.');
}

const body = Buffer.from(script);
const sha256 = createHash('sha256').update(body).digest('hex');
const manifest = { version: pkg.version, commit, sha256, bytes: body.length };
const revision = commit ? `${source}/tree/${commit}` : source;
const index = `<!doctype html>
<html lang="ja">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>TizenTube Enhanced</title>
<h1>TizenTube Enhanced</h1>
<p>TizenTube Cobalt Enhanced 用の JavaScript 配布先です。</p>
<p><a href="v1/manifest.json">配布情報</a> · <a href="v1/userScript.js">JavaScript</a> · <a href="${revision}">ソースコード</a> · <a href="LICENSE.txt">GPL-3.0</a></p>
</html>
`;

// Keep Pages under mods/, which is excluded from the upstream npm package.
await mkdir('dist', { recursive: true });
await mkdir(site, { recursive: !release });
await mkdir(`${site}/v1`, { recursive: true });
await writeFile(`${site}/v1/userScript.js`, body);
await writeFile(`${site}/v1/manifest.json`, JSON.stringify(manifest, null, 2) + '\n');
await writeFile(`${site}/index.html`, index);
await copyFile('../LICENSE', `${site}/LICENSE.txt`);
console.log(JSON.stringify(manifest, null, 2));
