// SPDX-License-Identifier: GPL-3.0-only

import assert from 'node:assert/strict';
import test from 'node:test';
import { startResponses } from './helpers/youtubeResponses.mjs';

function panelItem(...commands) {
    const innertubeCommand = { commandExecutorCommand: { commands } };
    return { listItemViewModel: { rendererContext: { commandContext: { onTap: { innertubeCommand } } } } };
}

function videoPanel(listItems) {
    return { content: { engagementPanelSectionListRenderer: {
        header: { overlayPanelHeaderRenderer: { style: 'OVERLAY_PANEL_HEADER_STYLE_VIDEO_THUMBNAIL' } },
        content: { listViewModel: { listItems } }
    } } };
}

test('a collaboration keeps the native channel link and queues the video from the long-press panel', () => {
    const panel = { showEngagementPanelEndpoint: {
        identifier: { tag: 'PAcontext_menu' }, globalConfiguration: { params: 'video-menu' }
    } };
    const video = { tileRenderer: {
        style: 'TILE_STYLE_YTLR_DEFAULT', contentId: 'collaboration',
        metadata: { tileMetadataRenderer: {
            lines: [{ lineRenderer: { items: [{ lineItemRenderer: { text: { simpleText: 'Host and 2 more' } } }] } }]
        } },
        header: { tileHeaderRenderer: { thumbnail: { thumbnails: [] } } },
        onSelectCommand: { watchEndpoint: { videoId: 'collaboration' } },
        onLongPressCommand: panel
    } };
    const cards = [];
    const opened = [];
    const queuedVideos = { videos: [] };
    const player = { resolveCommand(command) {
        if (command.browseEndpoint) opened.push(command.browseEndpoint.browseId);
    } };
    const { parse, installCommandHandler } = startResponses({ enableLongPress: true }, {
        document: { querySelectorAll: () => cards }, queuedVideos, _yttv: { player: { instance: player } }
    });
    installCommandHandler();
    const feed = parse({ contents: { gridRenderer: { items: [video] } } });
    const data = feed.contents.gridRenderer.items[0].tileRenderer;
    assert.deepEqual(structuredClone(data.onLongPressCommand), panel);
    cards.push({ tagName: 'YTLR-TILE-RENDERER', __instance: { props: { data } } });

    const close = { signalAction: { signal: 'CLOSE_POPUP' } };
    const items = [
        panelItem(close, video.tileRenderer.onSelectCommand),
        panelItem(close, { browseEndpoint: { browseId: 'host' } }),
        panelItem({ feedbackEndpoint: { feedbackToken: 'not-interested' } })
    ];
    const result = parse(videoPanel(items));
    const menu = result.content.engagementPanelSectionListRenderer.content.listViewModel.listItems;
    assert.deepEqual(structuredClone(menu.slice(0, 3)), items);
    assert.equal(menu.length, 4);
    assert.equal(menu[3].listItemViewModel.title.content, 'videoMenu.addToQueue');
    const press = item => player.resolveCommand(item.listItemViewModel.rendererContext.commandContext.onTap.innertubeCommand);
    press(menu[1]);
    assert.deepEqual(opened, ['host']);
    press(menu[3]);
    assert.deepEqual(structuredClone(queuedVideos.videos), [video]);
});

test('panel preferences can hide Play and move the queue action without changing its video or the channel', () => {
    const press = { showEngagementPanelEndpoint: { identifier: { tag: 'PAcontext_menu' } } };
    const play = { watchEndpoint: { videoId: 'video' } };
    const data = { style: 'TILE_STYLE_YTLR_DEFAULT', onSelectCommand: play, onLongPressCommand: press };
    const card = { tagName: 'YTLR-TILE-RENDERER', __instance: { props: { data } } };
    const { parse, configWrite } = startResponses({
        hiddenVideoMenuItems: ['play'],
        videoMenuOrder: ['addToQueue', 'goToChannel', 'play']
    }, { document: { querySelectorAll: () => [card] } });
    const channel = panelItem({ browseEndpoint: { browseId: 'UC-host' } });
    const panel = videoPanel([panelItem(play), channel]);
    const open = () => parse(panel).content.engagementPanelSectionListRenderer.content.listViewModel.listItems;
    const items = open();
    assert.equal(items.length, 2);
    const tap = items[0].listItemViewModel.rendererContext.commandContext.onTap.innertubeCommand;
    assert.equal(tap.commandExecutorCommand.commands[1].customAction.parameters.tileRenderer, data);
    assert.deepEqual(structuredClone(items[1]), channel);

    configWrite('hiddenVideoMenuItems', ['addToQueue']);
    assert.deepEqual(structuredClone(open()), [channel, panelItem(play)]);
    configWrite('videoMenuOrder', []);
    assert.deepEqual(structuredClone(open()), [panelItem(play), channel]);
});

test('a delayed panel only offers the matching video once, even if the focused card changed', () => {
    const play = videoId => ({ watchEndpoint: { videoId } });
    const card = (videoId, tag) => ({
        tagName: 'YT-LOCKUP-VIEW-MODEL',
        __instance: { props: { data: {
            contentType: 'LOCKUP_CONTENT_TYPE_VIDEO', contentId: videoId,
            rendererContext: { commandContext: {
                onTap: { innertubeCommand: play(videoId) },
                onLongPress: { innertubeCommand: { showEngagementPanelEndpoint: { identifier: { tag } } } }
            } }
        } } }
    });
    const cards = [card('other', 'PAcontext_menu'), card('video', 'unrelated')];
    const { parse } = startResponses({}, { document: { querySelectorAll: () => cards } });
    const panel = videoPanel([panelItem(play('video'))]);
    assert.deepEqual(structuredClone(parse(panel)), panel);
    cards.push(card('video', 'PAcontext_menu'));
    const result = parse(panel);
    const menu = result.content.engagementPanelSectionListRenderer.content.listViewModel.listItems;
    assert.equal(menu.length, 2);
    const tap = menu[1].listItemViewModel.rendererContext.commandContext.onTap.innertubeCommand;
    const queue = tap.commandExecutorCommand.commands.find(command => command.customAction);
    assert.equal(queue.customAction.parameters.lockupViewModel.contentId, 'video');
    assert.deepEqual(structuredClone(parse(result)), structuredClone(result));
});

function duplicateVideoMenu(laterParams = 'later', settings = {}) {
    const cards = [];
    const queuedVideos = { videos: [] };
    const player = { resolveCommand() {} };
    const { parse, installCommandHandler } = startResponses(settings, {
        document: { querySelectorAll: () => cards }, queuedVideos, _yttv: { player: { instance: player } }
    });
    installCommandHandler();
    const videoId = 'same-video';
    const card = (params, watchEndpoint) => ({
        tagName: 'YTLR-TILE-RENDERER',
        __instance: { props: { data: {
            style: 'TILE_STYLE_YTLR_DEFAULT', contentId: videoId, onSelectCommand: { watchEndpoint },
            onLongPressCommand: { showEngagementPanelEndpoint: {
                identifier: { tag: 'PAcontext_menu' }, globalConfiguration: { params }
            } }
        } } }
    });
    const home = card('home', { videoId });
    const later = card(laterParams, { videoId, playlistId: 'WL' });
    cards.push(home, later);
    const panel = videoPanel([panelItem({ watchEndpoint: { videoId } })]);
    const open = (card, copy = false) => {
        const command = card.__instance.props.data.onLongPressCommand;
        player.resolveCommand(copy ? structuredClone(command) : command);
    };
    const close = () => player.resolveCommand({ signalAction: { signal: 'CLOSE_POPUP' } });
    const readMenu = (response = panel) => parse(response).content.engagementPanelSectionListRenderer.content.listViewModel.listItems;
    const queue = menu => {
        assert.equal(menu.length, 2);
        player.resolveCommand(menu[1].listItemViewModel.rendererContext.commandContext.onTap.innertubeCommand);
    };
    return { cards, home, later, videoId, open, close, readMenu, queue, queuedVideos };
}

test('long-pressing the same video inside and outside Watch Later queues the selected playback command', () => {
    const { cards, home, later, videoId, open, readMenu, queue, queuedVideos } = duplicateVideoMenu();
    for (const [other, selected] of [[later, home], [home, later]]) {
        cards.splice(0, cards.length, other, selected);
        assert.equal(readMenu().length, 1);
        open(selected, selected === later);
        cards.pop();
        queue(readMenu());
    }
    assert.deepEqual(queuedVideos.videos.map(item => item.tileRenderer.onSelectCommand.watchEndpoint),
        [{ videoId }, { videoId, playlistId: 'WL' }]);
});

test('two queue entries from the same card can be queued again without losing the playlist', () => {
    const { cards, home, later, open, readMenu, queue, queuedVideos } = duplicateVideoMenu('home');
    for (let i = 0; i < 2; i++) {
        open(later);
        queue(readMenu());
    }

    const row = queuedVideos.videos.map(({ tileRenderer: data }) => ({
        tagName: 'YTLR-TILE-RENDERER', __instance: { props: { data } }
    }));
    cards.splice(0, cards.length, home, ...row);
    open(row[1]);
    queue(readMenu());
    assert.deepEqual(queuedVideos.videos.map(item => item.tileRenderer.onSelectCommand.watchEndpoint.playlistId),
        ['WL', 'WL', 'WL']);
});

test('a canceled panel arriving first cannot consume the next long press of the same video', () => {
    const { home, later, open, close, readMenu, queue, queuedVideos } = duplicateVideoMenu();
    open(home);
    close();
    open(later);
    readMenu(); // Simulate a late response that is parsed but never displayed.
    queue(readMenu());
    assert.equal(queuedVideos.videos[0].tileRenderer.onSelectCommand.watchEndpoint.playlistId, 'WL');
});

test('an ambiguous copied command cannot pick a different card when the pressed card disappears', () => {
    const { cards, later, open, readMenu } = duplicateVideoMenu('home');
    open(later, true);
    cards.pop();
    assert.equal(readMenu().length, 1);
});

test('inline menus on both card formats keep YouTube actions and one queue action when queued again', () => {
    const play = { watchEndpoint: { videoId: 'video' } };
    const channel = { menuNavigationItemRenderer: { navigationEndpoint: { browseEndpoint: { browseId: 'host' } } } };
    const menu = { showMenuCommand: { menu: { menuRenderer: { items: [channel] } } } };
    const items = [
        { tileRenderer: {
            style: 'TILE_STYLE_YTLR_DEFAULT', contentId: 'video', onSelectCommand: play, onLongPressCommand: menu
        } },
        { lockupViewModel: {
            contentType: 'LOCKUP_CONTENT_TYPE_VIDEO', contentId: 'video',
            rendererContext: { commandContext: {
                onTap: { innertubeCommand: play }, onLongPress: { innertubeCommand: menu }
            } }
        } }
    ];
    const row = { continuationContents: { horizontalListContinuation: { items } } };
    for (const settings of [{}, { enableLongPress: false }]) {
        const player = { resolveCommand() {} };
        const queuedVideos = { videos: [] };
        const { parse, installCommandHandler } = startResponses(settings, {
            queuedVideos, _yttv: { player: { instance: player } }
        });
        installCommandHandler();
        const result = parse(parse(row)).continuationContents.horizontalListContinuation.items;
        function queueVideo(card, index) {
            const entry = card.tileRenderer?.onLongPressCommand
                ?? card.lockupViewModel.rendererContext.commandContext.onLongPress.innertubeCommand;
            const actions = entry.showMenuCommand.menu.menuRenderer.items;
            assert.equal(actions.length, 2);
            assert.deepEqual(structuredClone(actions[0]), channel);
            const service = actions[1].menuServiceItemRenderer.serviceEndpoint;
            const custom = service.playlistEditEndpoint.customAction;
            assert.equal(custom.action, 'ADD_TO_QUEUE');
            assert.deepEqual(structuredClone(custom.parameters), items[index]);
            player.resolveCommand(service);
        }
        result.forEach(queueVideo);

        const pivot = { sectionListRenderer: { contents: [] } };
        const watch = parse({ contents: { singleColumnWatchNextResults: { pivot } } });
        const shelf = watch.contents.singleColumnWatchNextResults.pivot.sectionListRenderer.contents[0];
        shelf.shelfRenderer.content.horizontalListRenderer.items.slice(1).forEach(queueVideo);
        assert.deepEqual(structuredClone(queuedVideos.videos), [...items, ...items]);
    }
});

test('a cached inline menu applies the latest order and checkboxes each time it opens', () => {
    const opened = [];
    const client = { resolveCommand(command) { opened.push(command); } };
    const { parse, configWrite, installCommandHandler } = startResponses({}, {
        _yttv: { player: { instance: client } }
    });
    installCommandHandler();
    const play = { watchEndpoint: { videoId: 'A' } };
    const channel = { browseEndpoint: { browseId: 'UC-host' } };
    const items = [play, channel].map(navigationEndpoint => ({ menuNavigationItemRenderer: { navigationEndpoint } }));
    const unrelated = { showMenuCommand: { menu: { menuRenderer: { items } } } };
    const card = { tileRenderer: {
        style: 'TILE_STYLE_YTLR_DEFAULT', onSelectCommand: play, onLongPressCommand: unrelated
    } };
    const result = parse({ contents: { gridRenderer: { items: [card] } } });
    const command = result.contents.gridRenderer.items[0].tileRenderer.onLongPressCommand;
    const entries = cmd => cmd.showMenuCommand.menu.menuRenderer.items;
    const open = () => {
        client.resolveCommand(command);
        return entries(opened.at(-1));
    };
    const [first, second, queue] = open();
    assert.ok(queue);
    configWrite('videoMenuOrder', ['addToQueue', 'play', 'goToChannel']);
    configWrite('hiddenVideoMenuItems', ['goToChannel']);
    const visible = open();
    assert.equal(visible.length, 2);
    assert.equal(visible[0], queue);
    assert.equal(visible[1], first);
    configWrite('hiddenVideoMenuItems', ['addToQueue']);
    assert.deepEqual(Array.from(open()), [first, second]);
    configWrite('hiddenVideoMenuItems', ['addToQueue', 'play', 'goToChannel']);
    const back = open();
    assert.equal(back.length, 1);
    assert.equal(back[0].menuNavigationItemRenderer.navigationEndpoint.signalAction.signal, 'CLOSE_POPUP');
    configWrite('hiddenVideoMenuItems', []);
    assert.deepEqual(Array.from(open()), [queue, first, second]);
    assert.equal(entries(command).length, 3);
    client.resolveCommand(unrelated);
    assert.equal(opened.at(-1), unrelated);
});

test('search sections and appended results apply the same long-press preferences to each video', () => {
    const opened = [];
    const player = { resolveCommand: command => opened.push(command) };
    const { parse, installCommandHandler } = startResponses({
        hideShortsPages: [], hiddenVideoMenuItems: ['play'], videoMenuOrder: ['addToQueue', 'goToChannel', 'play']
    }, { location: { hash: '#/search?q=videos' }, _yttv: { player: { instance: player } } });
    installCommandHandler();
    const channel = { menuNavigationItemRenderer: { navigationEndpoint: { browseEndpoint: { browseId: 'UC-host' } } } };
    function video(videoId) {
        const play = { watchEndpoint: { videoId } };
        const items = [{ menuNavigationItemRenderer: { navigationEndpoint: play } }, channel];
        return { tileRenderer: {
            style: 'TILE_STYLE_YTLR_DEFAULT', onSelectCommand: play,
            onLongPressCommand: { showMenuCommand: { menu: { menuRenderer: { items } } } }
        } };
    }
    function checkMenu(card, videoId) {
        player.resolveCommand(card.tileRenderer.onLongPressCommand);
        const items = opened.at(-1).showMenuCommand.menu.menuRenderer.items;
        assert.equal(items.length, 2);
        const queue = items[0].menuServiceItemRenderer?.serviceEndpoint.playlistEditEndpoint.customAction;
        assert.equal(queue?.action, 'ADD_TO_QUEUE');
        assert.deepEqual(structuredClone(queue.parameters), video(videoId));
        assert.deepEqual(structuredClone(items[1]), channel);
    }
    const section = contents => ({ itemSectionRenderer: { contents } });
    const initial = parse({ contents: { sectionListRenderer: { contents: [section([video('first')])] } } });
    checkMenu(initial.contents.sectionListRenderer.contents[0].itemSectionRenderer.contents[0], 'first');

    const row = { shelfRenderer: { content: { horizontalListRenderer: { items: [video('nested')] } } } };
    const next = { continuationItemRenderer: { token: 'next' } };
    const append = { appendContinuationItemsAction: { continuationItems: [video('more'), section([row]), next] } };
    const other = { unrelatedAction: { items: [video('other')] } };
    const { onResponseReceivedActions } = parse({ onResponseReceivedActions: [other, append] });
    const [more, nested, token] = onResponseReceivedActions[1].appendContinuationItemsAction.continuationItems;
    checkMenu(more, 'more');
    checkMenu(nested.itemSectionRenderer.contents[0].shelfRenderer.content.horizontalListRenderer.items[0], 'nested');
    assert.deepEqual(structuredClone(token), next);
    assert.deepEqual(structuredClone(onResponseReceivedActions[0]), other);
});

test('Watch Later rows and continuations apply removal preferences without changing the native action', () => {
    const opened = [];
    const player = { resolveCommand: command => opened.push(command) };
    const { parse, configWrite, installCommandHandler } = startResponses({
        hiddenVideoMenuItems: ['removeFromWatchLater']
    }, { _yttv: { player: { instance: player } } });
    installCommandHandler();
    const play = { watchEndpoint: { videoId: 'later', playlistId: 'WL' } };
    const remove = { menuServiceItemRenderer: {
        text: { simpleText: 'Remove from Watch Later' },
        serviceEndpoint: { playlistEditEndpoint: { playlistId: 'WL', actions: [{ action: 'ACTION_REMOVE_VIDEO' }] } }
    } };
    const items = [{ menuNavigationItemRenderer: { navigationEndpoint: play } }, remove];
    const list = { contents: [{ tileRenderer: {
        style: 'TILE_STYLE_YTLR_DEFAULT', onSelectCommand: play,
        onLongPressCommand: { showMenuCommand: { menu: { menuRenderer: { items } } } }
    } }] };
    const first = { contents: { twoColumnRenderer: { rightColumn: { playlistVideoListRenderer: list } } } };
    const next = { continuationContents: { playlistVideoListContinuation: list } };
    for (const page of [parse(first).contents.twoColumnRenderer.rightColumn.playlistVideoListRenderer,
        parse(next).continuationContents.playlistVideoListContinuation]) {
        const open = () => {
            player.resolveCommand(page.contents[0].tileRenderer.onLongPressCommand);
            return opened.at(-1).showMenuCommand.menu.menuRenderer.items;
        };
        assert.equal(open().some(i => i.menuServiceItemRenderer?.text?.simpleText === 'Remove from Watch Later'), false);
        configWrite('hiddenVideoMenuItems', []);
        assert.deepEqual(structuredClone(open()[1]), remove);
        configWrite('hiddenVideoMenuItems', ['removeFromWatchLater']);
    }
});

test('when no actions are visible the panel offers only Back, even if a card is ambiguous', () => {
    const { open, later, readMenu } = duplicateVideoMenu('later', {
        hiddenVideoMenuItems: ['play', 'addToQueue']
    });
    const checkBack = () => {
        const menu = readMenu();
        assert.equal(menu.length, 1);
        const item = menu[0].listItemViewModel;
        assert.equal(item.title.content, 'common.back');
        const tap = item.rendererContext.commandContext.onTap.innertubeCommand;
        assert.deepEqual(structuredClone(tap.commandExecutorCommand.commands), [{ signalAction: { signal: 'CLOSE_POPUP' } }]);
    };
    checkBack();
    open(later);
    checkBack();
});

test('Watch Later, playlist and feedback actions keep their own commands when moved or hidden', () => {
    const { open, later, readMenu } = duplicateVideoMenu('later', {
        hiddenVideoMenuItems: ['saveToWatchLater', 'native:Not interested', 'addToQueue'],
        videoMenuOrder: ['native:Don’t recommend channel', 'saveToPlaylist', 'removeFromWatchLater', 'play']
    });
    open(later);
    const saveLater = panelItem({ playlistEditEndpoint: { playlistId: 'WL', actions: [{ action: 'ACTION_ADD_VIDEO' }] } });
    const removeLater = panelItem({ playlistEditEndpoint: {
        playlistId: 'WL', actions: [{ action: 'ACTION_REMOVE_VIDEO_BY_VIDEO_ID' }]
    } });
    const playlist = panelItem({ addToPlaylistEndpoint: { videoId: 'same-video' } });
    const feedback = panelItem({ feedbackEndpoint: { feedbackToken: 'first' } });
    feedback.listItemViewModel.title = { content: 'Not interested' };
    const channelFeedback = panelItem({ openPopupAction: { popup: { feedbackEndpoint: { feedbackToken: 'second' } } } });
    channelFeedback.listItemViewModel.title = { content: 'Don’t recommend channel' };
    const other = panelItem({ browseEndpoint: { browseId: 'VL-playlist' } });
    const play = panelItem({ watchEndpoint: { videoId: 'same-video' } });
    const items = [play, saveLater, other, removeLater, playlist, feedback, channelFeedback];
    const menu = readMenu(videoPanel(items));
    assert.deepEqual(structuredClone(menu), [channelFeedback, other, playlist, removeLater, play]);
});

test('unplayable items and other menus stay unchanged', () => {
    const { parse } = startResponses();
    const menu = { showMenuCommand: { menu: { menuRenderer: { items: [] } } } };
    const play = { watchEndpoint: { videoId: 'video' } };
    const items = [
        { tileRenderer: { style: 'TILE_STYLE_YTLR_DEFAULT', onLongPressCommand: menu } },
        { tileRenderer: { style: 'TILE_STYLE_YTLR_DEFAULT', onSelectCommand: play } },
        { tileRenderer: {
            style: 'TILE_STYLE_YTLR_DEFAULT', contentType: 'TILE_CONTENT_TYPE_PLAYLIST',
            onSelectCommand: play, onLongPressCommand: menu
        } },
        { lockupViewModel: {
            contentType: 'LOCKUP_CONTENT_TYPE_PLAYLIST',
            rendererContext: { commandContext: {
                onTap: { innertubeCommand: play }, onLongPress: { innertubeCommand: menu }
            } }
        } }
    ];
    const row = { continuationContents: { horizontalListContinuation: { items } } };
    assert.deepEqual(structuredClone(parse(row)), row);
});
