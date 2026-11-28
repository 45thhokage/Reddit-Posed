'use strict';
// Bits the popup and the settings page share.

const CLOUD_URL = 'https://reddit-posed-cache.reddit-posed-cache.workers.dev';
const DEFAULTS = globalThis.RP_DEFAULTS.SETTINGS; // shared/defaults.js loads first
const $ = (id) => document.getElementById(id);

const send = (msg) =>
    new Promise((resolve) =>
        chrome.runtime.sendMessage(msg, (res) => {
            // No answer: usually this page was opened before the extension was
            // reloaded or updated, so it's talking to a background that's gone.
            if (chrome.runtime.lastError || !res) {
                resolve({ ok: false, error: 'Reddit-Posed’s background didn’t answer. Reload this page and try again. If it keeps happening, reload the extension.' });
                return;
            }
            resolve(res);
        })
    );

async function getSettings() {
    const { rpSettings } = await chrome.storage.local.get('rpSettings');
    return { ...DEFAULTS, ...(rpSettings || {}) };
}

// "1.10.0" > "1.9.2"
function newer(a, b) {
    const pa = String(a).split('.').map(Number);
    const pb = String(b).split('.').map(Number);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
        if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
    }
    return false;
}

/** Shows the "new version" link in `el` when the Worker reports a newer one. */
function renderUpdate(el, rpCloud) {
    const current = chrome.runtime.getManifest().version;
    if (rpCloud?.latestVersion && newer(rpCloud.latestVersion, current)) {
        el.textContent = `Version ${rpCloud.latestVersion} is available (you have ${current}). Download →`;
        el.href = `${CLOUD_URL}/download`;
        el.hidden = false;
    } else el.hidden = true;
}

// Settings page and popup: dark unless you pick otherwise. 'system' follows Windows.
const UI_THEME_KEY = 'rpUiTheme';
let uiAccent = 'teal';
function applyTheme(choice) {
    const light = choice === 'light' || (choice === 'system' && matchMedia('(prefers-color-scheme: light)').matches);
    document.documentElement.dataset.theme = light ? 'light' : 'dark';
    applyAccent(uiAccent);
}
// Accent colour (Settings → Display), in the shade that suits the theme.
function applyAccent(name) {
    uiAccent = name || 'teal';
    const a = globalThis.RP_DEFAULTS.ACCENTS[uiAccent] || globalThis.RP_DEFAULTS.ACCENTS.teal;
    const light = document.documentElement.dataset.theme === 'light';
    const c = light ? a.light : a.dark;
    const st = document.documentElement.style;
    st.setProperty('--accent', c);
    st.setProperty('--accent-soft', `color-mix(in srgb, ${c} ${light ? 7 : 9}%, transparent)`);
    st.setProperty('--accent-line', `color-mix(in srgb, ${c} 40%, transparent)`);
    st.setProperty('--on-accent', light ? '#ffffff' : a.inkDark);
}
chrome.storage.local.get([UI_THEME_KEY, 'rpSettings']).then((r) => {
    uiAccent = r.rpSettings?.accent || 'teal';
    applyTheme(r[UI_THEME_KEY] || 'dark');
});
chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes[UI_THEME_KEY]) applyTheme(changes[UI_THEME_KEY].newValue || 'dark');
    if (changes.rpSettings && changes.rpSettings.newValue?.accent !== uiAccent) applyAccent(changes.rpSettings.newValue?.accent);
});
matchMedia('(prefers-color-scheme: light)').addEventListener('change', () =>
    chrome.storage.local.get(UI_THEME_KEY).then((r) => applyTheme(r[UI_THEME_KEY] || 'dark'))
);

const plural = (n, word) => `${n.toLocaleString()} ${word}${n === 1 ? '' : 's'}`;
