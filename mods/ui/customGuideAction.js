import { configChangeEmitter, configRead, configWrite } from "../config.js";
import getCommandExecutor from "./customCommandExecution.js";
import { t } from "i18next";

export function updateGuide(response) {
    const sections = response?.items;
    if (!Array.isArray(sections) || !Array.isArray(sections[0]?.guideSectionRenderer?.items)) return;
    try {
        applyGuideSettings(sections);
    } catch (error) {
        // A guide or storage error must not turn a valid response into a parse failure.
        console.error('Could not update the sidebar:', error);
    }
}

export function sidebarEntryKey(entry) {
    if (entry?.tceRefresh) return 'refresh';
    const endpoint = entry?.navigationEndpoint;
    if (endpoint?.browseEndpoint?.browseId) return endpoint.browseEndpoint.browseId;
    if (endpoint?.searchEndpoint) return 'search';
    if (endpoint?.reelWatchEndpoint) return 'shorts';
}

export function isHiddenSidebarChannel(entry) {
    if (!entry?.thumbnail || !configRead('disableChannelsOnSidebar')) return false;
    const key = sidebarEntryKey(entry);
    return !key || !configRead('sidebarContentsOrder').some(item => item?.browseId === key);
}

function isHomeEntry(key) {
    return key === 'FEtopics' || key === 'FEwhat_to_watch';
}

export function hasManualSidebarOrder(order) {
    return order.some(item => typeof item === 'string');
}

export function sidebarOrder(availableKeys) {
    const order = configRead('sidebarContentsOrder').slice();
    if (!hasManualSidebarOrder(order)) {
        // Only pins exist. Build the first manual order from the profile being edited.
        return availableKeys.map(key => {
            const pin = order.find(item => item.browseId === key);
            return pin ? { ...pin, ordered: true } : key;
        });
    }
    if (order.includes('refresh')) return order;

    // Follow the current profile's Home until the viewer saves a custom order.
    const disabled = configRead('disabledSidebarContents');
    const home = order.findIndex(key =>
        isHomeEntry(key) && availableKeys.includes(key) && !disabled?.includes(key));
    if (home !== -1) order.splice(home + 1, 0, 'refresh');
    return order;
}

export function orderedSidebarItems(guideSection) {
    // Rebuild cached guides from the unfiltered list without duplicating Refresh.
    const items = Array.isArray(guideSection?.originalItems) ? guideSection.originalItems : guideSection?.items;
    if (!Array.isArray(items)) return;
    const remaining = items.filter(item =>
        !item?.guideEntryRenderer?.tceRefresh && !item?.guideEntryRenderer?.tcePinned);
    const order = configRead('sidebarContentsOrder');
    if (!Array.isArray(order)) return items;
    const keys = new Set(order.map(item => item?.browseId || item));
    const oldLength = order.length;
    const availableKeys = remaining.map(item => sidebarEntryKey(item?.guideEntryRenderer));
    if (!hasManualSidebarOrder(order)) {
        // Keep unknown items (including Kids) in place until the viewer explicitly sorts.
        for (const pin of order) {
            if (pin?.browseId && !availableKeys.includes(pin.browseId)) remaining.push(pinnedChannel(pin));
        }
        const disabled = configRead('disabledSidebarContents');
        const home = availableKeys.findIndex(key => isHomeEntry(key) && !disabled.includes(key));
        const refresh = refreshButton(availableKeys.find(isHomeEntry));
        remaining.splice(home < 0 ? remaining.length : home + 1, 0, refresh);
        return remaining;
    }
    for (const key of availableKeys) {
        if (key && !keys.has(key)) {
            order.push(key);
            keys.add(key);
        }
    }
    if (order.length !== oldLength) configWrite('sidebarContentsOrder', order);

    // Without Home or a saved position, Refresh stays last, even after unknown entries.
    remaining.push(refreshButton(availableKeys.find(isHomeEntry)));
    const ordered = [];
    for (const setting of sidebarOrder(availableKeys)) {
        const key = setting?.browseId || setting;
        const index = remaining.findIndex(item => sidebarEntryKey(item?.guideEntryRenderer) === key);
        if (index !== -1) {
            ordered.push(remaining.splice(index, 1)[0]);
        } else if (setting?.browseId) {
            ordered.push(pinnedChannel(setting));
        }
    }
    // The saved order is shared across profiles. Kids entries may have no known endpoint (#643, #648).
    return ordered.concat(remaining);
}

function pinnedChannel({ browseId, title }) {
    return {
        guideEntryRenderer: {
            tcePinned: true,
            navigationEndpoint: { browseEndpoint: { browseId } },
            trackingParams: null,
            formattedTitle: { simpleText: title },
            icon: { iconType: 'PERSON' }
        }
    };
}

function applyGuideSettings(sections) {
    const guideSection = sections[0].guideSectionRenderer;
    guideSection.items = orderedSidebarItems(guideSection);
    const disabledSidebarContents = configRead('disabledSidebarContents');
    for (const group of sections) {
        const section = group?.guideSectionRenderer;
        if (!Array.isArray(section?.items)) continue;
        section.originalItems = section.items;
        section.items = section.items.filter(item => {
            const entry = item?.guideEntryRenderer;
            if (entry?.tceRefresh) return configRead('showRefreshButtonOnSidebar');
            return !entry || (!disabledSidebarContents?.includes(sidebarEntryKey(entry)) && !isHiddenSidebarChannel(entry));
        });
    }
}

function refreshButton(browseId = 'FEtopics') {
    return {
        guideEntryRenderer: {
            tceRefresh: { browseId },
            formattedTitle: { simpleText: t('sidebar.refresh') },
            icon: { iconType: 'REPLAY' },
            // YouTube runs this endpoint on focus. Only OK should reload the feed.
            navigationEndpoint: { commandExecutorCommand: { commands: [] } },
            trackingParams: null
        }
    };
}

export function watchGuideSettings() {
    const settings = ['disabledSidebarContents', 'showRefreshButtonOnSidebar', 'disableChannelsOnSidebar', 'sidebarContentsOrder'];
    configChangeEmitter.addEventListener('configChange', ({ detail: { key } }) => {
        if (settings.includes(key)) refreshSidebar();
    });
}

export function refreshSidebar() {
    const executor = getCommandExecutor();
    if (executor) executor.executeFunction(new executor.commandFunction('reloadGuideAction'));
}
