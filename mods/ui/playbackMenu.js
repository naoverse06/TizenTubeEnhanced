import { t } from 'i18next';
import qrcode from 'qrcode-npm';
import { configRead } from '../config.js';
import { supportsAndroidPip } from '../features/pictureInPicture.js';
import { getPlayer } from '../utils/Player.js';
import { customPlaybackRate } from './speedUI.js';
import { buttonItem } from './components/buttons.js';
import { showModal, overlayPanelItemListRenderer, overlayMessageRenderer } from './components/dialog.js';

export function playbackMenuCommand(command) {
    const action = command.openPopupAction;
    const speedList = action.uniqueId === 'playback-speed';
    const customSpeed = configRead('useCustomSpeedMenu');
    const rate = customPlaybackRate();
    if (speedList && !rate) return command;
    const mini = configRead('showMiniPlayerInMenu');
    const pip = configRead('showPipInMenu') && supportsAndroidPip();
    const screenOff = configRead('showScreenOffInMenu');
    const share = configRead('showShareInMenu');
    if (!rate && !customSpeed && !mini && !pip && !screenOff && !share) return command;

    // YouTube may reuse its command on the next open, after the settings have changed.
    let popup;
    try {
        popup = structuredClone(action.popup);
    } catch {
        return command;
    }
    const panel = popup?.overlaySectionRenderer?.overlay?.overlayTwoPanelRenderer?.actionPanel?.overlayPanelRenderer;
    const list = panel?.content?.overlayPanelItemListRenderer;
    const items = list?.items;
    if (!Array.isArray(items)) return command;
    const updated = { ...command, openPopupAction: { ...action, popup } };
    if (speedList) {
        updateSpeedSelection(list, rate);
        return updated;
    }

    if (customSpeed || rate) {
        for (const item of items) {
            const link = item?.compactLinkRenderer;
            const icon = link?.icon?.iconType;
            if (icon !== 'SLOW_MOTION_VIDEO' && icon !== 'SPEEDOMETER') continue;
            if (!customSpeed) {
                link.subtitle = { simpleText: rate + '×' };
                continue;
            }

            if (link.subtitle) link.subtitle.simpleText = t('player.withTizenTube');
            link.serviceEndpoint = {
                clickTrackingParams: 'null',
                signalAction: { customAction: { action: 'TT_SPEED_SETTINGS_SHOW', parameters: [] } }
            };
        }
    }

    const extra = [];
    function add(title, icon, action) {
        const commands = [{ customAction: { action } }];
        if (action === 'ENTER_PIP') commands.push({ signalAction: { signal: 'POPUP_BACK' } });
        extra.push(buttonItem({ title: t(title) }, { icon }, commands));
    }
    if (mini) add('player.miniPlayer', 'CLEAR_COOKIES', 'ENTER_MP');
    if (pip) add('player.pictureInPicture', 'TV', 'ENTER_PIP');
    if (screenOff) add('player.screenOff', 'EYE_OFF', 'SCREEN_OFF');
    if (share) add('player.share.button', 'OPEN_IN_NEW', 'SHARE');
    if (extra.length) items.splice(2, 0, ...extra);
    return updated;
}

function updateSpeedSelection(list, rate) {
    // YouTube clamps unsupported speeds. Only reflect the active rate in its existing choices.
    for (const [index, item] of list.items.entries()) {
        const link = item.compactLinkRenderer;
        const commands = link?.serviceEndpoint?.commandExecutorCommand?.commands;
        const setting = commands?.flatMap(command => command.setClientSettingEndpoint?.settingDatas ?? [])
            .find(value => value.clientSettingEnum?.item === 'PLAYBACK_SPEED');
        if (!setting || !link.secondaryIcon) continue;
        const selected = Number(setting.intValue) === rate;
        link.secondaryIcon.iconType = selected ? 'CHECK' : 'RADIO_BUTTON_UNCHECKED';
        if (selected) list.selectedIndex = index;
    }
}

export function showShareCode() {
    const videoId = getPlayer()?.getVideoData?.()?.video_id;
    if (!videoId) return;
    const shareUrl = `https://www.youtube.com/watch?v=${videoId}`;

    const qr = qrcode.qrcode(6, 'H');
    qr.addData(shareUrl);
    qr.make();

    const qrDataImgTag = qr.createImgTag(8, 8);
    const qrDataUrl = qrDataImgTag.match(/src="([^"]+)"/)[1];

    showModal({
        title: t('player.share.title'),
    }, overlayPanelItemListRenderer([
        overlayMessageRenderer(t('player.share.qrCodeScanMessage')),
        {
            qrCodeRenderer: {
                qrCodeImage: { thumbnails: [{ url: qrDataUrl }] },
                style: 'QR_CODE_RENDERER_STYLE_ATA_SIDESHEET',
                trackingParams: null
            }
        }
    ]), 'tt-share-modal');
}
