const deviceProfiles = [
    {
        architecture: 'Linux armeabi-v7a',
        os: 'Android 14',
        rasterizer: 'gles',
        manufacturer: 'Google',
        deviceType: 'ATV',
        chipsetModel: 'sabrina',
        modelYear: 2020,
        firmwareVersion: 'UTTC.250917.004',
        brand: 'google',
        model: 'Chromecast'
    },
    {
        architecture: 'Linux armeabi-v7a',
        os: 'Android 12',
        rasterizer: 'gles',
        manufacturer: 'TCL',
        deviceType: 'ATV',
        chipsetModel: 'merak',
        modelYear: 2023,
        firmwareVersion: 'STT2.221228.001',
        brand: 'TCL',
        model: 'Smart TV Pro'
    }
];

const cobaltVersion = '25.lts.30.1034958-gold';
const v8Version = 'v8/8.8.278.17-jit';
const starboardVersion = '15';
const auxField = 'com.google.android.youtube.tv/5.30.301';

function generateUserAgent(profile) {
    return `Mozilla/5.0 (${profile.architecture}; ${profile.os}) Cobalt/${cobaltVersion} (unlike Gecko) ${v8Version} ${profile.rasterizer} Starboard/${starboardVersion}, ${profile.manufacturer}_${profile.deviceType}_${profile.chipsetModel}_${profile.modelYear}/${profile.firmwareVersion} (${profile.brand}, ${profile.model}) ${auxField}`;
}

const attemptsKey = 'tce-user-agent-attempts';

function retryWithTvProfile() {
    const app = window.h5vcc?.tizentube;
    if (!app?.SetUserAgent) return;
    if (!document.querySelector('.content-container')) {
        sessionStorage.removeItem(attemptsKey);
        return;
    }

    // Cobalt can change the request header while navigator.userAgent keeps its startup value.
    const profiles = deviceProfiles.map(generateUserAgent);
    const tried = new Set(JSON.parse(sessionStorage.getItem(attemptsKey) || '[]'));
    if (profiles.includes(navigator.userAgent)) tried.add(navigator.userAgent);
    const candidates = profiles.filter(ua => !tried.has(ua));
    if (!candidates.length) return;

    const saved = localStorage.getItem('userAgent');
    const userAgent = candidates.includes(saved) ? saved : candidates[Math.floor(Math.random() * candidates.length)];
    sessionStorage.setItem(attemptsKey, JSON.stringify([...tried, userAgent]));
    if (app.SetUserAgent(userAgent) === false) return;
    localStorage.setItem('userAgent', userAgent);
    location.reload();
}

try {
    retryWithTvProfile();
} catch {
    // Storage or bridge failures must not trigger a reload through the startup guard.
}
