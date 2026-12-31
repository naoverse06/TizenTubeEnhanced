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
const activeProfileKey = 'tce-active-user-agent';

function retryWithTvProfile() {
    const app = window.h5vcc?.tizentube;
    if (!app?.SetUserAgent) return;
    const attempts = JSON.parse(sessionStorage.getItem(attemptsKey) || '[]');
    const profiles = deviceProfiles.map(generateUserAgent);
    if (!document.querySelector('.content-container')) {
        sessionStorage.removeItem(attemptsKey);
        const current = attempts.at(-1);
        if (window.tectonicConfig && profiles.includes(current)) {
            if (app.SetUserAgent(current, true) === false) return;
            localStorage.setItem('userAgent', current);
        }
        return;
    }

    if (!attempts.length) {
        // Cobalt can keep reporting the startup value even after a successful switch.
        // An empty string is an explicit return to the device default.
        const active = sessionStorage.getItem(activeProfileKey) ?? navigator.userAgent;
        attempts.push(profiles.includes(active) ? active : '');
    }
    const candidates = profiles.filter(ua => !attempts.includes(ua));
    const saved = localStorage.getItem('userAgent');
    if (saved) localStorage.removeItem('userAgent');

    let userAgent = '';
    if (candidates.length) {
        userAgent = candidates.includes(saved) ? saved : candidates[Math.floor(Math.random() * candidates.length)];
    } else if (attempts.at(-1) === '') {
        return;
    }

    if (app.SetUserAgent(userAgent) === false) return;
    sessionStorage.setItem(activeProfileKey, userAgent);
    sessionStorage.setItem(attemptsKey, JSON.stringify([...attempts, userAgent]));
    if (!attempts.includes(userAgent)) location.reload();
}

try {
    retryWithTvProfile();
} catch {
    // Storage or bridge failures must not trigger a reload through the startup guard.
}
