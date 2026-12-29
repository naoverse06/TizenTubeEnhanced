// SPDX-License-Identifier: GPL-3.0-only

const LOOKUP_WAIT_MS = 1500;
const REQUEST_TIMEOUT_MS = 8000;
const RATE_LIMIT_MS = 10 * 60 * 1000;
const MAX_REQUESTS = 12;
// Share capacity across overlapping pages and settings resets.
const inFlight = new Set();

// YouTube's public oEmbed response identifies the uploader without a signed-in request.
export function createUploaderLookup(save) {
    const asked = new Map();
    let pausedUntil = 0;

    async function ask(id) {
        const watch = 'https://www.youtube.com/watch?v=' + id;
        const controller = typeof AbortController === 'function' ? new AbortController() : null;
        let timer;
        try {
            // Late answers can help on the next visit. Bound both fetch and body reads even on older TVs.
            const timeout = new Promise((_, reject) => {
                timer = setTimeout(() => {
                    controller?.abort();
                    reject(Error('Uploader lookup timed out'));
                }, REQUEST_TIMEOUT_MS);
            });
            const request = fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent(watch), {
                credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', signal: controller?.signal
            });
            const response = await Promise.race([request, timeout]);
            if (response.ok) {
                const { author_url, author_name } = await Promise.race([response.json(), timeout]);
                return save(id, author_url, author_name);
            }
            // Private videos and videos with embedding disabled will keep failing.
            if (response.status < 500 && response.status !== 429) return;
            if (response.status === 429) pausedUntil = Date.now() + RATE_LIMIT_MS;
        } catch {
            // Transient errors can be retried next time this video appears.
        } finally {
            clearTimeout(timer);
        }
        asked.delete(id);
    }

    return async (ids, lists, enabled = () => true) => {
        let expired = false;
        let timer;
        const timeout = new Promise(resolve => {
            timer = setTimeout(() => { expired = true; resolve(); }, LOOKUP_WAIT_MS);
        });
        async function load() {
            const tasks = [lists];
            for (const id of ids) {
                while (!asked.has(id) && inFlight.size >= MAX_REQUESTS) {
                    await Promise.race([...inFlight, timeout]);
                    if (expired) return;
                }
                if (!enabled() || Date.now() < pausedUntil) break;
                if (!asked.has(id)) {
                    if (asked.size >= 1500) asked.delete(asked.keys().next().value);
                    const request = ask(id);
                    asked.set(id, request);
                    inFlight.add(request);
                    request.then(() => inFlight.delete(request));
                }
                tasks.push(asked.get(id));
            }
            await Promise.all(tasks);
        }
        await Promise.race([timeout, load()]);
        clearTimeout(timer);
    };
}

// YouTube requests the first page before the TV client is ready.
export function holdEarlyBrowse(prepare) {
    const pending = window.pendingEarlyBrowse;
    if (typeof pending?.then !== 'function') return;
    const held = pending.then(async result => {
        try {
            await prepare(await result?.response);
        } catch {
            // Leave a failed response for YouTube to handle.
        }
        return result;
    });
    held.catch(() => {});
    window.pendingEarlyBrowse = held;
}

export function holdBrowseResponses(prepare, enabled) {
    const app = Object.values(window._yttv || {}).find(value => value?.mappings);
    const entry = app?.mappings.get?.('KabukiInnerTubeClient') || app?.get?.('KabukiInnerTubeClient');
    const client = entry?.value || entry;
    if (typeof client?.fetch !== 'function') return false;

    const request = client.fetch;
    client.fetch = function (options) {
        const result = request.apply(this, arguments);
        if (options?.path !== '/youtubei/v1/browse' || !enabled() || typeof result?.subscribe !== 'function') return result;
        const subscribe = result.subscribe;
        result.subscribe = function (observer, error, complete) {
            const target = typeof observer === 'function' ? { next: observer, error, complete } : observer || {};
            // A delayed response must still arrive before completion, unless the viewer left.
            let canceled = false;
            const subscribed = () => !canceled && !target.closed;
            let queue;
            function deliver(type, value) {
                const send = () => { if (subscribed()) target[type]?.(value); };
                if (queue) queue = queue.then(send);
                else send();
            }
            const subscription = subscribe.call(this, {
                next(response) {
                    const waiting = prepare(response, subscribed);
                    if (waiting) queue = Promise.resolve(queue).then(() => waiting);
                    deliver('next', response);
                },
                error: value => deliver('error', value),
                complete: () => deliver('complete')
            });
            if (typeof target.add === 'function') target.add(subscription);
            if (typeof subscription?.unsubscribe !== 'function') return subscription;
            // The source can finish before delivery. Only explicit cancellation drops pending events.
            return Object.create(subscription, {
                unsubscribe: { value() {
                    canceled = true;
                    subscription.unsubscribe();
                } }
            });
        };
        return result;
    };
    return true;
}
