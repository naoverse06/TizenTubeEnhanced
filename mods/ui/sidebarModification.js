import { settingCommand } from '../youtube/settingCommands.js';
import { getGuide } from '../youtube/innerTube.js';
import { configRead, configWrite } from '../config.js';
import { buttonItem, createButtonRenderer } from './components/buttons.js';
import { settingsIcon } from './settings/settingsIcons.js';
import { showModal, overlayPanelItemListRenderer } from './components/dialog.js';
import { showToast } from './components/toast.js';
import {
    hasManualSidebarOrder, sidebarEntryKey, isHiddenSidebarChannel, sidebarOrder, orderedSidebarItems
} from './customGuideAction.js';
import { t } from 'i18next';

const GUIDE_OPTIONS = 'settings.options.uiSettings.options';

export default function showGuideSettings(settingType, parameters) {
    if (settingType === 'SHOW_GUIDE_BUTTONS') return showMoveButtons(parameters);
    if (settingType === 'MOVE_GUIDE_BUTTON') {
        moveEntry(parameters);
        return showGuideList('sortSidebarContents', true, parameters.key);
    }
    return showGuideList(settingType, !!parameters, parameters?.key);
}

function moveEntry({ key, menuKeys, direction }) {
    // Only swap the two menu entries. Other profiles may have extra items between them.
    const row = menuKeys.indexOf(key);
    const neighbor = menuKeys[row + (direction === 'up' ? -1 : 1)];
    if (row === -1 || !neighbor) return;

    const order = sidebarOrder(menuKeys);
    if (!order.includes('refresh')) order.push('refresh');
    const index = order.findIndex(entry => (entry?.browseId || entry) === key);
    const target = order.findIndex(entry => (entry?.browseId || entry) === neighbor);
    if (index === -1 || target === -1) return;

    [order[index], order[target]] = [order[target], order[index]];
    configWrite('sidebarContentsOrder', order);
}

function showMoveButtons({ title, key, menuKeys }) {
    function moveButton(direction, label, icon) {
        const text = `${GUIDE_OPTIONS}.sortSidebarContents.${label}`;
        const parameters = { key, menuKeys, direction };
        return buttonItem(
            { title: t(`${text}.title`) },
            settingsIcon(icon),
            [
                { customAction: { action: 'MOVE_GUIDE_BUTTON', parameters } },
                { signalAction: { signal: 'POPUP_BACK' } }
            ]
        );
    }

    const buttons = [
        moveButton('up', 'moveUp', 'arrow_upward'),
        moveButton('down', 'moveDown', 'arrow_downward')
    ];
    showModal(title, overlayPanelItemListRenderer(buttons), 'tt-move-guide-button-modal');
}

async function showGuideList(settingType, update, selectedKey) {
    const guide = await getGuide().catch(() => null);
    // Some TV clients return a raw guide without running the page's JSON parser.
    const items = orderedSidebarItems(guide?.items?.[0]?.guideSectionRenderer);
    if (!Array.isArray(items)) return;

    const editingVisibility = settingType === 'disabledSidebarContents';
    const disabled = configRead('disabledSidebarContents');
    const entries = items.map(item => item?.guideEntryRenderer).filter(entry => entry?.formattedTitle?.simpleText);
    const menuKeys = editingVisibility ? null : entries.map(sidebarEntryKey).filter(Boolean);
    const buttons = [];
    let selectedIndex = 0;
    for (const entry of entries) {
        const title = entry.formattedTitle.simpleText;
        const key = sidebarEntryKey(entry);
        if (editingVisibility && (!key || isHiddenSidebarChannel(entry))) continue;

        const commands = [];
        const icon = { icon: entry.icon?.iconType || 'PERSON' };
        const checked = entry.tceRefresh ? configRead('showRefreshButtonOnSidebar')
            : !disabled.includes(key) && !isHiddenSidebarChannel(entry);
        if (key && key === selectedKey) selectedIndex = buttons.length;
        if (editingVisibility) {
            icon.secondaryIcon = checked ? 'CHECK_BOX' : 'CHECK_BOX_OUTLINE_BLANK';
            commands.push(entry.tceRefresh
                ? settingCommand('showRefreshButtonOnSidebar', { boolValue: !checked })
                : settingCommand(settingType, { arrayValue: key }));
            commands.push({ customAction: { action: 'RELOAD_GUIDE_OPTIONS', parameters: { settingType, key } } });
        } else if (key) {
            icon.secondaryIcon = 'CHEVRON_RIGHT';
            commands.push({ customAction: { action: 'SHOW_GUIDE_BUTTONS', parameters: { title, key, menuKeys } } });
        }
        const subtitle = !editingVisibility && !checked ? t('settings.options.navigation.hidden') : undefined;
        buttons.push(buttonItem({ title, subtitle }, icon, commands));
    }

    const menu = editingVisibility ? 'customizeSidebar' : 'sortSidebarContents';
    const label = `${GUIDE_OPTIONS}.${menu}`;
    showModal(
        { title: t(`${label}.title`), subtitle: t(`${label}.subtitle`) },
        overlayPanelItemListRenderer(buttons, selectedIndex),
        'tt-sidebar-settings',
        update
    );
}

export function toggleSidebarChannel({ browseId, title }) {
    if (!configRead('showChannelSidebarButton') || !browseId) return;
    const channels = configRead('sidebarContentsOrder').slice();
    const index = channels.findIndex(item => (item?.browseId || item) === browseId);
    const ordered = hasManualSidebarOrder(channels);
    if (index === -1 || typeof channels[index] === 'string') {
        const pin = { browseId, title };
        if (ordered) pin.ordered = true;
        if (index === -1) channels.push(pin);
        else channels[index] = pin;
    } else if (ordered || channels[index].ordered) {
        // Pins saved by older versions can have a manual position without the ordered flag.
        channels[index] = browseId;
    } else {
        channels.splice(index, 1);
    }

    configWrite('sidebarContentsOrder', channels);
    showToast(t('toasts.sidebarContentsUpdated.title'), t('toasts.sidebarContentsUpdated.subtitle'));
}

export function addSidebarButton(channel, responseContext) {
    const title = channel.title?.simpleText;
    if (!title || !Array.isArray(responseContext?.serviceTrackingParams)) return;
    let browseId = null;
    for (const service of responseContext.serviceTrackingParams) {
        const parameter = service.params?.find(param => param.key === 'browse_id');
        if (parameter) browseId = parameter.value;
        if (browseId) break;
    }

    if (!browseId) return;
    const inSidebar = configRead('sidebarContentsOrder').some(item => item?.browseId === browseId);
    const label = inSidebar
        ? t('settings.options.uiSettings.options.sortSidebarContents.removeFromSidebar')
        : t('settings.options.uiSettings.options.sortSidebarContents.addToSidebar');

    channel.buttons.push({
        buttonRenderer: createButtonRenderer(false, label, inSidebar ? 'REMOVE' : 'ADD', {
            customAction: { action: 'ADD_OR_REMOVE_CHANNEL_TO_SIDEBAR', parameters: { browseId, title } }
        })
    });
}
