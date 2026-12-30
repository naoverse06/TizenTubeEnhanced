#!/usr/bin/env node
// SPDX-License-Identifier: GPL-3.0-only

// The same file can run as .git/hooks/commit-msg without npm dependencies.
const { execFileSync } = require('node:child_process');
const { existsSync, readFileSync } = require('node:fs');

function checkSubject(message, hash) {
    const subject = message.split(/\r?\n/, 1)[0];
    const format = /^(feat|fix|improve|docs|refactor|chore)\([A-Za-z0-9][A-Za-z0-9._/-]*\): [A-Z].*$/;
    if (!format.test(subject) || /[.\s]$/.test(subject)) {
        const name = hash ? 'Commit ' + hash.slice(0, 10) : 'The commit';
        throw Error(name + ' must have a subject in the format "type(scope): Description".');
    }
}

module.exports = checkSubject;

if (require.main === module) {
    try {
        const merge = execFileSync('git', ['rev-parse', '--git-path', 'MERGE_HEAD'], { encoding: 'utf8' });
        if (!existsSync(merge.trim())) {
            const message = execFileSync('git', ['stripspace', '--strip-comments'], {
                input: readFileSync(process.argv[2]), encoding: 'utf8'
            });
            checkSubject(message);
        }
    } catch (error) {
        console.error(error.message);
        process.exitCode = 1;
    }
}
