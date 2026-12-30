// SPDX-License-Identifier: GPL-3.0-only

import { t } from 'i18next';
import { configRead } from '../../config.js';
import { choiceMenu, toggle } from './optionMenu.js';

const label = key => t('settings.options.misc.options.' + key);

export function generalSettings() {
    const hide = { on: false, off: true };
    return [
        startupPageSettings(),
        profileSettings(),
        toggle(label('skipProfilesOnExit'), 'EXIT_TO_APP', 'enableWhosWatchingMenuOnAppExit', label('skipProfilesOnExitHint'), hide),
        toggle(label('hideSignIn'), 'NOTIFICATIONS', 'enableSigninReminder', label('hideSignInHint'), hide)
    ];
}

function profileSettings() {
    const title = label('profiles');
    const current = !configRead('enableWhoIsWatchingMenu') ? 'never'
        : configRead('permanentlyEnableWhoIsWatchingMenu') ? 'always' : 'default';
    const menu = choiceMenu(title, 'ACCOUNT_CIRCLE', {
        current,
        changes: value => ({
            enableWhoIsWatchingMenu: value !== 'never',
            permanentlyEnableWhoIsWatchingMenu: value === 'always'
        })
    }, [
        { name: label('neverShow'), icon: 'VISIBILITY_OFF', value: 'never' },
        { name: t('common.youtubeDefault'), icon: 'VIDEO_YOUTUBE', value: 'default' },
        { name: label('alwaysShow'), icon: 'ACCOUNT_CIRCLE', value: 'always' }
    ]);
    return { ...menu, menuHeader: { title, subtitle: label('resume') } };
}

function startupPageSettings() {
    const pages = [
        ['home', 'HOME', 'FEtopics'],
        ['subscriptions', 'SUBSCRIPTIONS', 'FEsubscriptions'],
        ['library', 'TAB_LIBRARY', 'FElibrary'],
        ['search', 'SEARCH'],
        ['music', 'YOUTUBE_MUSIC', 'FEtopics_music'],
        ['live', 'LIVE', 'FEtopics_live'],
        ['gaming', 'GAMING', 'FEtopics_gaming'],
        ['news', 'NEWS', 'FEtopics_news'],
        ['sports', 'TROPHY', 'FEtopics_sports'],
        ['moviesAndTv', 'CLAPPERBOARD', 'FEtopics_movies'],
        ['podcasts', 'BROADCAST', 'FEtopics_podcasts'],
        ['more', 'TAB_MORE', 'FEtopics_more']
    ].map(([key, icon, browseId]) => ({
        name: t('settings.options.uiSettings.options.categories.' + key),
        icon,
        value: JSON.stringify(browseId ? { browseEndpoint: { browseId } } : { searchEndpoint: { query: '' } })
    }));

    // Both a saved Home endpoint and a reload without an endpoint mean Home.
    const home = pages[0].value;
    const current = configRead('reloadHomeOnStartup') ? configRead('launchToOnStartup') ?? home : null;
    return choiceMenu(t('settings.options.uiSettings.options.launchToOnStartup.title'), 'HOME', {
        current,
        changes: value => ({ reloadHomeOnStartup: value !== null, launchToOnStartup: value === home ? null : value })
    }, [
        { name: t('common.youtubeDefault'), icon: 'VIDEO_YOUTUBE', subtitle: label('noReload'), value: null },
        ...pages
    ]);
}
