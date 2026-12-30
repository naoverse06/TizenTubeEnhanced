// SPDX-License-Identifier: GPL-3.0-only

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { setImmediate } from 'node:timers/promises';
import { createRequire } from 'node:module';
import { startRuntime } from './tvRuntime.mjs';
import { installed, stable, preview } from './releases.mjs';

const require = createRequire(import.meta.url);
export const en = JSON.parse(await readFile(new URL('../../translations/resources/en.json', import.meta.url)));
await require('i18next').init({ lng: 'en', resources: { en: { translation: en } } });
export function startTV(t, settings = {}, document = {}, globals = {}) {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const popups = [];
    const downloads = [];
    const signals = [];
    const player = {
        resolveCommand(cmd) {
            if (cmd.openPopupAction) popups.push(cmd.openPopupAction);
            if (cmd.signalAction) signals.push(cmd.signalAction.signal);
        }
    };
    const localStorage = { 'ytaf-configuration': JSON.stringify({ enableUpdater: true, ...settings }) };
    const window = {
        addEventListener() {}, localStorage, _yttv: { test: { instance: player } },
        h5vcc: { tizentube: { GetVersion: () => installed.version, GetArchitecture: () => installed.abi } },
        TceUpdater: {
            getVersionCode: () => installed.code,
            download(...args) { downloads.push(args); return true; }
        }
    };
    const request = t.mock.fn(async () => Response.json([stable, preview]));
    const exports = startRuntime(window, {
        require, localStorage, document, AbortController, fetch: request, setTimeout, clearTimeout, ...globals
    });
    exports.installCommandHandler();
    const run = (action, parameters) => player.resolveCommand({ customAction: { action, parameters } });
    const panel = () => popups.at(-1).popup.overlaySectionRenderer.overlay.overlayTwoPanelRenderer
        .actionPanel.overlayPanelRenderer;
    const buttons = () => panel().content.overlayPanelItemListRenderer.items;
    function expectButton(title) {
        const button = buttons().find(item => item.compactLinkRenderer.title.simpleText === title);
        assert.ok(button, `Missing menu item: ${title}`);
        return button;
    }
    function press(buttonOrTitle) {
        const button = typeof buttonOrTitle === 'string' ? expectButton(buttonOrTitle) : buttonOrTitle;
        return player.resolveCommand(button.compactLinkRenderer.serviceEndpoint);
    }
    function openSettings(...titles) {
        run('TT_SETTINGS_SHOW');
        for (const title of titles) press(title);
    }
    const openUpdateSettings = () => openSettings(en.settings.options.updater.label);
    const saved = () => JSON.parse(localStorage['ytaf-configuration']);
    async function startup() {
        t.mock.timers.tick(2500);
        await setImmediate();
    }
    return {
        window, popups, signals, downloads, request, saved, run, startup,
        panel, buttons, expectButton, press, openSettings, openUpdateSettings,
        restoreScreenOnInput: exports.restoreScreenOnInput
    };
}
