import i18n from 'i18next';
import resources from './i18nResources.js';

InitI18next(window?.yt?.config_?.HL || navigator.language);

function InitI18next(lng) {
  i18n
    .init({
      // YouTube can report Norwegian as "no" while Android uses "nb" for Bokmål.
      lng: /^no(?:-|$)/i.test(lng) ? 'nb' : lng,
      fallbackLng: 'en',
      resources,
      debug: false,
      interpolation: {
        escapeValue: false,
      }
    });
}
