// Flagged communities (card → Top communities): every change to rpFlags.
//
// rpFlags = { user (lowercase): { name, subs: { sub (lowercase): { name, n, src, at } }, order: [sub], dismissed: [sub], at } }
//   n          SnarkScan's count ("≥N"), or null
//   src        'snark' (found by the SnarkScan userscript) or 'you'
//   order      the order you dragged them into: the first is the account's
//              main community (listed first, and it picks the flag's colour
//              when several Flagged communities filters match). Ones not in
//              it follow, biggest count first.
//   dismissed  communities you removed: SnarkScan's scans never add them back
//
// The service worker runs every change one at a time (background.js →
// rp:flags), so two Reddit tabs and the settings page can't overwrite each
// other's edits. Content scripts also run them on their own copy, so the card
// redraws at once. Nothing here removes a community unless you asked.
(() => {
    'use strict';
    const SUB = /^[A-Za-z0-9_]{2,21}$/;
    const BAD_KEYS = ['__proto__', 'constructor', 'prototype'];

    // "r/Foo", "/r/Foo/", "Foo" -> "Foo"; '' if it can't be a community name.
    const cleanSub = (raw) => {
        const n = String(raw || '').trim().replace(/^\/?r\//i, '').replace(/\/.*$/, '');
        // "constructor" fits the pattern but would poke at Object's own properties.
        return SUB.test(n) && !BAD_KEYS.includes(n.toLowerCase()) ? n : '';
    };
    const has = (o, k) => Object.hasOwn(o, k);
    const validKey = (k) => typeof k === 'string' && /^[a-z0-9_-]{1,32}$/.test(k) && !BAD_KEYS.includes(k);
    const count = (n) => (Number.isSafeInteger(n) && n > 0 ? n : null);

    /** A tidy copy of one account's entry (or an empty one). */
    function entryOf(v) {
        const subs = {};
        for (const [k, x] of Object.entries(v?.subs || {})) {
            const s = k.toLowerCase();
            if (!SUB.test(s) || !x || typeof x !== 'object' || BAD_KEYS.includes(s)) continue;
            subs[s] = { name: cleanSub(x.name) || s, n: count(x.n), src: x.src === 'snark' ? 'snark' : 'you', at: Number(x.at) || 0 };
        }
        const dismissed = [...new Set((Array.isArray(v?.dismissed) ? v.dismissed : []).map((d) => String(d).toLowerCase()).filter((d) => SUB.test(d)))];
        const order = [...new Set((Array.isArray(v?.order) ? v.order : []).map((d) => String(d).toLowerCase()).filter((d) => has(subs, d)))];
        return { name: typeof v?.name === 'string' ? v.name : '', subs, order, dismissed, at: Number(v?.at) || 0 };
    }

    // SnarkScan only knows lowercase names: keep a properly cased one when we have it.
    // `at` stays when the account was first flagged, so Your Tags (newest
    // first) doesn't reorder when you add or remove one of its communities.
    function save(all, key, name, e) {
        const given = /^[\w-]{1,32}$/.test(String(name || '')) ? String(name) : '';
        const display = given && given !== key ? given : e.name || given || key;
        const order = e.order.filter((s) => has(e.subs, s));
        if (Object.keys(e.subs).length || e.dismissed.length) {
            all[key] = { name: display, subs: e.subs, dismissed: e.dismissed, at: e.at || Date.now() };
            if (order.length) all[key].order = order;
        } else delete all[key];
    }

    const own = (all, key) => (Object.hasOwn(all, key) ? all[key] : null);

    const OPS = {
        // You flag one (card or settings). Takes it off the dismissed list.
        flag(all, { key, name, sub }) {
            const n = cleanSub(sub);
            if (!n) return 0;
            const e = entryOf(own(all, key));
            const k = n.toLowerCase();
            e.dismissed = e.dismissed.filter((d) => d !== k);
            if (!has(e.subs, k)) e.subs[k] = { name: n, n: null, src: 'you', at: Date.now() };
            else if (e.subs[k].src === 'you') return 0;
            else e.subs[k].src = 'you'; // yours now: keeps its count
            save(all, key, name, e);
            return 1;
        },
        // You remove some (or, with no list, all). Each one is remembered as
        // dismissed, whoever flagged it, so a later SnarkScan scan can't bring it back.
        unflag(all, { key, subs }) {
            const e = entryOf(own(all, key));
            const list = Array.isArray(subs) ? subs.map((s) => cleanSub(s).toLowerCase()).filter(Boolean) : Object.keys(e.subs);
            let changed = 0;
            for (const s of list) {
                if (!has(e.subs, s)) continue;
                if (!e.dismissed.includes(s)) e.dismissed.push(s);
                delete e.subs[s];
                changed++;
            }
            if (changed) save(all, key, '', e);
            return changed;
        },
        // You dragged them into a new order (card or Your Tags): subs = all of
        // them, the main one first. Ones that aren't flagged are skipped.
        order(all, { key, subs }) {
            const e = entryOf(own(all, key));
            const list = [...new Set((Array.isArray(subs) ? subs : []).map((s) => cleanSub(s).toLowerCase()).filter((s) => s && has(e.subs, s)))];
            if (!list.length || list.join('|') === e.order.join('|')) return 0;
            e.order = list;
            save(all, key, '', e);
            return 1;
        },
        // Removes one community from every account (Your Tags → "Remove from
        // everyone"). Each removal is dismissed, like the ×.
        drop(all, { sub }) {
            const k = cleanSub(sub).toLowerCase();
            if (!k) return 0;
            let changed = 0;
            for (const key of Object.keys(all)) {
                if (validKey(key) && all[key]?.subs && Object.hasOwn(all[key].subs, k)) changed += OPS.unflag(all, { key, subs: [k] });
            }
            return changed;
        },
        // SnarkScan's labels for a page of accounts: items = [{ key, name, pairs: [[sub, n], ...] }].
        // Adds new ones and raises counts; never lowers or removes anything.
        import(all, { items }) {
            let changed = 0;
            for (const { key, name, pairs } of Array.isArray(items) ? items : []) {
                if (!validKey(key) || !Array.isArray(pairs)) continue;
                const e = entryOf(own(all, key));
                let here = 0;
                for (const [sub, raw] of pairs) {
                    const n = cleanSub(sub);
                    const k = n.toLowerCase();
                    if (!n || e.dismissed.includes(k)) continue;
                    const c = count(raw);
                    const have = has(e.subs, k) ? e.subs[k] : null;
                    if (!have) e.subs[k] = { name: n, n: c, src: 'snark', at: Date.now() };
                    // A higher count keeps the time it was first flagged (Your Tags sorts by it).
                    else if (c && c > (have.n ?? 0)) have.n = c;
                    else continue;
                    here++;
                }
                if (here) save(all, key, name, e);
                changed += here;
            }
            return changed;
        },
        // A backup (Data & Cache or the tags export): adds its communities and
        // its dismissed list to yours. Never removes one you have, and a
        // community you have flagged stays flagged even if the backup dismissed it.
        merge(all, { flags }, out) {
            let changed = 0;
            let added = 0;
            let skipped = 0;
            for (const [rawKey, v] of Object.entries(flags && typeof flags === 'object' ? flags : {})) {
                const key = String(rawKey).toLowerCase();
                if (!validKey(key) || !v || typeof v !== 'object') continue;
                const e = entryOf(own(all, key));
                const inc = entryOf(v);
                let here = 0;
                for (const d of inc.dismissed) {
                    if (has(e.subs, d) || e.dismissed.includes(d)) continue;
                    e.dismissed.push(d);
                    here++;
                }
                for (const [k, x] of Object.entries(inc.subs)) {
                    if (has(e.subs, k)) continue;
                    if (e.dismissed.includes(k)) {
                        skipped++; // you removed it since: it stays removed
                        continue;
                    }
                    e.subs[k] = { ...x, at: x.at || Date.now() };
                    here++;
                    added++;
                }
                // A restored account keeps the time it was first flagged, and
                // its order if you hadn't set one here.
                if (here && !e.at) e.at = inc.at;
                if (!e.order.length && inc.order.length) {
                    e.order = inc.order;
                    here++;
                }
                if (here) save(all, key, inc.name, e);
                changed += here;
            }
            out.added = added;
            out.skipped = skipped;
            return changed;
        }
    };

    /**
     * Applies one change to `all` (rpFlags) in place. Returns { changed } (save
     * when it's above 0) and, for a merge, { added }: communities new to you.
     */
    function apply(all, op) {
        const out = { changed: 0, added: 0, skipped: 0 };
        if (!op || !Object.hasOwn(OPS, op.op)) return out;
        if ((op.op === 'flag' || op.op === 'unflag' || op.op === 'order') && !validKey(op.key)) return out;
        out.changed = OPS[op.op](all, op, out);
        if (op.op !== 'merge') out.added = out.changed;
        return out;
    }

    globalThis.RP_FLAGS = { apply, cleanSub, entryOf };
})();
