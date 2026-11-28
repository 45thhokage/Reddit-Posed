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
        MAX_TAGS
    };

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

    store.ready = chrome.storage.local.get(['rpSettings', 'rpHidden', 'rpCloud', 'rpTags', 'rpBlocking']).then(({ rpSettings, rpHidden, rpCloud, rpTags, rpBlocking }) => {
        applyTags(rpTags);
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
        if (changes.rpBlocking) {
            store.blocking = globalThis.RP_DEFAULTS.normalizeBlocking(changes.rpBlocking.newValue);
            emit('blocking');
        }
        if (changes.rpCloud) store.cloud = cloudOn(changes.rpCloud.newValue);
    });

    RP.store = store;
})();
