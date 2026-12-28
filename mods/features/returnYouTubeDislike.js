// SPDX-License-Identifier: GPL-3.0-only

const minute = 60_000;
const cache = new Map();
const pending = new Map();
const recent = [];
let dayStart = Date.now();
let dailyRequests = 0;
let retryAt = 0;

// https://returnyoutubedislike.com/docs/usage-rights
function canRequest() {
    const now = Date.now();
    while (recent.length && recent[0] <= now - minute) recent.shift();
    if (now - dayStart >= 1440 * minute) {
        dayStart = now;
        dailyRequests = 0;
    }
    if (now < retryAt || recent.length >= 100 || dailyRequests >= 10000) return false;
    recent.push(now);
    dailyRequests++;
    return true;
}

async function lookup(id, signal) {
    const response = await fetch('https://returnyoutubedislikeapi.com/votes?videoId=' + id, {
        credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', signal
    });
    if (response.status === 408 || response.status >= 500) throw Error('Temporary RYD error');
    if (response.status === 429) {
        const retry = response.headers.get('Retry-After');
        const until = Number(retry) ? Date.now() + Number(retry) * 1000 : Date.parse(retry);
        retryAt = Math.max(retryAt, Date.now() + minute, until || 0);
    }
    if (!response.ok) return null;
    const data = await response.json();
    if (data?.id !== id || data.deleted || !Number.isSafeInteger(data.dislikes) || data.dislikes < 0) return null;
    const likes = Number.isSafeInteger(data.likes) && data.likes >= 0 ? data.likes : null;
    return { likes, dislikes: data.dislikes };
}

async function load(id, stillWatching) {
    for (let attempt = 0; attempt < 2; attempt++) {
        if (!canRequest()) return null;
        const controller = typeof AbortController === 'function' ? new AbortController() : null;
        let timer;
        try {
            // Older TVs lack AbortController. Bound the wait for the body as well.
            const timeout = new Promise((_, reject) => {
                timer = setTimeout(() => {
                    controller?.abort();
                    reject(Error('RYD timed out'));
                }, 8000);
            });
            return await Promise.race([lookup(id, controller?.signal), timeout]);
        } catch {
            if (attempt || !stillWatching?.()) return null;
        } finally {
            clearTimeout(timer);
        }
        await new Promise(resolve => setTimeout(resolve, 1500));
        if (!stillWatching()) return null;
    }
}

export async function getRatings(id, stillWatching) {
    if (typeof id !== 'string' || !/^[\w-]{11}$/.test(id)) return null;
    const entry = cache.get(id);
    if (entry?.expires > Date.now()) return entry.counts;
    if (pending.has(id)) return pending.get(id);

    const request = load(id, stillWatching);
    pending.set(id, request);
    try {
        const counts = await request;
        if (counts) {
            if (cache.size >= 50) cache.delete(cache.keys().next().value);
            cache.set(id, { counts, expires: Date.now() + 5 * minute });
        }
        return counts;
    } finally {
        pending.delete(id);
    }
}
