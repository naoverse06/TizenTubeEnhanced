// YouTube can replace the active client when switching profiles or pages.
export function sendCommand(command, context) {
    for (const key in window._yttv) {
        const client = window._yttv[key]?.instance;
        if (client?.resolveCommand) return client.resolveCommand(command, context);
    }
}
