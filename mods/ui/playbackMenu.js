import { t } from 'i18next';
import qrcode from 'qrcode-npm';
import { buttonItem } from './components/buttons.js';
import { showModal, overlayPanelItemListRenderer, overlayMessageRenderer } from './components/dialog.js';

export function updatePlaybackMenu(popup) {
    const panel = popup.overlaySectionRenderer.overlay.overlayTwoPanelRenderer.actionPanel.overlayPanelRenderer;
    const items = panel.content.overlayPanelItemListRenderer.items;

    for (const item of items) {
        const link = item?.compactLinkRenderer;
        const icon = link?.icon?.iconType;
        if (icon !== 'SLOW_MOTION_VIDEO' && icon !== 'SPEEDOMETER') continue;

        if (link.subtitle) link.subtitle.simpleText = t('player.withTizenTube');
        link.serviceEndpoint = {
            clickTrackingParams: 'null',
            signalAction: { customAction: { action: 'TT_SPEED_SETTINGS_SHOW', parameters: [] } }
        };
    }

    items.splice(2, 0, buttonItem(
        { title: t('player.miniPlayer') }, { icon: 'CLEAR_COOKIES' }, [{ customAction: { action: 'ENTER_MP' } }]
    ));
    items.splice(3, 0, buttonItem(
        { title: t('player.share.button') }, { icon: 'OPEN_IN_NEW' }, [{ customAction: { action: 'SHARE' } }]
    ));
    items.splice(3, 0, buttonItem(
        { title: t('player.screenOff') }, { icon: 'EYE_OFF' }, [{ customAction: { action: 'SCREEN_OFF' } }]
    ));

    const app = window.h5vcc?.tizentube;
    if (app?.HasSystemFeature && app.HasSystemFeature('android.software.picture_in_picture')) {
        items.splice(3, 0, buttonItem(
            { title: t('player.pictureInPicture') }, { icon: 'TV' },
            [{ customAction: { action: 'ENTER_PIP' } }, { signalAction: { signal: 'POPUP_BACK' } }]
        ));
    }
}

export function showShareCode() {
    const videoPlayer = document.querySelector('.html5-video-player');
    const videoData = videoPlayer.getVideoData();
    const videoId = videoData.video_id;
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
