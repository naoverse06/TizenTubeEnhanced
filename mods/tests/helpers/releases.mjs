// SPDX-License-Identifier: GPL-3.0-only

export const installed = { version: '1.9.0', code: 40, abi: 'armeabi-v7a' };
export const repo = 'naoverse06/TizenTubeCobaltEnhanced';
export const hash = 'ab'.repeat(32);
export function release(version, code) {
    return {
        tag_name: 'v' + version, draft: false, prerelease: version.includes('-dev.'),
        published_at: '2026-12-01T00:00:00Z', body: '## Notes',
        assets: ['arm64-v8a', 'armeabi-v7a'].map(abi => {
            const name = `TCE-${code}-${abi}.apk`;
            return {
                name, size: 1024, state: 'uploaded', digest: 'sha256:' + (abi === installed.abi ? hash : 'cd'.repeat(32)),
                browser_download_url: `https://github.com/${repo}/releases/download/v${version}/${name}`
            };
        })
    };
}
export const stable = release('1.10.0', 41);
export const preview = release('1.11.0-dev.10', 43);
