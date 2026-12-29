import { configChangeEmitter, configRead, configWrite } from "../config.js";
import getCommandExecutor from "./customCommandExecution.js";
import { sidebarEntryKey } from "./sidebarModification.js";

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

function applyGuideSettings(sections) {
    const guideSection = sections[0].guideSectionRenderer;
    const order = configRead('sidebarContentsOrder');
    if (Array.isArray(order)) {
        const keys = new Set(order.map(item => item?.browseId || item));
        const oldLength = order.length;
        for (const item of guideSection.items) {
            const key = sidebarEntryKey(item?.guideEntryRenderer);
            if (key && !keys.has(key)) {
                order.push(key);
                keys.add(key);
            }
        }
        if (order.length !== oldLength) configWrite('sidebarContentsOrder', order);

        const remaining = guideSection.items.slice();
        const ordered = [];
        for (const setting of order) {
            const key = setting?.browseId || setting;
            const index = remaining.findIndex(item => sidebarEntryKey(item?.guideEntryRenderer) === key);
            if (index !== -1) {
                ordered.push(remaining.splice(index, 1)[0]);
            } else if (setting?.browseId) {
                ordered.push({
                    guideEntryRenderer: {
                        navigationEndpoint: { browseEndpoint: { browseId: key } },
                        trackingParams: null,
                        formattedTitle: { simpleText: setting.title },
                        icon: { iconType: 'PERSON' }
                    }
                });
            }
        }
        // The saved order is shared across profiles. Kids entries may have no known endpoint (#643, #648).
        guideSection.items = ordered.concat(remaining);
    }

    const disabledSidebarContents = configRead('disabledSidebarContents');
    const disableChannelsOnSidebar = configRead('disableChannelsOnSidebar');
    for (const group of sections) {
        const section = group?.guideSectionRenderer;
        if (!Array.isArray(section?.items)) continue;
        section.originalItems = section.items;
        section.items = section.items.filter(item => {
            const entry = item?.guideEntryRenderer;
            return !entry || (!disabledSidebarContents?.includes(sidebarEntryKey(entry))
                && !(disableChannelsOnSidebar && entry.thumbnail));
        });
    }
}

export function watchGuideSettings() {
    configChangeEmitter.addEventListener('configChange', ({ detail: { key } }) => {
        if (!['disabledSidebarContents', 'disableChannelsOnSidebar', 'sidebarContentsOrder'].includes(key)) return;
        refreshSidebar();
    });
}

export function refreshSidebar() {
    const executor = getCommandExecutor();
    if (executor) executor.executeFunction(new executor.commandFunction('reloadGuideAction'));
}
