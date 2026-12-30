import { createDefaultConfig } from './configDefaults.js';

const CONFIG_KEY = 'ytaf-configuration';
const defaultConfig = createDefaultConfig();

let localConfig;

try {
  localConfig = JSON.parse(window.localStorage[CONFIG_KEY]) ?? defaultConfig;
} catch (err) {
  console.warn('Config read failed:', err);
  localConfig = defaultConfig;
}

export function configRead(key) {
  if (localConfig[key] === undefined) {
    console.warn('Populating key', key, 'with default value', defaultConfig[key]);
    localConfig[key] = defaultConfig[key];
  }

  return localConfig[key];
}

export function configWrite(key, value) {
  configWriteMany({ [key]: value });
}

// One choice can change several keys. Listeners must see the complete selection.
export function configWriteMany(changes) {
  Object.assign(localConfig, changes);
  window.localStorage[CONFIG_KEY] = JSON.stringify(localConfig);
  for (const [key, value] of Object.entries(changes)) {
    configChangeEmitter.dispatchEvent(new CustomEvent('configChange', { detail: { key, value } }));
  }
}

export const configChangeEmitter = {
  listeners: {},
  addEventListener(type, callback) {
    if (!this.listeners[type]) this.listeners[type] = [];
    this.listeners[type].push(callback);
  },
  dispatchEvent(event) {
    const type = event.type;
    if (!this.listeners[type]) return;
    this.listeners[type].forEach(cb => {
      try {
        cb.call(this, event)
      } catch (_) {};
    });
  }
};
