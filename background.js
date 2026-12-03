// Service worker: fetches avatars for the card image export (the page can't
// draw cross-origin images onto a canvas it then reads) and prunes the cache.
'use strict';

importScripts('shared/flags.js', 'shared/tags.js'); // RP_FLAGS, RP_TAGS: every change to flags and tags

// Flagged communities: Reddit tabs and the settings page send every change
// here, and they run one at a time, so no edit overwrites another.
let flagChain = Promise.resolve();
function editFlags(op) {
    const run = flagChain.then(async () => {
        const { rpFlags = {} } = await chrome.storage.local.get('rpFlags');
        const r = globalThis.RP_FLAGS.apply(rpFlags, op);
        if (r.changed) await chrome.storage.local.set({ rpFlags });
        return { ok: true, ...r };
    });
    flagChain = run.catch(() => {});
    return run;
}

// Your tags: the same, one change at a time.
let tagChain = Promise.resolve();
function editTags(op) {
    const run = tagChain.then(async () => {
        const { rpTags = {} } = await chrome.storage.local.get('rpTags');
        const r = globalThis.RP_TAGS.apply(rpTags, op);
        if (r.changed) await chrome.storage.local.set({ rpTags });
        return { ok: true, ...r };
    });
    tagChain = run.catch(() => {});
    return run;
}

const IMAGE_HOSTS = ['redditmedia.com', 'redditstatic.com', 'redd.it', 'reddit.com'];
// Local caches: account summaries (c:), recent activity (a:), moderated lists (m:)
// last Settings → Data & Cache → "Keep account details" (30 days by default).
// Where you've seen accounts (s:) and suspension histories (h:) are kept
// longer on purpose. On top of the ages, the whole cache stays under
// "Storage limit" (50 MB by default): the oldest entries go first.
const DAY_MS = 86400 * 1000;
async function cacheRules() {
    const { rpSettings } = await chrome.storage.local.get('rpSettings');
    const keep = (Number(rpSettings?.cacheDays) || 30) * DAY_MS;
    return {
        limitBytes: (Number(rpSettings?.storageMb) || 50) * 1024 * 1024,
        rules: [
            { prefix: 'c:', maxAge: keep, trim: true },
            { prefix: 'a:', maxAge: keep, trim: true },
            { prefix: 'm:', maxAge: keep, trim: true },
            { prefix: 's:', maxAge: 180 * DAY_MS, trim: true },
            { prefix: 'h:', maxAge: 180 * DAY_MS, max: 2000 }
        ]
    };
}

// Roughly what chrome.storage counts for an entry: key plus JSON value.
const utf8 = new TextEncoder();
const entryBytes = (k, v) => utf8.encode(k).length + utf8.encode(JSON.stringify(v ?? null)).length;

function allowedImage(url) {
    try {
        const u = new URL(url);
        return u.protocol === 'https:' && IMAGE_HOSTS.some((h) => u.hostname === h || u.hostname.endsWith(`.${h}`));
    } catch {
        return false;
    }
}

async function fetchAsDataUrl(url) {
    if (!allowedImage(url)) throw new Error('Image host not allowed');
    const res = await fetch(url, { credentials: 'omit' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const blob = await res.blob();
    if (!blob.type.startsWith('image/') || blob.size > 5 * 1024 * 1024) throw new Error('Not a usable image');
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return `data:${blob.type};base64,${btoa(binary)}`;
}

// ---------- shared cache (Cloudflare Worker + D1) ----------
//
// rpCloud in storage: { code, label, ok, error, latestVersion, checkedAt }.
// Only this service worker sees the invite code; content scripts just ask it
// to look names up or share results.

const CLOUD_URL = 'https://reddit-posed-cache.reddit-posed-cache.workers.dev';
const CLOUD_PAUSE_MS = 10 * 60 * 1000; // after rate limits or server errors
const CONTRIBUTE_DELAY_MS = 4000;
const MAX_BATCH = 100;

let cloudPausedUntil = 0;
const contributeQueue = new Map(); // key -> summary
let contributeTimer = 0;

async function getCloud() {
    const { rpCloud } = await chrome.storage.local.get('rpCloud');
    return rpCloud || {};
}

async function patchCloud(patch) {
    const cur = await getCloud();
    await chrome.storage.local.set({ rpCloud: { ...cur, ...patch } });
}

// Read-modify-write, so updates are chained: two lookups finishing together
// would otherwise both read the old total and one count would be lost.
let statChain = Promise.resolve();
function bumpStat(field, n) {
    if (!n) return statChain;
    statChain = statChain
        .then(async () => {
            const { rpCloudStats = {} } = await chrome.storage.local.get('rpCloudStats');
            rpCloudStats[field] = (rpCloudStats[field] || 0) + n;
            await chrome.storage.local.set({ rpCloudStats });
        })
        .catch(() => {});
    return statChain;
}

async function cloudFetch(path, code, init = {}) {
    const res = await fetch(CLOUD_URL + path, {
        ...init,
        headers: { ...(init.headers || {}), authorization: `Bearer ${code}`, accept: 'application/json' }
    });
    if (res.status === 401) {
        await patchCloud({ ok: false, error: 'This invite code no longer works. Ask for a new one.' });
        throw new Error('unauthorized');
    }
    if (res.status === 429 || res.status >= 500) {
        cloudPausedUntil = Date.now() + CLOUD_PAUSE_MS;
        throw new Error(`HTTP ${res.status}`);
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
}

async function cloudReady() {
    if (Date.now() < cloudPausedUntil) return null;
    const cloud = await getCloud();
    return cloud.code && cloud.ok && cloud.enabled !== false ? cloud : null;
}

async function cloudConnect(code) {
    code = String(code || '').trim().toLowerCase();
    if (!/^[a-z0-9-]{8,64}$/.test(code)) return { ok: false, error: 'That does not look like an invite code.' };
    try {
        const res = await fetch(`${CLOUD_URL}/check`, { headers: { authorization: `Bearer ${code}` } });
        if (res.status === 401) return { ok: false, error: 'That code is not valid. Check it, or ask for a new one.' };
        if (res.status === 429) return { ok: false, error: 'Too many wrong codes have been tried from your network. Wait an hour, then try again.' };
        if (!res.ok) return { ok: false, error: `The shared cache is unavailable (HTTP ${res.status}). Try again later.` };
        const data = await res.json();
        const rpCloud = {
            code,
            label: data.label,
            ok: true,
            enabled: true,
            error: null,
            latestVersion: data.latestVersion || null,
            total: Number.isFinite(data.total) ? data.total : null,
            checkedAt: Date.now()
        };
        await chrome.storage.local.set({ rpCloud });
        cloudPausedUntil = 0;
        return { ok: true, label: data.label };
    } catch {
        return { ok: false, error: 'Could not reach the shared cache. Check your connection.' };
    }
}

// Re-checks the code (and picks up the latest version number) at most every 6 hours.
async function cloudRefresh(force = false) {
    const cloud = await getCloud();
    if (!cloud.code) return;
    if (!force && cloud.checkedAt && Date.now() - cloud.checkedAt < 6 * 3600 * 1000) return;
    try {
        const data = await cloudFetch('/check', cloud.code);
        await patchCloud({
            ok: true,
            error: null,
            label: data.label,
            latestVersion: data.latestVersion || null,
            total: Number.isFinite(data.total) ? data.total : null,
            checkedAt: Date.now()
        });
    } catch {
        /* status already recorded */
    }
}

async function cloudLookup(keys) {
    const cloud = await cloudReady();
    if (!cloud) return { disabled: true };
    const clean = [...new Set(keys)].filter((k) => /^[a-z0-9_-]{1,32}$/.test(k)).slice(0, MAX_BATCH);
    if (!clean.length) return { results: {} };
    try {
        const data = await cloudFetch(`/lookup?users=${clean.join(',')}`, cloud.code);
        const results = data.results || {};
        bumpStat('hits', Object.keys(results).length);
        return { results };
    } catch {
        return { disabled: true };
    }
}

async function flushContributions() {
    contributeTimer = 0;
    const cloud = await cloudReady();
    if (!cloud) {
        contributeQueue.clear();
        return;
    }
    while (contributeQueue.size) {
        const batch = Object.fromEntries([...contributeQueue.entries()].slice(0, MAX_BATCH));
        for (const k of Object.keys(batch)) contributeQueue.delete(k);
        try {
            const data = await cloudFetch('/contribute', cloud.code, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ entries: batch })
            });
            bumpStat('shared', data.accepted || 0);
        } catch {
            contributeQueue.clear();
            return;
        }
    }
}

function queueContributions(entries) {
    for (const [key, summary] of Object.entries(entries || {})) {
        if (!summary || typeof summary !== 'object') continue;
        const { blocked, fromCloud, ...rest } = summary; // "blocked" is per-viewer, never shared
        void blocked;
        if (fromCloud) continue;
        contributeQueue.set(key, rest);
    }
    if (contributeQueue.size >= MAX_BATCH) flushContributions();
    else if (!contributeTimer) contributeTimer = setTimeout(flushContributions, CONTRIBUTE_DELAY_MS);
}

// Settings → Cloud Cache → "Sync local cache to cloud": shares account
// summaries you fetched yourself in the last 30 days (the Worker refuses
// older ones), newest first, capped well under the Worker's daily write limit.
const SYNC_MAX_AGE_MS = 30 * 86400 * 1000 - 3600 * 1000;
const SYNC_MAX = 3000;
// Turns cloudFetch's errors into something a person can act on.
function syncReason(err) {
    const m = String(err?.message || '');
    if (m === 'unauthorized') return 'your invite code no longer works. Ask for a new one.';
    if (m === 'HTTP 429') return 'the shared cache’s daily limit for your code was reached. Try again tomorrow.';
    if (/^HTTP 5\d\d$/.test(m)) return 'the shared cache is having trouble. Try again in a few minutes.';
    if (/^HTTP \d+$/.test(m)) return `the shared cache refused it (${m}). Try again later.`;
    return 'couldn’t reach the shared cache. Check your connection and try again.';
}
async function cloudSync() {
    const cloud = await cloudReady();
    if (!cloud) return { ok: false, error: 'The shared cache is off or not connected.' };
    const all = await chrome.storage.local.get(null);
    const cutoff = Date.now() - SYNC_MAX_AGE_MS;
    const picked = Object.entries(all)
        .filter(([k, v]) => k.startsWith('c:') && v && !v.fromCloud && v.fetchedAt > cutoff)
        .sort((a, b) => b[1].fetchedAt - a[1].fetchedAt)
        .slice(0, SYNC_MAX);
    const entries = {};
    for (const [k, v] of picked) {
        const { blocked, fromCloud, ...rest } = v;
        void blocked;
        void fromCloud;
        entries[k.slice(2)] = rest;
    }
    const keys = Object.keys(entries);
    let accepted = 0;
    for (let i = 0; i < keys.length; i += MAX_BATCH) {
        const batch = Object.fromEntries(keys.slice(i, i + MAX_BATCH).map((k) => [k, entries[k]]));
        try {
            const data = await cloudFetch('/contribute', cloud.code, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ entries: batch })
            });
            accepted += data.accepted || 0;
        } catch (err) {
            await bumpStat('shared', accepted);
            return { ok: false, sent: keys.length, accepted, error: `Shared ${accepted} of ${keys.length} accounts, then stopped: ${syncReason(err)}` };
        }
    }
    await bumpStat('shared', accepted);
    return { ok: true, sent: keys.length, accepted };
}

// Usage counters from content scripts (RP.stat), merged one batch at a time.
let usageChain = Promise.resolve();
function mergeStats(deltas) {
    usageChain = usageChain
        .then(async () => {
            const { rpStats = {} } = await chrome.storage.local.get('rpStats');
            if (!rpStats.since) rpStats.since = Date.now();
            for (const [k, n] of Object.entries(deltas || {})) {
                if (!/^[\w:]{1,40}$/.test(k) || !Number.isFinite(n)) continue;
                rpStats[k] = (rpStats[k] || 0) + n;
            }
            await chrome.storage.local.set({ rpStats });
        })
        .catch(() => {});
    return usageChain;
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    const reply = (p) => {
        p.then(sendResponse, (err) => sendResponse({ ok: false, error: String(err?.message || err) }));
        return true;
    };
    switch (msg?.type) {
        case 'rp:image':
            return reply(fetchAsDataUrl(msg.url).then((dataUrl) => ({ ok: true, dataUrl })));
        case 'rp:flags':
            return reply(editFlags(msg.op));
        case 'rp:tags':
            return reply(editTags(msg.op));
        case 'rp:cloudLookup':
            return reply(cloudLookup(msg.keys || []));
        case 'rp:cloudContribute':
            queueContributions(msg.entries);
            sendResponse({ ok: true });
            return false;
        case 'rp:cloudConnect':
            return reply(cloudConnect(msg.code));
        case 'rp:cloudDisconnect':
            return reply(chrome.storage.local.remove(['rpCloud', 'rpCloudStats']).then(() => ({ ok: true })));
        case 'rp:cloudRefresh':
            return reply(cloudRefresh(true).then(() => ({ ok: true })));
        case 'rp:cloudToggle':
            return reply(patchCloud({ enabled: !!msg.enabled }).then(() => ({ ok: true })));
        case 'rp:cloudSync':
            return reply(cloudSync());
        case 'rp:openOptions': // from the on-page dock
            chrome.tabs.create({ url: chrome.runtime.getURL(`options/options.html${/^#[a-z-]+$/.test(msg.hash || '') ? msg.hash : ''}`) });
            sendResponse({ ok: true });
            return false;
        case 'rp:prune':
            return reply(pruneCache().then(() => ({ ok: true })));
        case 'rp:stats':
            mergeStats(msg.deltas);
            sendResponse({ ok: true });
            return false;
        default:
            return false;
    }
});

let pruning = null;
let pruneAgain = false;
function pruneCache() {
    // One at a time: alarms, startup and setting changes can overlap. A request
    // that arrives mid-run (say a smaller limit picked just now) gets its own
    // pass afterwards, since the running one may have read the old rules.
    if (pruning) {
        pruneAgain = true;
        return pruning;
    }
    pruning = (async () => {
        do {
            pruneAgain = false;
            await doPrune();
        } while (pruneAgain);
    })().finally(() => (pruning = null));
    return pruning;
}

async function doPrune() {
    const all = await chrome.storage.local.get(null);
    const { limitBytes, rules } = await cacheRules();
    const now = Date.now();
    const remove = new Set();
    const trimmable = []; // [key, fetchedAt, bytes] still alive
    // Only the cache counts against the limit; settings, filters and tags never do.
    const cachePrefixes = rules.map((r) => r.prefix);
    let total = 0;
    for (const [k, v] of Object.entries(all)) if (cachePrefixes.some((p) => k.startsWith(p))) total += entryBytes(k, v);
    for (const { prefix, maxAge, max, trim } of rules) {
        const entries = Object.entries(all).filter(([k]) => k.startsWith(prefix));
        const old = (v) => !Number.isFinite(v?.fetchedAt) || now - v.fetchedAt > maxAge;
        const live = entries.filter(([, v]) => !old(v)).sort((a, b) => b[1].fetchedAt - a[1].fetchedAt);
        for (const [k] of entries.filter(([, v]) => old(v))) remove.add(k);
        if (max) for (const [k] of live.slice(max)) remove.add(k);
        if (trim) for (const [k, v] of live) trimmable.push([k, v.fetchedAt, entryBytes(k, v)]);
    }
    for (const k of remove) total -= entryBytes(k, all[k]);
    // Over the limit: drop the oldest cache entries until 10% under it, so
    // this doesn't run again after every few lookups.
    if (total > limitBytes) {
        trimmable.sort((a, b) => a[1] - b[1]);
        for (const [k, , bytes] of trimmable) {
            if (total <= limitBytes * 0.9) break;
            if (remove.has(k)) continue;
            remove.add(k);
            total -= bytes;
        }
    }
    if (remove.size) await chrome.storage.local.remove([...remove]);
    await chrome.storage.local.set({ rpPrunedAt: { at: now, removed: remove.size } });
}

chrome.runtime.onInstalled.addListener(async ({ reason, previousVersion }) => {
    pruneCache();
    chrome.alarms.create('rp-prune', { periodInMinutes: 360 });
    // Settings → General → "Open What's New on update".
    const version = chrome.runtime.getManifest().version;
    if (reason === 'update' && previousVersion && previousVersion !== version) {
        const { rpSettings } = await chrome.storage.local.get('rpSettings');
        if (rpSettings?.whatsNew !== false) chrome.tabs.create({ url: chrome.runtime.getURL('options/options.html#whats-new') });
    }
});
chrome.runtime.onStartup.addListener(() => {
    pruneCache();
    cloudRefresh();
});
chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === 'rp-prune') {
        pruneCache();
        cloudRefresh();
    }
});
// A shorter cache duration or a smaller limit takes effect right away.
chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes.rpSettings) return;
    const o = changes.rpSettings.oldValue || {};
    const n = changes.rpSettings.newValue || {};
    if ((Number(n.cacheDays) || 30) < (Number(o.cacheDays) || 30) || (Number(n.storageMb) || 50) < (Number(o.storageMb) || 50)) pruneCache();
});

// ---------- right-click a username: "Open Reddit-Posed card" ----------
// Works on any u/ link on Reddit, including ones without a badge (mentions,
// sidebars, mod lists, notifications).
const USER_LINKS = ['https://*.reddit.com/user/*', 'https://*.reddit.com/u/*'];
function setupMenus() {
    chrome.contextMenus.removeAll(() => {
        chrome.contextMenus.create({
            id: 'rp-card',
            title: 'Open Reddit-Posed card',
            contexts: ['link'],
            documentUrlPatterns: ['https://*.reddit.com/*'],
            targetUrlPatterns: USER_LINKS
        });
    });
}
chrome.runtime.onInstalled.addListener(setupMenus);
chrome.runtime.onStartup.addListener(setupMenus);
chrome.contextMenus.onClicked.addListener((info, tab) => {
    if (info.menuItemId !== 'rp-card' || !tab?.id) return;
    const m = String(info.linkUrl || '').match(/\/(?:u|user)\/([\w-]{1,32})(?:[/?#]|$)/i);
    if (!m) return;
    chrome.tabs.sendMessage(tab.id, { type: 'rp:openCard', name: m[1], at: 'context' }, { frameId: info.frameId ?? 0 }).catch(() => {});
});
