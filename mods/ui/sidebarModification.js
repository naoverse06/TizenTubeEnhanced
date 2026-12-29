import { settingCommand } from '../youtube/settingCommands.js';
import { getGuide } from '../youtube/innerTube.js';
import { configRead, configWrite } from '../config.js';
import { buttonItem, createButtonRenderer } from './components/buttons.js';
import { showModal, overlayPanelItemListRenderer } from './components/dialog.js';
import { showToast } from './components/toast.js';
import { t } from 'i18next';

export function sidebarEntryKey(entry) {
    const endpoint = entry?.navigationEndpoint;
    if (endpoint?.browseEndpoint?.browseId) return endpoint.browseEndpoint.browseId;
    if (endpoint?.searchEndpoint) return 'search';
    if (endpoint?.reelWatchEndpoint) return 'shorts';
}

const GUIDE_OPTIONS = 'settings.options.uiSettings.options';

export default function showGuideSettings(settingType, parameters) {
    if (settingType === 'SHOW_GUIDE_BUTTONS') return showMoveButtons(parameters.item);
    if (settingType === 'MOVE_GUIDE_BUTTON') {
        moveEntry(parameters.item, parameters.direction);
        return showGuideList('', true);
    }
    return showGuideList(settingType, parameters === true);
}

function moveEntry(item, direction) {
    const order = configRead('sidebarContentsOrder');
    const key = sidebarEntryKey(item.guideEntryRenderer);
    const index = order.findIndex(entry => (entry?.browseId || entry) === key);
    if (index === -1) return;

    const offset = direction === 'up' ? -1 : direction === 'down' ? 1 : 0;
    const target = index + offset;
    if (target >= 0 && target < order.length) {
        [order[index], order[target]] = [order[target], order[index]];
    }
    configWrite('sidebarContentsOrder', order);
}

function showMoveButtons(item) {
    function moveButton(direction, label, icon) {
        const key = `${GUIDE_OPTIONS}.sortSidebarContents.${label}`;
        const parameters = { settingType: 'SHOW_GUIDE_BUTTONS', direction, item };
        return buttonItem(
            { title: t(`${key}.title`), subtitle: t(`${key}.subtitle`) },
            { icon },
            [
                { customAction: { action: 'MOVE_GUIDE_BUTTON', parameters } },
                { signalAction: { signal: 'POPUP_BACK' } }
            ]
        );
    }

    const title = item.guideEntryRenderer.formattedTitle.simpleText;
    const buttons = [
        moveButton('up', 'moveUp', 'UP_ARROW'),
        moveButton('down', 'moveDown', 'DOWN_ARROW')
    ];
    showModal(title, overlayPanelItemListRenderer(buttons), 'tt-move-guide-button-modal');
}

async function showGuideList(settingType, update) {
    const guide = await getGuide().catch(() => null);
    const section = guide?.items?.[0]?.guideSectionRenderer;
    // The filtered list omits entries the viewer may want to show again.
    const items = section?.originalItems || section?.items;
    if (!Array.isArray(items)) return;

    const editingVisibility = settingType === 'disabledSidebarContents';
    const disabled = editingVisibility ? configRead(settingType) : null;
    const buttons = [];
    for (const item of items) {
        const entry = item?.guideEntryRenderer;
        const title = entry?.formattedTitle?.simpleText;
        const key = sidebarEntryKey(entry);
        if (!title || (editingVisibility && !key)) continue;

        const parameters = { settingType, idx: buttons.length, item };
        const commands = [];
        const icon = { icon: entry.icon?.iconType };
        if (editingVisibility) {
            icon.secondaryIcon = disabled?.includes(key) ? 'CHECK_BOX' : 'CHECK_BOX_OUTLINE_BLANK';
            commands.push(settingCommand(settingType, { arrayValue: key }));
            commands.push({ customAction: { action: 'RELOAD_GUIDE_OPTIONS', parameters } });
        } else {
            commands.push({ customAction: { action: 'SHOW_GUIDE_BUTTONS', parameters } });
        }
        buttons.push(buttonItem({ title }, icon, commands));
    }

    const menu = editingVisibility ? 'disableSidebarContents' : 'sortSidebarContents';
    const label = `${GUIDE_OPTIONS}.${menu}`;
    showModal(
        { title: t(`${label}.title`), subtitle: t(`${label}.subtitle`) },
        overlayPanelItemListRenderer(buttons),
        'tt-sidebar-settings',
        update
    );
}

export function toggleSidebarChannel({ browseId, title }) {
    const channels = configRead('sidebarContentsOrder');
    const index = channels.findIndex(item => item.browseId === browseId);
    if (index === -1) channels.push({ browseId, title });
    else channels.splice(index, 1);

    configWrite('sidebarContentsOrder', channels);
    showToast(t('toasts.sidebarContentsUpdated.title'), t('toasts.sidebarContentsUpdated.subtitle'));
}

export function addSidebarButton(channel, responseContext) {
    const title = channel.title.simpleText;
    let browseId = null;
    for (const service of responseContext.serviceTrackingParams) {
        const parameter = service.params.find(param => param.key === 'browse_id');
        if (parameter) browseId = parameter.value;
        if (browseId) break;
    }

    const inSidebar = configRead('sidebarContentsOrder')?.some(item =>
        (typeof item === 'object' ? item.browseId : item) === browseId);
    const label = inSidebar
        ? t('settings.options.uiSettings.options.sortSidebarContents.removeFromSidebar')
        : t('settings.options.uiSettings.options.sortSidebarContents.addToSidebar');

    channel.buttons.push({
        buttonRenderer: createButtonRenderer(false, label, inSidebar ? 'REMOVE' : 'ADD', {
            customAction: { action: 'ADD_OR_REMOVE_CHANNEL_TO_SIDEBAR', parameters: { browseId, title } }
        })
    });
}
