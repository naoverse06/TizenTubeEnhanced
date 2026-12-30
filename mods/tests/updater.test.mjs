// SPDX-License-Identifier: GPL-3.0-only

import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { fetchReleases, selectUpdate } from '../features/releases.js';
import { installed, repo, hash, release, stable, preview } from './helpers/releases.mjs';
import { en, startTV } from './helpers/tvCommands.mjs';

test('main receives stable releases, dev also receives newer previews, in numeric version order', () => {
    const list = [preview, release('1.11.0-dev.2', 42), stable, release('1.8.9', 39),
        { ...release('3.0.0', 51), draft: true }, { ...release('4.0.0', 52), prerelease: true },
        { ...release('5.0.0-dev.1', 53), prerelease: false }, release('6.0.0-beta', 54), null];
    assert.equal(selectUpdate(list, installed, 'main').version, '1.10.0');
    assert.equal(selectUpdate(list, installed, 'unknown').version, '1.10.0');
    assert.equal(selectUpdate(list, installed, 'dev').version, '1.11.0-dev.10');
    const dev = { ...installed, version: '1.11.0-dev.10', code: 43 };
    for (const channel of ['main', 'dev']) {
        assert.equal(selectUpdate(list, dev, channel), null);
        assert.equal(selectUpdate([...list, release('1.11.0', 44)], dev, channel).code, 44);
    }
    assert.equal(selectUpdate([release('1.9.0', 45)], installed, 'main'), null);
    assert.equal(selectUpdate([], installed, 'dev'), null);
    assert.throws(() => selectUpdate([release('2.0.0', 40)], installed, 'main'));
    assert.throws(() => selectUpdate([stable], { ...installed, version: 'unknown' }, 'main'));
});

test('only a single matching, complete APK from the exact repository is eligible', () => {
    assert.equal(selectUpdate([stable], installed, 'main').sha256, hash);
    assert.equal(selectUpdate([stable], { ...installed, abi: 'arm64-v8a' }, 'main').sha256, 'cd'.repeat(32));
    assert.throws(() => selectUpdate([stable], { ...installed, abi: 'x86' }, 'main'));
    const [other, apk] = stable.assets;
    for (const assets of [[], [other], [apk, apk], [{ ...apk, name: 'other-arm.apk' }],
        [{ ...apk, digest: null }], [{ ...apk, size: 0 }], [{ ...apk, state: 'new' }],
        [{ ...apk, browser_download_url: apk.browser_download_url + '?redirect' }],
        [{ ...apk, browser_download_url: apk.browser_download_url.replace(repo, 'reisxd/TizenTubeCobalt') }]]) {
        assert.throws(() => selectUpdate([{ ...stable, assets }], installed, 'main'));
    }
});

test('pagination uses only the TCE API and reports network and response failures', async t => {
    const urls = [];
    const request = t.mock.method(globalThis, 'fetch', async (url, options) => {
        urls.push(url);
        assert.equal(options.redirect, 'error');
        return urls.length === 1
            ? Response.json(Array(100).fill(preview), { headers: { link: '<https://example.org/>; rel="next"' } })
            : Response.json([stable]);
    });
    assert.equal(selectUpdate(await fetchReleases(), installed, 'main').code, 41);
    assert.deepEqual(urls, [1, 2].map(page => `https://api.github.com/repos/${repo}/releases?per_page=100&page=${page}`));
    request.mock.mockImplementation(async () => new Response(null, { status: 403 }));
    await assert.rejects(fetchReleases(), /403/);
    request.mock.mockImplementation(async () => Response.json({}));
    await assert.rejects(fetchReleases(), /Invalid/);
});

test('an old APK with no TCE installer never checks for updates', async t => {
    const tv = startTV(t);
    delete tv.window.TceUpdater;
    tv.openSettings();
    assert.equal(tv.buttons().length, 11);
    assert.ok(!tv.buttons().some(item => item.compactLinkRenderer.title.simpleText === en.settings.options.updater.label));
    assert.equal(tv.buttons().at(-1).compactLinkRenderer.title.simpleText, en.settings.options.restart.title);
    await tv.startup();
    tv.run('CHECK_FOR_UPDATES');
    assert.equal(tv.request.mock.callCount(), 0);
});

test('startup checks only for stable releases by default and waits for confirmation', async t => {
    const tv = startTV(t);
    t.mock.timers.tick(2499);
    assert.equal(tv.request.mock.callCount(), 0);
    t.mock.timers.tick(1);
    await setImmediate();
    assert.equal(tv.request.mock.callCount(), 1);
    assert.equal(tv.popups.at(-1).uniqueId, 'tt-update-modal');
    assert.equal(tv.panel().header.overlayPanelHeaderRenderer.subtitle.simpleText, 'v1.9.0 → v1.10.0');
    assert.deepEqual(tv.downloads, []);
    tv.press(tv.buttons()[0]);
    assert.deepEqual(tv.downloads, [['1.10.0', 41, hash]]);
});

test('an APK with language support gets the TV language on the confirmed download only', async t => {
    const tv = startTV(t);
    const download = t.mock.fn(() => true);
    tv.window.TceUpdater.downloadWithLanguage = download;
    await tv.startup();
    assert.equal(download.mock.callCount(), 0);
    const button = tv.buttons()[0];
    tv.press(button);
    tv.press(button);
    assert.equal(download.mock.callCount(), 1);
    assert.deepEqual([...download.mock.calls[0].arguments], ['1.10.0', 41, hash, 'en']);
    assert.deepEqual(tv.downloads, []);
});

test('confirming an update on a ja-JP TV passes the resolved language ja to Android', async t => {
    const require = createRequire(import.meta.url);
    const i18next = require('i18next');
    const ja = require('../translations/resources/ja.json');
    const previousLanguage = i18next.language;
    t.after(async () => {
        await i18next.changeLanguage(previousLanguage);
        i18next.removeResourceBundle('ja', 'translation');
    });
    i18next.addResourceBundle('ja', 'translation', ja);
    await i18next.changeLanguage('ja-JP');

    const tv = startTV(t);
    const download = t.mock.fn(() => true);
    tv.window.TceUpdater.downloadWithLanguage = download;
    await tv.startup();
    assert.equal(download.mock.callCount(), 0);
    tv.press(ja.settings.options.updater.updateNow.title);
    assert.equal(download.mock.callCount(), 1);
    assert.deepEqual([...download.mock.calls[0].arguments], ['1.10.0', 41, hash, 'ja']);
    assert.deepEqual(tv.downloads, []);
});

test('disabled startup checks make no request even on the first launch', async t => {
    const tv = startTV(t, { enableUpdater: false });
    await tv.startup();
    assert.equal(tv.request.mock.callCount(), 0);
    assert.equal(tv.popups.length, 0);
});

test('manual check works when automatic checks are off and does not repeat at startup', async t => {
    const tv = startTV(t, { enableUpdater: false });
    tv.run('CHECK_FOR_UPDATES');
    await setImmediate();
    assert.equal(tv.popups.at(-1).uniqueId, 'tt-update-modal');
    tv.openUpdateSettings();
    tv.press(tv.buttons()[1]);
    assert.equal(tv.saved().enableUpdater, true);
    await tv.startup();
    assert.equal(tv.request.mock.callCount(), 1);
});

test('remind later pauses startup checks for 24 hours', async t => {
    const tv = startTV(t);
    await tv.startup();
    const tomorrow = Math.floor(Date.now() / 1000) + 86400;
    tv.press(tv.buttons()[1]);
    assert.ok(Math.abs(tv.saved().dontCheckUpdateUntil - tomorrow) <= 1);
});

test('a saved delay blocks automatic checks but permits manual checks', async t => {
    const tv = startTV(t, { dontCheckUpdateUntil: Math.floor(Date.now() / 1000) + 3600 });
    await tv.startup();
    assert.equal(tv.request.mock.callCount(), 0);
    tv.run('CHECK_FOR_UPDATES');
    await setImmediate();
    assert.equal(tv.popups.at(-1).uniqueId, 'tt-update-modal');
});

test('switching channels saves the choice, clears the delay and discards an in-flight result', async t => {
    const tv = startTV(t, { dontCheckUpdateUntil: 123 });
    tv.openUpdateSettings();
    assert.equal(tv.buttons()[0].compactLinkRenderer.subtitle.simpleText, 'Installed version ' + installed.version);
    const previewSwitch = () => tv.buttons()[2].compactLinkRenderer;
    assert.equal(tv.buttons().length, 3);
    assert.equal(previewSwitch().title.simpleText, en.settings.options.updater.options.dev);
    assert.equal(previewSwitch().subtitle, undefined);
    assert.equal(previewSwitch().secondaryIcon.iconType, 'CHECK_BOX_OUTLINE_BLANK');
    tv.press(tv.buttons()[2]);
    assert.equal(tv.saved().apkUpdateChannel, 'dev');
    assert.equal(tv.saved().dontCheckUpdateUntil, 0);
    assert.equal(previewSwitch().subtitle, undefined);
    assert.equal(previewSwitch().secondaryIcon.iconType, 'CHECK_BOX');
    tv.run('CHECK_FOR_UPDATES');
    tv.press(tv.buttons()[2]);
    assert.equal(tv.saved().apkUpdateChannel, 'main');
    assert.equal(previewSwitch().secondaryIcon.iconType, 'CHECK_BOX_OUTLINE_BLANK');
    await setImmediate();
    assert.ok(!tv.popups.some(popup => popup.uniqueId === 'tt-update-modal'));
});

test('only the selected preview can be downloaded and only once', async t => {
    const tv = startTV(t, { apkUpdateChannel: 'dev' });
    await tv.startup();
    assert.equal(tv.panel().header.overlayPanelHeaderRenderer.subtitle.simpleText, 'v1.9.0 → v1.11.0-dev.10');
    tv.run('UPDATE_DOWNLOAD', 'https://example.org/bad.apk');
    assert.deepEqual(tv.downloads, []);
    const download = tv.buttons()[0];
    tv.press(download);
    tv.press(download);
    assert.deepEqual(tv.downloads, [['1.11.0-dev.10', 43, hash]]);
});

test('manual checks show a single up-to-date message when no update is available', async t => {
    const tv = startTV(t);
    tv.request.mock.mockImplementation(async () => Response.json([]));
    tv.run('CHECK_FOR_UPDATES');
    await setImmediate();
    const toast = tv.popups.at(-1).popup.overlayToastRenderer;
    assert.equal(toast.title.simpleText, 'Your version is up to date');
    assert.equal(toast.subtitle, undefined);
});

test('manual checks cancel the request and report a timeout', async t => {
    const tv = startTV(t);
    tv.request.mock.mockImplementation(() => new Promise(() => {}));
    tv.run('CHECK_FOR_UPDATES');
    const signal = tv.request.mock.calls[0].arguments[1].signal;
    t.mock.timers.tick(15000);
    await setImmediate();
    assert.equal(tv.popups.at(-1).popup.overlayToastRenderer.title.simpleText, en.settings.options.updater.checkFailed.title);
    assert.ok(signal.aborted);
});
