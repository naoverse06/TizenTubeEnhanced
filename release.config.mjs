// SPDX-License-Identifier: GPL-3.0-only

// .github/tce/changelog.mjs only previews changes. No publishing, tag or backmerge plugins.
const preset = 'conventionalcommits';
const types = [
    { type: 'feat', section: '新機能' },
    { type: 'fix', section: '不具合修正' },
    { type: 'improve', section: '改善' },
    { type: 'docs', section: '文書', effect: 'hidden' },
    { type: 'refactor', section: '内部変更', effect: 'hidden' },
    { type: 'chore', section: '保守', effect: 'hidden' }
];

export default {
    // CLI defaults only. changelog.mjs reads plugins, and plan_release.py
    // selects the Android channel. Neither tool runs the publishing CLI.
    dryRun: true,
    branches: ['main', { name: 'dev', prerelease: true }],
    plugins: [
        ['@semantic-release/commit-analyzer', {
            preset, presetConfig: { types },
            releaseRules: [
                { breaking: true, release: 'major' },
                { type: 'improve', release: 'patch' }
            ]
        }],
        ['@semantic-release/release-notes-generator', { preset, presetConfig: { types } }]
    ]
};
