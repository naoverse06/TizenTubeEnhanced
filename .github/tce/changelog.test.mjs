// SPDX-License-Identifier: GPL-3.0-only

import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { preview } from './changelog.mjs';

const commit = message => ({ message, hash: 'a'.repeat(40) });

test('the commit hook checks the subject, ignores Git comments and leaves real merges alone', t => {
    const cwd = mkdtempSync(join(tmpdir(), 'tce-msg-'));
    t.after(() => rmSync(cwd, { recursive: true, force: true }));
    execFileSync('git', ['init', '--quiet'], { cwd });
    const run = message => {
        writeFileSync(join(cwd, 'message'), message);
        return spawnSync(process.execPath, [join(import.meta.dirname, 'commit-message.cjs'), 'message'],
            { cwd, encoding: 'utf8' });
    };
    assert.equal(run('# comment\n\nfix(tv): Restore playback\n\nBody').status, 0);
    assert.match(run('fix: Missing scope').stderr, /type\(scope\)/);
    assert.equal(run('Merge something').status, 1);
    writeFileSync(join(cwd, '.git', 'MERGE_HEAD'), 'a'.repeat(40));
    assert.equal(run('Merge something').status, 0);
});

test('the APK planner can read the release type and the note body without a dated heading', () => {
    const json = execFileSync(process.execPath, [
        'changelog.mjs', '--json', '--message', 'fix(tv): Restore playback'
    ], { cwd: import.meta.dirname, encoding: 'utf8' });
    const result = JSON.parse(json);
    assert.equal(result.bump, 'patch');
    assert.match(result.notes, /^### Bug Fixes$/m);
    assert.match(result.notes, /Restore playback/);
    assert.doesNotMatch(result.notes, /Unreleased/);
});

test('TCE improvements appear in the patch notes alongside fixes', async () => {
    const { bump, notes } = await preview([
        commit('improve(settings): Clarify the preview option'),
        commit('fix(player): Restore playback'),
        commit('docs(readme): Explain local builds')
    ]);
    assert.equal(bump, 'patch');
    assert.match(notes, /^### Improvements$/m);
    assert.match(notes, /Clarify the preview option/);
    assert.match(notes, /Restore playback/);
    assert.doesNotMatch(notes, /Explain local builds/);
});

test('features, breaking changes and maintenance are distinguished', async () => {
    const feature = await preview([commit('feat(tv): Add subtitles')], 'TizenTubeCobaltEnhanced');
    assert.equal(feature.bump, 'minor');
    assert.match(feature.notes, /^### Features$/m);
    assert.match(feature.notes, /TizenTubeCobaltEnhanced\/commit\//);
    const breaking = await preview([commit('improve(api): Replace the bridge\n\nBREAKING CHANGE: Require the new bridge')]);
    assert.equal(breaking.bump, 'major');
    assert.match(breaking.notes, /Require the new bridge/);
    const maintenance = ['chore', 'refactor', 'docs'].map(type => commit(type + '(dev): Update tools'));
    assert.deepEqual(await preview(maintenance), { bump: null, notes: '' });
});

test('invalid TCE subjects cannot silently disappear from the notes', async () => {
    for (const message of ['fix: Missing scope', 'perf(tv): Tune player', 'feat(tv): lowercase',
        'fix(updater): Update.', 'fix(tv):  Extra space', 'docs(): Missing scope']) {
        await assert.rejects(preview([commit(message)]), /type\(scope\)/);
    }
});
