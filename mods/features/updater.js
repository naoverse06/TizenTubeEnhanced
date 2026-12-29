import { APP_NAME, buttonItem, showModal, showToast, overlayPanelItemListRenderer, overlayMessageRenderer } from '../ui/ytUI.js';
import { configRead, configWrite, configChangeEmitter } from '../config.js';
import { fetchReleases, selectUpdate } from './releases.js';
import { t } from 'i18next';

const key = 'settings.options.updater.';
let checking;
let pending;
let manuallyChecked = false;

export function installedApp() {
    const app = window.h5vcc?.tizentube;
    const updater = window.TceUpdater;
    if (typeof updater?.getVersionCode !== 'function' || typeof updater.download !== 'function' ||
        typeof app?.GetVersion !== 'function' || typeof app.GetArchitecture !== 'function') return null;
    try {
        return { version: app.GetVersion(), code: updater.getVersionCode(), abi: app.GetArchitecture() };
    } catch {
        return null;
    }
}

function channel() {
    return configRead('apkUpdateChannel') === 'dev' ? 'dev' : 'main';
}

configChangeEmitter.addEventListener('configChange', ({ detail }) => {
    if (detail.key === 'apkUpdateChannel') {
        checking?.controller?.abort();
        pending = checking = null;
        configWrite('dontCheckUpdateUntil', 0);
    }
});

// Wait until the initial home page reload has finished before opening a dialog.
setTimeout(() => {
    if (manuallyChecked || !configRead('enableUpdater')) return;
    if (configRead('dontCheckUpdateUntil') > Date.now() / 1000) return;
    checkForUpdates();
}, 2500);

function toast(name) {
    showToast(t(key + name + '.title'), t(key + name + '.subtitle'));
}

function offerUpdate(current, update) {
    const option = (name, icon, action) => buttonItem(
        { title: t(key + name + '.title'), subtitle: t(key + name + '.subtitle') },
        { icon },
        [
            { customAction: { action, parameters: update.code } },
            { signalAction: { signal: 'POPUP_BACK' } }
        ]
    );
    const date = new Date(update.date);
    const notes = [
        Number.isFinite(date.getTime()) ? t(key + 'releaseDate', { date: date.toLocaleString() }) : '',
        update.notes.replace(/[#*]/g, '').trim().slice(0, 4000)
    ].filter(Boolean).join('\n');
    const buttons = [
        option('updateNow', 'DOWN_ARROW', 'UPDATE_DOWNLOAD'),
        option('remindLater', 'SEARCH_HISTORY', 'UPDATE_REMIND_LATER'),
        // Keep the existing spacer to preserve the TV overlay layout after input.
        overlayMessageRenderer(' ')
    ];
    if (notes) buttons.push(overlayMessageRenderer(notes));
    const subtitleKey = key + 'updateAvailable.subtitle';
    const versions = { currentVersion: current.version, latestVersion: update.version };
    const subtitle = t(subtitleKey, versions);
    showModal(
        {
            title: t(key + 'updateAvailable.title'),
            // Older translations include the app name in a sentence. Use the version pair until they are updated.
            subtitle: subtitle.includes(APP_NAME) ? t(subtitleKey, { ...versions, lng: 'en' }) : subtitle
        },
        overlayPanelItemListRenderer(buttons),
        'tt-update-modal',
        false
    );
}

export default async function checkForUpdates(manual = false) {
    const current = installedApp();
    if (!current) return;
    if (manual) manuallyChecked = true;
    if (checking) {
        if (manual) checking.manual = true;
        return;
    }
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const request = { channel: channel(), manual, controller };
    checking = request;
    pending = null;
    let timer;
    try {
        const releases = await Promise.race([
            fetchReleases(controller?.signal),
            new Promise((_, reject) => {
                timer = setTimeout(() => {
                    controller?.abort();
                    reject(Error('GitHub Releases timeout'));
                }, 15000);
            })
        ]);
        if (checking !== request || channel() !== request.channel ||
            (!request.manual && !configRead('enableUpdater'))) return;
        const update = selectUpdate(releases, current, request.channel);
        if (update) {
            pending = { update, channel: request.channel };
            offerUpdate(current, update);
        } else if (request.manual) showToast(t(key + 'upToDate.title'));
    } catch (error) {
        if (checking !== request) return;
        pending = null;
        console.warn('TCE update check failed', error);
        if (request.manual) toast('checkFailed');
    } finally {
        clearTimeout(timer);
        if (checking === request) checking = null;
    }
}

// The TV command carries only the displayed version code, never an arbitrary download URL.
export function respondToUpdate(code, download) {
    if (!pending || pending.update.code !== code || pending.channel !== channel()) return;
    const { update } = pending;
    pending = null;
    if (!download) {
        configWrite('dontCheckUpdateUntil', Math.floor(Date.now() / 1000) + 86400);
        return;
    }
    try {
        const accepted = window.TceUpdater.download(update.version, update.code, update.sha256);
        if (accepted === true) return toast('downloading');
    } catch (error) {
        console.warn('TCE download request failed', error);
    }
    toast('downloadFailed');
}
