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
        // Changes go to the service worker, which runs them one at a time for
        // every tab and the settings page (shared/tags.js). They also apply
        // here right away, so the card redraws without waiting.
        addTags(name, tags) {
            return editTags({ op: 'add', key: RP.key(name), name: RP.cleanName(name), tags });
        },
        removeTags(name, tags) {
            return editTags({ op: 'remove', key: RP.key(name), tags });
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
        // the profile hides its activity, and never removed unless you remove
        // them; a removed one stays dismissed so the next scan can't bring it
        // back. The change rules live in shared/flags.js.
        flagsOf(name) {
            return RP.flagList(store.flags.get(RP.key(name)));
        },
        isFlagged(name, sub) {
            return !!store.flags.get(RP.key(name))?.subs[cleanSub(sub).toLowerCase()];
        },
        flagSub(name, sub) {
            const n = cleanSub(sub);
            if (!n) return Promise.resolve();
            return editFlags({ op: 'flag', key: RP.key(name), name: RP.cleanName(name), sub: n });
        },
        unflagSub(name, sub) {
            const k = cleanSub(sub).toLowerCase();
            if (!k) return Promise.resolve();
            return editFlags({ op: 'unflag', key: RP.key(name), subs: [k] });
        },
        /** A new order for an account's flagged communities, the main one first. */
        orderFlags(name, subs) {
            return editFlags({ op: 'order', key: RP.key(name), subs });
        },
        /**
         * What SnarkScan shows on this page: [[name, [[sub, n], ...]], ...].
         * One write for the lot, and only for accounts with something new.
         */
        importSnark(list) {
            const items = [];
            for (const [name, pairs] of list) {
                const cur = store.flags.get(RP.key(name));
                const fresh = pairs.some(([sub, n]) => {
                    const k = sub.toLowerCase();
                    if (cur?.dismissed.includes(k)) return false;
                    const have = cur?.subs[k];
                    return !have || (Number.isFinite(n) && n > (have.n ?? 0));
                });
                if (fresh) items.push({ key: RP.key(name), name: RP.cleanName(name), pairs });
            }
            return items.length ? editFlags({ op: 'import', items }, false) : Promise.resolve();
        }
    };

    // "r/Foo", "/r/Foo/", "Foo" -> "Foo"; '' if it can't be a community name.
    const cleanSub = globalThis.RP_FLAGS.cleanSub;
    RP.cleanSub = cleanSub;

    // Every change goes to the service worker, which runs them one at a time
    // for all tabs and the settings page (background.js → rp:flags, rp:tags).
    // Your own clicks also apply here right away, so the card redraws without
    // waiting; the saved copy arrives a moment later through storage.onChanged.
    // If the save fails (the extension was reloaded or updated, say), the
    // change is taken back and the card says so: nothing looks saved that isn't.
    function save(type, op, what, restore) {
        const fail = (err) => {
            console.error('[Reddit-Posed]', what, err);
            const done = () => {
                emit(what);
                emit('saveError');
            };
            // The saved copy is the truth; if even that can't be read, undo locally.
            try {
                chrome.storage.local
                    .get(what === 'flags' ? 'rpFlags' : 'rpTags')
                    .then((r) => (what === 'flags' ? applyFlags(r.rpFlags) : applyTags(r.rpTags)), restore)
                    .catch(restore)
                    .finally(done);
            } catch {
                // The extension was reloaded: this page can't reach it any more.
                restore();
                done();
            }
            return { ok: false };
        };
        try {
            return chrome.runtime.sendMessage({ type, op }).then((res) => (res?.ok ? res : fail(res?.error || 'no answer')), fail);
        } catch (err) {
            return Promise.resolve(fail(err));
        }
    }

    function editFlags(op, now = true) {
        const before = store.flags;
        if (now) {
            const all = Object.fromEntries([...store.flags].map(([k, v]) => [k, structuredClone(v)]));
            if (globalThis.RP_FLAGS.apply(all, op).changed) {
                applyFlags(all);
                emit('flags');
            }
        }
        return save('rp:flags', op, 'flags', () => (store.flags = before));
    }

    function applyFlags(rpFlags) {
        store.flags = new Map(
            Object.entries(rpFlags || {})
                .filter(([, v]) => v && typeof v === 'object')
                .map(([k, v]) => [k, globalThis.RP_FLAGS.entryOf(v)])
        );
    }

    function editTags(op) {
        const before = store.tags;
        const all = Object.fromEntries([...store.tags].map(([k, tags]) => [k, { tags: [...tags] }]));
        if (globalThis.RP_TAGS.apply(all, op).changed) {
            applyTags(all);
            emit('tags');
        }
        return save('rp:tags', op, 'tags', () => (store.tags = before));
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
