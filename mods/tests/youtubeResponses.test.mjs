// SPDX-License-Identifier: GPL-3.0-only

import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { runInNewContext, Script } from 'node:vm';
import { rollup } from 'rollup';
import { string } from 'rollup-plugin-string';

const bundle = await rollup({
    input: fileURLToPath(new URL('../youtube/jsonHooks.js', import.meta.url)),
    plugins: [string({ include: '**/*.svg' })],
    external: ['i18next', 'qrcode-npm']
});
const { output: [hooks] } = await bundle.generate({ format: 'cjs' });
await bundle.close();
const script = new Script(hooks.code, { filename: 'youtube-json.js' });

function startTV(settings = {}) {
    // The hooks replace JSON methods. Keep each TV's globals isolated from Node and other tests.
    const client = { JSON: { parse: JSON.parse } };
    const tv = {
        _yttv: { client },
        localStorage: { 'ytaf-configuration': JSON.stringify(settings) },
        require: () => ({ t: key => key })
    };
    tv.window = tv;
    tv.JSON = runInNewContext('JSON');
    script.runInNewContext(tv);
    const parse = data => client.JSON.parse(JSON.stringify(data));
    return { tv, parse };
}

test('the ad switch controls player ads without changing normal replies or inline playback', () => {
    for (const enableAdBlock of [false, true]) {
        const { tv, parse } = startTV({ enableAdBlock });
        const ad = { adPlacements: [1], adSlots: [2], playerAds: true, videoDetails: { title: 'clip' } };
        const player = parse(ad);
        assert.equal(player.adPlacements.length, enableAdBlock ? 0 : 1);
        assert.equal(player.adSlots.length, enableAdBlock ? 0 : 1);
        assert.equal(player.playerAds, !enableAdBlock);
        assert.equal(player.videoDetails.title, 'clip');
        assert.equal(JSON.stringify(parse({ contents: {} })), '{"contents":{}}');

        const request = { playbackContext: { contentPlaybackContext: {} } };
        const sent = JSON.parse(tv.JSON.stringify(request));
        assert.equal(sent.playbackContext.contentPlaybackContext.isInlinePlaybackNoAd, true);
        assert.equal(request.playbackContext.contentPlaybackContext.isInlinePlaybackNoAd, undefined);
    }
});

test('manual skips target the segment end and highlights target the start, even without ad blocking', () => {
    const { tv, parse } = startTV({ enableAdBlock: false, sponsorBlockManualSkips: ['intro'] });
    tv.sponsorblock = { segments: [
        { category: 'intro', segment: [2, 7] },
        { category: 'sponsor', segment: [9, 14] },
        { category: 'poi_highlight', segment: [16, 17] }
    ] };
    const data = parse({
        playerOverlays: { playerOverlayRenderer: {} },
        transportControls: { transportControlsRenderer: { promotedActions: [] } }
    });
    const actions = data.playerOverlays.playerOverlayRenderer.timelyActionRenderers;
    assert.equal(actions.length, 1);
    const skip = actions[0].timelyActionRenderer;
    assert.equal(skip.triggerTimeMs, 2000);
    assert.equal(skip.timeoutMs, 5000);
    const command = skip.actionButtons[0].buttonRenderer.command;
    assert.equal(command.showEngagementPanelEndpoint.customAction.parameters.time, 7);
    const [highlight] = data.transportControls.transportControlsRenderer.promotedActions;
    assert.equal(highlight.button.buttonRenderer.command.customAction.parameters.time, 16);
});

test('additional rows keep the original menus and add queue actions to both video formats', () => {
    const { parse } = startTV();
    const menu = { showMenuCommand: { menu: { menuRenderer: { items: [{ original: true }] } } } };
    const items = [
        { tileRenderer: { style: 'TILE_STYLE_YTLR_DEFAULT', onLongPressCommand: menu } },
        { lockupViewModel: {
            contentType: 'LOCKUP_CONTENT_TYPE_VIDEO',
            rendererContext: { commandContext: { onLongPress: { innertubeCommand: menu } } }
        } }
    ];
    const data = parse({ continuationContents: { horizontalListContinuation: { items } } });
    const [tile, result] = data.continuationContents.horizontalListContinuation.items;
    const menus = [
        tile.tileRenderer.onLongPressCommand,
        result.lockupViewModel.rendererContext.commandContext.onLongPress.innertubeCommand
    ];
    for (const entry of menus) {
        const [original, queue] = entry.showMenuCommand.menu.menuRenderer.items;
        assert.equal(original.original, true);
        const endpoint = queue.menuServiceItemRenderer.serviceEndpoint;
        assert.equal(endpoint.playlistEditEndpoint.customAction.action, 'ADD_TO_QUEUE');
    }
});

test('browse rows preserve incomplete tiles and filter ads without removing normal videos', () => {
    for (const enableAdBlock of [false, true]) {
        const { parse } = startTV({ enableAdBlock, enablePreviews: false });
        const video = { tileRenderer: { style: 'TILE_STYLE_YTLR_DEFAULT', contentId: 'regular' } };
        const shelves = [
            { adSlotRenderer: {} },
            { shelfRenderer: { content: { horizontalListRenderer: { items: [video] } } } }
        ];
        const content = { sectionListRenderer: { contents: shelves } };
        const data = parse({ contents: { tvBrowseRenderer: { content: { tvSurfaceContentRenderer: { content } } } } });
        const page = data.contents.tvBrowseRenderer.content.tvSurfaceContentRenderer.content;
        const rows = page.sectionListRenderer.contents;
        assert.equal(rows.length, enableAdBlock ? 1 : 2);
        const items = rows.at(-1).shelfRenderer.content.horizontalListRenderer.items;
        assert.equal(JSON.stringify(items), JSON.stringify([video]));
    }
});
