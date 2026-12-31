// SPDX-License-Identifier: GPL-3.0-only

const MS_PER_MINUTE = 60_000;
const formats = new Map();

export function formatClock(date, twelveHour, seconds) {
    const language = window.yt?.config_?.HL || window.navigator?.language || 'en';
    const key = `${language}:${twelveHour}:${seconds}`;
    if (!formats.has(key)) {
        const options = {
            timeZone: 'UTC',
            hourCycle: twelveHour ? 'h12' : 'h23',
            hour: '2-digit', minute: '2-digit', second: seconds ? '2-digit' : undefined
        };
        try {
            formats.set(key, new Intl.DateTimeFormat(language, options));
        } catch {
            formats.set(key, new Intl.DateTimeFormat('en', options));
        }
    }
    // A cached formatter keeps its original time zone. Apply the date's local offset on each tick.
    const localTime = date.getTime() - date.getTimezoneOffset() * MS_PER_MINUTE;
    return formats.get(key).format(localTime);
}
