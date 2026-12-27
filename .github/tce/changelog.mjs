// SPDX-License-Identifier: GPL-3.0-only

import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { analyzeCommits } from '@semantic-release/commit-analyzer';
import { generateNotes } from '@semantic-release/release-notes-generator';
import checkSubject from './commit-message.cjs';
import config from '../../release.config.mjs';

const plugins = Object.fromEntries(config.plugins);

export async function preview(commits, repo = 'TizenTubeEnhanced') {
    for (const { message, hash } of commits) {
        checkSubject(message, hash);
    }
    const context = {
        commits, cwd: import.meta.dirname, logger: { log() {} },
        options: { repositoryUrl: 'https://github.com/naoverse06/' + repo },
        lastRelease: {}, nextRelease: { version: 'Unreleased' }
    };
    const bump = await analyzeCommits(plugins['@semantic-release/commit-analyzer'], context);
    const notes = bump ? await generateNotes(plugins['@semantic-release/release-notes-generator'], context) : '';
    return { bump, notes };
}

// Use the fork point, not the inherited v* tags or the upstream package version.
function history(cwd, fork, since) {
    const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8' });
    const base = git('rev-parse', '--verify', '--end-of-options', (since || fork) + '^{commit}').trim();
    git('merge-base', '--is-ancestor', fork, base);
    git('merge-base', '--is-ancestor', base, 'HEAD');
    const upstream = git('for-each-ref', '--format=%(objectname)', 'refs/remotes/upstream/main').trim();
    const log = git('log', '--no-merges', '-z', '--format=%H%n%B', base + '..HEAD',
        ...(upstream ? ['^' + upstream] : []), '--');
    return log.split('\0').filter(Boolean).map(entry => {
        const [hash, ...lines] = entry.split('\n');
        return { hash, message: lines.join('\n') };
    });
}

if (import.meta.main) {
    const { values: { apk, since, message, json } } = parseArgs({ options: {
        apk: { type: 'string' }, since: { type: 'string' }, message: { type: 'string' },
        json: { type: 'boolean' }
    } });
    const repo = apk ? 'TizenTubeCobaltEnhanced' : 'TizenTubeEnhanced';
    const cwd = apk ? resolve(apk) : resolve(import.meta.dirname, '../..');
    const fork = apk ? '295b61e59a11716d0e2050a018b0ae7ac2b90c90' : 'f99945a84ff767bf14ad8c1146e8e3fd49a3d628';
    try {
        const commits = message === undefined ? history(cwd, fork, since) : [{ message }];
        const { bump, notes } = await preview(commits, repo);
        if (json) {
            // The APK planner supplies a single version heading for both repositories.
            console.log(JSON.stringify({ bump, notes: notes.replace(/^#+ Unreleased\b.*\n/, '').trim() }));
        } else {
            console.log('# ' + repo + ' (' + (bump || '変更なし') + ')\n');
            console.log(notes || '変更履歴の対象となるコミットはありません。');
        }
    } catch (error) {
        console.error(error.message);
        process.exitCode = 1;
    }
}
