// Settings, the locally hidden-accounts list and personal tags, mirrored from chrome.storage.
(() => {
    'use strict';
    const RP = globalThis.RP;

    const DEFAULTS = globalThis.RP_DEFAULTS.SETTINGS;
    const MAX_TAGS = 12;

    const listeners = new Set();
    const store = {
        settings: { ...DEFAULTS },
        hidden: new Set(), // lowercase usernames
        hiddenNames: {}, // lowercase -> display casing
        tags: new Map(), // lowercase username -> [tag, ...] (personal, this browser only)
        flags: new Map(), // lowercase username -> { subs: {sub: {name, n, src, at}}, dismissed: [sub] }
        cloud: false, // shared cache connected (the code itself stays in the service worker's hands)
        blocking: globalThis.RP_DEFAULTS.defaultBlocking(), // filter profiles, Always Show, behavior
        ready: null,
        get on() {
            return store.settings.enabled !== false;
        },
        onChange(fn) {
            listeners.add(fn);
        },
        isHidden(name) {
            return store.on && store.settings.hideEnabled && store.hidden.has(RP.key(name));
        },
        async setHidden(name, hide) {
            const { rpHidden = {} } = await chrome.storage.local.get('rpHidden');
            const k = RP.key(name);
            if (hide) rpHidden[k] = { name: RP.cleanName(name), at: Date.now() };
            else delete rpHidden[k];
            await chrome.storage.local.set({ rpHidden });
        },
        tagsOf(name) {
            return store.tags.get(RP.key(name)) || [];
        },
        // `list` may be a function of the current tags. Writes run one at a time
        // so quick edits (comma, then Enter) can't overwrite each other.
        setTags(name, list) {
            tagChain = tagChain.then(() => writeTags(name, list)).catch((err) => console.error('[Reddit-Posed] tags', err));
            return tagChain;
        },
        // Every tag in use, most used first, for suggestions.
        allTags() {
            const count = new Map();
            for (const list of store.tags.values()) {
                for (const t of list) {
                    const k = t.toLowerCase();
                    const cur = count.get(k);
                    count.set(k, { tag: cur?.tag || t, n: (cur?.n || 0) + 1 });
                }
            }
            return [...count.values()].sort((a, b) => b.n - a.n).map((x) => x.tag);
        },
        MAX_TAGS,

        // ---------- flagged communities (card → Top communities) ----------
        // Yours, or found by the SnarkScan userscript (snark.js). Kept even when
        // the profile hides its activity. Removing one found by SnarkScan
        // remembers that, so the next scan doesn't bring it back.
        flagsOf(name) {
            const e = store.flags.get(RP.key(name));
            if (!e) return [];
            return Object.entries(e.subs)
                .map(([sub, v]) => ({ sub, name: v.name || sub, n: Number.isFinite(v.n) ? v.n : null, src: v.src === 'snark' ? 'snark' : 'you', at: v.at || 0 }))
                .sort((a, b) => (b.n ?? -1) - (a.n ?? -1) || a.sub.localeCompare(b.sub));
        },
        isFlagged(name, sub) {
            return !!store.flags.get(RP.key(name))?.subs[cleanSub(sub).toLowerCase()];
        },
        flagSub(name, sub) {
            const n = cleanSub(sub);
            if (!n) return Promise.resolve();
            return editFlags(name, (e) => {
                const k = n.toLowerCase();
                e.dismissed = e.dismissed.filter((d) => d !== k);
                if (!e.subs[k]) e.subs[k] = { name: n, n: null, src: 'you', at: Date.now() };
                else e.subs[k].src = 'you'; // yours now: keeps its count, survives without SnarkScan
                return true;
            });
        },
        unflagSub(name, sub) {
            const k = cleanSub(sub).toLowerCase();
            return editFlags(name, (e) => {
                if (!e.subs[k]) return false;
                if (e.subs[k].src === 'snark' && !e.dismissed.includes(k)) e.dismissed.push(k);
                delete e.subs[k];
                return true;
            });
        },
        /** Counts SnarkScan shows for an account: [[sub, n], ...]. Writes only when something changed. */
        importSnark(name, pairs) {
            const cur = store.flags.get(RP.key(name));
            const changed = pairs.some(([sub, n]) => {
                const k = sub.toLowerCase();
                if (cur?.dismissed.includes(k)) return false;
                const have = cur?.subs[k];
                return !have || (Number.isFinite(n) && n > (have.n ?? -1));
            });
            if (!changed) return Promise.resolve();
            return editFlags(name, (e) => {
                let any = false;
                for (const [sub, n] of pairs) {
                    const k = sub.toLowerCase();
                    if (e.dismissed.includes(k)) continue;
                    const have = e.subs[k];
                    if (!have) e.subs[k] = { name: sub, n, src: 'snark', at: Date.now() };
                    else if (Number.isFinite(n) && n > (have.n ?? -1)) Object.assign(have, { n, at: Date.now() });
                    else continue;
                    any = true;
                }
                return any;
            });
        }
    };

    // "r/Foo", "/r/Foo/", "Foo" -> "Foo"; '' if it can't be a community name.
    function cleanSub(raw) {
        const n = String(raw || '').trim().replace(/^\/?r\//i, '').replace(/\/.*$/, '');
        return /^[A-Za-z0-9_]{2,21}$/.test(n) ? n : '';
    }
    RP.cleanSub = cleanSub;

    // Same one-at-a-time chain as tags. `fn(entry)` edits the entry and says whether it changed.
    let flagChain = Promise.resolve();
    function editFlags(name, fn) {
        flagChain = flagChain
            .then(async () => {
                const { rpFlags = {} } = await chrome.storage.local.get('rpFlags');
                const k = RP.key(name);
                const e = normFlag(rpFlags[k]) || { subs: {}, dismissed: [] };
                if (!fn(e)) return;
                // SnarkScan only knows lowercase names: keep a properly cased one.
                const shown = RP.cleanName(name);
                const display = shown === k && rpFlags[k]?.name ? rpFlags[k].name : shown;
                if (Object.keys(e.subs).length || e.dismissed.length) rpFlags[k] = { name: display, subs: e.subs, dismissed: e.dismissed.slice(-200), at: Date.now() };
                else delete rpFlags[k];
                applyFlags(rpFlags);
                emit('flags');
                await chrome.storage.local.set({ rpFlags });
            })
            .catch((err) => console.error('[Reddit-Posed] flags', err));
        return flagChain;
    }

    function normFlag(v) {
        if (!v || typeof v !== 'object') return null;
        const subs = {};
        for (const [k, x] of Object.entries(v.subs || {})) {
            if (x && typeof x === 'object' && cleanSub(k)) subs[k.toLowerCase()] = { name: cleanSub(x.name) || k, n: Number.isFinite(x.n) ? x.n : null, src: x.src === 'snark' ? 'snark' : 'you', at: Number(x.at) || 0 };
        }
        return { subs, dismissed: Array.isArray(v.dismissed) ? v.dismissed.map(String) : [] };
    }

    function applyFlags(rpFlags) {
        store.flags = new Map(
            Object.entries(rpFlags || {})
                .map(([k, v]) => [k, normFlag(v)])
                .filter(([, v]) => v)
        );
    }

    let tagChain = Promise.resolve();
    async function writeTags(name, list) {
        const { rpTags = {} } = await chrome.storage.local.get('rpTags');
        const k = RP.key(name);
        if (typeof list === 'function') list = list(rpTags[k]?.tags || []);
        const seen = new Set();
        const clean = [];
        for (const raw of list) {
            const t = RP.cleanTag(raw);
            if (!t || seen.has(t.toLowerCase())) continue;
            seen.add(t.toLowerCase());
            clean.push(t);
        }
        if (clean.length) rpTags[k] = { name: RP.cleanName(name), tags: clean.slice(0, MAX_TAGS), at: Date.now() };
        else delete rpTags[k];
        applyTags(rpTags); // so the card redraws with it right away
        await chrome.storage.local.set({ rpTags });
    }

    function applyTags(rpTags) {
        store.tags = new Map(
            Object.entries(rpTags || {})
                .filter(([, v]) => Array.isArray(v?.tags) && v.tags.length)
                .map(([k, v]) => [k, v.tags.map(String)])
        );
    }

    function applyHidden(rpHidden) {
        store.hidden = new Set(Object.keys(rpHidden || {}));
        store.hiddenNames = Object.fromEntries(Object.entries(rpHidden || {}).map(([k, v]) => [k, v?.name || k]));
    }

    function emit(what) {
        for (const fn of listeners) {
            try {
                fn(what);
            } catch (err) {
                console.error('[Reddit-Posed]', err);
            }
        }
    }

    const cloudOn = (c) => !!(c && c.code && c.ok && c.enabled !== false);

    store.ready = chrome.storage.local.get(['rpSettings', 'rpHidden', 'rpCloud', 'rpTags', 'rpFlags', 'rpBlocking']).then(({ rpSettings, rpHidden, rpCloud, rpTags, rpFlags, rpBlocking }) => {
        applyTags(rpTags);
        applyFlags(rpFlags);
        store.blocking = globalThis.RP_DEFAULTS.normalizeBlocking(rpBlocking);
        store.settings = { ...DEFAULTS, ...(rpSettings || {}) };
        applyHidden(rpHidden);
        store.cloud = cloudOn(rpCloud);
    });

    chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== 'local') return;
        if (changes.rpSettings) {
            store.settings = { ...DEFAULTS, ...(changes.rpSettings.newValue || {}) };
            emit('settings');
        }
        if (changes.rpHidden) {
            applyHidden(changes.rpHidden.newValue);
            emit('hidden');
        }
        if (changes.rpTags) {
            applyTags(changes.rpTags.newValue);
            emit('tags');
        }
        if (changes.rpFlags) {
            applyFlags(changes.rpFlags.newValue);
            emit('flags');
        }
        if (changes.rpBlocking) {
            store.blocking = globalThis.RP_DEFAULTS.normalizeBlocking(changes.rpBlocking.newValue);
            emit('blocking');
        }
        if (changes.rpCloud) store.cloud = cloudOn(changes.rpCloud.newValue);
    });

    RP.store = store;
})();
