// SPDX-License-Identifier: GPL-3.0-only

export function refreshComponents(selector) {
    // Components can stay mounted behind Settings. YouTube renames the
    // refresh method, but it queues the current state unchanged.
    for (const element of document.querySelectorAll(selector)) {
        const instance = element.__instance;
        if (!instance) continue;
        let prototype = Object.getPrototypeOf(instance);
        while (prototype && prototype !== Object.prototype) {
            const methods = Object.values(Object.getOwnPropertyDescriptors(prototype));
            const refresh = methods.find(({ value }) => typeof value === 'function' &&
                value !== prototype.constructor && /nextState:\s*this\.state\b/.test(value));
            if (refresh) {
                refresh.value.call(instance);
                break;
            }
            prototype = Object.getPrototypeOf(prototype);
        }
    }
}
