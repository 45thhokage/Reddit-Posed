// Your tags: every change to rpTags.
//
// rpTags = { user (lowercase): { name, tags: [tag, ...], at } }   (at: when first tagged)
//
// Like flagged communities (shared/flags.js), the service worker runs every
// change one at a time (background.js → rp:tags), so Reddit tabs and the
// settings page can't overwrite each other's edits, even renaming a tag on
// every account at once. Content scripts also run them on their own copy, so
// the card redraws at once.
(() => {
    'use strict';
    const MAX = 12; // per account
    const BAD_KEYS = ['__proto__', 'constructor', 'prototype'];
    const clean = (raw) => String(raw || '').replace(/[\s,]+/g, ' ').trim().slice(0, 32).trim();
    const validKey = (k) => typeof k === 'string' && /^[a-z0-9_-]{1,32}$/.test(k) && !BAD_KEYS.includes(k);
    const lower = (t) => t.toLowerCase();

    function tagsOf(v) {
        const out = [];
        const seen = new Set();
        for (const raw of Array.isArray(v?.tags) ? v.tags : []) {
            if (typeof raw !== 'string') continue;
            const t = clean(raw);
            if (!t || seen.has(lower(t)) || out.length >= MAX) continue;
            seen.add(lower(t));
            out.push(t);
        }
        return out;
    }

    function save(all, key, name, tags) {
        const old = Object.hasOwn(all, key) ? all[key] : null;
        const given = /^[\w-]{1,32}$/.test(String(name || '')) ? String(name) : '';
        // Keep a properly cased name over an all-lowercase one.
        const display = given && given !== key ? given : old?.name || given || key;
        if (tags.length) all[key] = { name: display, tags, at: Number(old?.at) || Date.now() };
        else delete all[key];
    }

    const OPS = {
        // Adds tags to one account (case-insensitive, up to 12). Returns how many were added.
        add(all, { key, name, tags }) {
            const have = tagsOf(all[key]);
            const seen = new Set(have.map(lower));
            let n = 0;
            for (const raw of Array.isArray(tags) ? tags : []) {
                const t = clean(raw);
                if (!t || seen.has(lower(t)) || have.length >= MAX) continue;
                seen.add(lower(t));
                have.push(t);
                n++;
            }
            if (n) save(all, key, name, have);
            return n;
        },
        // Removes tags from one account (any case); with no list, all of them.
        remove(all, { key, tags }) {
            if (!Object.hasOwn(all, key)) return 0;
            const have = tagsOf(all[key]);
            const drop = Array.isArray(tags) ? new Set(tags.map((t) => lower(clean(t)))) : null;
            const left = drop ? have.filter((t) => !drop.has(lower(t))) : [];
            const n = have.length - left.length;
            if (n) save(all, key, '', left);
            return n;
        },
        // Renames a tag on every account. If an account already has the new
        // name, the two become one. Returns how many accounts changed.
        rename(all, { from, to }) {
            const f = lower(clean(from));
            const t = clean(to);
            if (!f || !t || (f === lower(t) && clean(from) === t)) return 0;
            let n = 0;
            for (const key of Object.keys(all)) {
                const have = tagsOf(all[key]);
                const i = have.findIndex((x) => lower(x) === f);
                if (i < 0) continue;
                const next = have.map((x, j) => (j === i ? t : x)).filter((x, j) => j === i || lower(x) !== lower(t));
                save(all, key, '', next);
                n++;
            }
            return n;
        },
        // Removes a tag from every account. Returns how many accounts changed.
        drop(all, { tag }) {
            const f = lower(clean(tag));
            if (!f) return 0;
            let n = 0;
            for (const key of Object.keys(all)) {
                const have = tagsOf(all[key]);
                const left = have.filter((x) => lower(x) !== f);
                if (left.length === have.length) continue;
                save(all, key, '', left);
                n++;
            }
            return n;
        },
        // A backup: adds its tags to yours, never removes any.
        merge(all, { tags }, out) {
            let added = 0;
            for (const [rawKey, v] of Object.entries(tags && typeof tags === 'object' ? tags : {})) {
                const key = String(rawKey).toLowerCase();
                if (!validKey(key) || !Array.isArray(v?.tags)) continue;
                const had = tagsOf(all[key]).length;
                const n = OPS.add(all, { key, name: v.name, tags: v.tags });
                if (!n) continue;
                if (!had && Number(v.at)) all[key].at = Number(v.at);
                added += n;
                out.accounts++;
                if (!had) out.fresh++;
            }
            return added;
        }
    };

    /**
     * Applies one change to `all` (rpTags) in place. Returns { changed } (save
     * when above 0); a merge also says { accounts, fresh } (newly tagged).
     */
    function apply(all, op) {
        const out = { changed: 0, accounts: 0, fresh: 0 };
        if (!op || !Object.hasOwn(OPS, op.op)) return out;
        if ((op.op === 'add' || op.op === 'remove') && !validKey(op.key)) return out;
        out.changed = OPS[op.op](all, op, out);
        return out;
    }

    globalThis.RP_TAGS = { apply, clean, MAX };
})();
