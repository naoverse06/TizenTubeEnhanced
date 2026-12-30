import i18next from 'i18next';
import { offerUpdate, showUpdateStatus } from '../ui/updatePrompt.js';
import { configRead, configWrite, configChangeEmitter } from '../config.js';
import { fetchReleases, selectUpdate } from './releases.js';

const STARTUP_DELAY_MS = 2500;
const REQUEST_TIMEOUT_MS = 15000;
const REMINDER_DELAY_SECONDS = 24 * 60 * 60;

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

export function startUpdateChecks() {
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
    }, STARTUP_DELAY_MS);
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
                }, REQUEST_TIMEOUT_MS);
            })
        ]);
        if (checking !== request || channel() !== request.channel ||
            (!request.manual && !configRead('enableUpdater'))) return;
        const update = selectUpdate(releases, current, request.channel);
        if (update) {
            pending = { update, channel: request.channel };
            offerUpdate(current, update);
        } else if (request.manual) showUpdateStatus('upToDate');
    } catch (error) {
        if (checking !== request) return;
        pending = null;
        console.warn('TCE update check failed', error);
        if (request.manual) showUpdateStatus('checkFailed');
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
        configWrite('dontCheckUpdateUntil', Math.floor(Date.now() / 1000) + REMINDER_DELAY_SECONDS);
        return;
    }
    try {
        const updater = window.TceUpdater;
        const accepted = typeof updater.downloadWithLanguage === 'function'
            ? updater.downloadWithLanguage(update.version, update.code, update.sha256, i18next.resolvedLanguage || 'en')
            : updater.download(update.version, update.code, update.sha256);
        if (accepted === true) return showUpdateStatus('downloading');
    } catch (error) {
        console.warn('TCE download request failed', error);
    }
    showUpdateStatus('downloadFailed');
}
