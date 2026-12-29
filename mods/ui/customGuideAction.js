import { configChangeEmitter, configRead, configWrite } from "../config.js";
import getCommandExecutor from "./customCommandExecution.js";
import { sidebarEntryKey } from "./sidebarModification.js";
import { GuideEntryRenderer } from "./ytUI.js";

const origParse = JSON.parse;
JSON.parse = function () {
    const response = origParse.apply(this, arguments);
    const sections = response?.items;
    if (!Array.isArray(sections) || !Array.isArray(sections[0]?.guideSectionRenderer?.items)) return response;
    try {
        updateGuide(sections);
    } catch (error) {
        // A guide or storage error must not turn a valid response into a parse failure.
        console.error('Could not update the sidebar:', error);
    }
    return response;
};

function updateGuide(sections) {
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
                ordered.push(GuideEntryRenderer(setting.title, { browseEndpoint: { browseId: key } }, 'PERSON'));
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

configChangeEmitter.addEventListener('configChange', (e) => {
    if (e.detail.key === 'disabledSidebarContents' || e.detail.key === 'disableChannelsOnSidebar' || e.detail.key === 'sidebarContentsOrder') {
        const commandExecutor = getCommandExecutor();
        if (commandExecutor) {
            commandExecutor.executeFunction(new commandExecutor.commandFunction('reloadGuideAction'));
        }
    }
});
