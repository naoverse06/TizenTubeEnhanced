// SPDX-License-Identifier: GPL-3.0-only

const repository = 'naoverse06/TizenTubeCobaltEnhanced';
const releasesUrl = `https://api.github.com/repos/${repository}/releases`;
const versionPattern = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-dev\.([1-9]\d*))?$/;

function versionParts(version) {
    if (typeof version !== 'string') return null;
    const match = versionPattern.exec(version);
    if (!match) return null;
    const parts = match.slice(1, 4).map(Number);
    if (match[4]) parts.push(Number(match[4]));
    if (!parts.every(Number.isSafeInteger)) return null;
    // The final release follows all dev builds of the same version.
    if (!match[4]) parts.push(Infinity);
    return parts;
}

function newer(left, right) {
    for (let i = 0; i < left.length; i++) {
        if (left[i] !== right[i]) return left[i] > right[i];
    }
    return false;
}

export function selectUpdate(releases, installed, channel) {
    const { version, code, abi } = installed;
    let best = versionParts(version);
    if (!best || !Number.isInteger(code) || code <= 0 ||
        !['armeabi-v7a', 'arm64-v8a'].includes(abi)) throw Error('Unsupported TCE installation');

    let candidate;
    for (const release of releases) {
        if (release?.draft !== false || typeof release.tag_name !== 'string' ||
            !release.tag_name.startsWith('v')) continue;
        const parts = versionParts(release.tag_name.slice(1));
        if (!parts || !newer(parts, best)) continue;
        const dev = parts[3] !== Infinity;
        if (release.prerelease !== dev || (dev && channel !== 'dev')) continue;
        best = parts;
        candidate = release;
    }
    if (!candidate) return null;

    // Never fall back to the first asset or a different ABI if a release is incomplete.
    const files = candidate.assets.filter(asset =>
        typeof asset?.name === 'string' && /^TCE-[1-9]\d{0,9}-(armeabi-v7a|arm64-v8a)\.apk$/.test(asset.name)
        && asset.name.endsWith(`-${abi}.apk`));
    if (files.length !== 1) throw Error('Expected one TCE APK for this ABI');
    const asset = files[0];
    const nextCode = Number(asset.name.split('-')[1]);
    const expected = `https://github.com/${repository}/releases/download/${candidate.tag_name}/${asset.name}`;
    if (nextCode <= code || nextCode > 2147483647 || asset.state !== 'uploaded' ||
        asset.browser_download_url !== expected || !Number.isInteger(asset.size) || asset.size <= 0 ||
        asset.size > 512 * 1024 * 1024 || typeof asset.digest !== 'string' ||
        !/^sha256:[a-f0-9]{64}$/.test(asset.digest)) throw Error('Invalid TCE release asset');

    return {
        version: candidate.tag_name.slice(1),
        code: nextCode,
        sha256: asset.digest.slice(7),
        date: candidate.published_at,
        notes: typeof candidate.body === 'string' ? candidate.body : ''
    };
}

export async function fetchReleases(signal) {
    const releases = [];
    // Construct each page locally. Never follow a URL from release metadata.
    for (let page = 1; ; page++) {
        const url = `${releasesUrl}?per_page=100&page=${page}`;
        const response = await fetch(url, { credentials: 'omit', redirect: 'error', signal });
        if (!response.ok) throw Error(`GitHub Releases returned ${response.status}`);
        const entries = await response.json();
        if (!Array.isArray(entries)) throw Error('Invalid GitHub Releases response');
        releases.push(...entries);
        if (entries.length < 100 || !response.headers.get('link')?.includes('rel="next"')) return releases;
    }
}
