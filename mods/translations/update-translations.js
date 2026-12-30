// Legacy upstream tool. TCE uses Crowdin and English fallback.
// Running this from mods/ fills missing translations with English and deletes unknown keys.

import { readFileSync, readdirSync, writeFileSync } from 'node:fs';

if (process.argv[2] !== '--legacy-upstream') {
    console.error('TizenTube Cobalt Enhanced uses Crowdin. No translation files were changed.');
    process.exit(1);
}

const files = readdirSync('translations/resources');

const enFile = readFileSync('translations/resources/en.json', 'utf-8');
const enData = JSON.parse(enFile);


function addMissingKeys(enObj, translationObj) {
    for (const key in enObj) {
        if (typeof enObj[key] === 'object' && !Array.isArray(enObj[key])) {
            if (!translationObj[key]) {
                translationObj[key] = enObj[key];
            }

            addMissingKeys(enObj[key], translationObj[key]);
        }
        else if (!translationObj[key]) {
            translationObj[key] = enObj[key];
        }
    }
}

function removeUnknownKeys(enObj, translationObj) {
    for (const key in translationObj) {
        if (!(key in enObj)) {
            delete translationObj[key];
        }
        else if (typeof enObj[key] === 'object' && !Array.isArray(enObj[key])
            && typeof translationObj[key] === 'object' && !Array.isArray(translationObj[key])) {
            removeUnknownKeys(enObj[key], translationObj[key]);
        }
    }
}

files.forEach(file => {
    if (file === 'en.json') return;

    const translationFile = readFileSync(`translations/resources/${file}`, 'utf-8');
    const translationData = JSON.parse(translationFile);

    removeUnknownKeys(enData, translationData);
    addMissingKeys(enData, translationData);

    const updatedTranslationFile = JSON.stringify(translationData, null, 4);
    writeFileSync(`translations/resources/${file}`, updatedTranslationFile);
    console.log(`Updated ${file} with missing keys.`);
});
