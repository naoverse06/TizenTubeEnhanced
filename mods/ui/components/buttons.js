// SPDX-License-Identifier: GPL-3.0-only

export function buttonItem(title, icon, commands) {
    const compactLinkRenderer = { serviceEndpoint: { commandExecutorCommand: { commands } } };
    if (title) compactLinkRenderer.title = { simpleText: title.title };
    if (title?.subtitle) compactLinkRenderer.subtitle = { simpleText: title.subtitle };
    if (icon?.icon) compactLinkRenderer.icon = { iconType: icon.icon };
    if (icon?.thumbnail) compactLinkRenderer.thumbnail = icon.thumbnail;
    if (icon?.secondaryIcon) compactLinkRenderer.secondaryIcon = { iconType: icon.secondaryIcon };
    return { compactLinkRenderer };
}

export function createButtonRenderer(isDisabled, text, iconType, command) {
    return {
        isDisabled,
        text: { runs: [{ text }] },
        icon: { iconType },
        command,
        trackingParams: null
    };
}
