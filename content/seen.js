// "Seen by you": where you've come across each account. Once per thread (or
// feed post) per account, kept for 6 months under s:<user>:
//   { name, n: threads, first, fetchedAt: last seen, subs: { sub: n }, recent: [thread ids] }
// Local only, never shared, no requests to Reddit. Off with Settings →
// Display → "Remember where you see accounts".
(() => {
    'use strict';
    const RP = globalThis.RP;
    const PREFIX = 's:';
    const RECENT = 40; // thread ids kept per account to avoid counting a thread twice
    const MAX_SUBS = 8;
    const FLUSH_MS = 4000;

    const pending = new Map(); // key -> Map(place -> { sub, name, at })
    const noted = new Set(); // key|place already queued this page view
    const mem = new Map(); // key -> entry (what this tab has read or written)
    let timer = 0;

    const threadOf = () => (location.pathname.match(/\/comments\/([a-z0-9]+)/i) || [])[1]?.toLowerCase() || '';

    // Where an element appeared: the thread it's in, or for a post in a feed, the post.
    function placeOf(el) {
        const t = threadOf();
        if (t) return `t3_${t}`;
        if (el.dataset.rpKind === 'comment') {
            // Profile pages, search: the comment's own post, or nothing.
            const post = el.getAttribute('postid') || el.getAttribute('post-id') || el.getAttribute('data-link-id') || '';
            if (/^t3_[a-z0-9]+$/i.test(post)) return post.toLowerCase();
            const m = (el.getAttribute('data-permalink') || el.getAttribute('permalink') || '').match(/\/comments\/([a-z0-9]+)/i);
            return m ? `t3_${m[1].toLowerCase()}` : '';
        }
        const id = el.getAttribute('data-fullname') || el.getAttribute('id') || el.getAttribute('post-id') || '';
        return /^t3_[a-z0-9]+$/i.test(id) ? id.toLowerCase() : '';
    }

    // On u/someone's own profile everything is theirs: that's not "running into" them.
    const profileOwner = () => (location.pathname.match(/^\/(?:u|user)\/([^/]+)/i) || [])[1]?.toLowerCase() || '';

    function note(el) {
        if (!RP.store.on || !RP.store.settings.rememberSeen) return;
        const key = el.dataset.rpUser;
        if (key && key === profileOwner()) return;
        const place = placeOf(el);
        if (!key || !place || noted.has(`${key}|${place}`)) return;
        noted.add(`${key}|${place}`);
        if (!pending.has(key)) pending.set(key, new Map());
        pending.get(key).set(place, { sub: String(el.dataset.rpSub || '').toLowerCase(), name: el.dataset.rpName || key, at: Date.now() });
        if (!timer) timer = setTimeout(flush, FLUSH_MS);
    }

    function merge(entry, key, places) {
        const e = entry && typeof entry === 'object' ? { ...entry, subs: { ...(entry.subs || {}) }, recent: [...(entry.recent || [])] } : { n: 0, subs: {}, recent: [] };
        for (const [place, { sub, name, at }] of places) {
            e.name = name;
            e.first ||= at;
            e.fetchedAt = Math.max(e.fetchedAt || 0, at);
            if (e.recent.includes(place)) continue;
            e.n = (e.n || 0) + 1;
            e.recent.push(place);
            if (sub) e.subs[sub] = (e.subs[sub] || 0) + 1;
        }
        e.recent = e.recent.slice(-RECENT);
        // Keep the communities they show up in most.
        e.subs = Object.fromEntries(Object.entries(e.subs).sort((a, b) => b[1] - a[1]).slice(0, MAX_SUBS));
        return e;
    }

    async function flush() {
        timer = 0;
        if (!pending.size) return;
        const batch = [...pending.entries()];
        pending.clear();
        const keys = batch.map(([k]) => PREFIX + k);
        try {
            const cur = await chrome.storage.local.get(keys);
            const out = {};
            for (const [key, places] of batch) {
                const e = merge(cur[PREFIX + key], key, places);
                out[PREFIX + key] = e;
                mem.set(key, e);
            }
            await chrome.storage.local.set(out);
        } catch {
            /* extension context gone */
        }
    }

    async function get(name) {
        const key = RP.key(name);
        if (pending.has(key)) await flush();
        try {
            const e = (await chrome.storage.local.get(PREFIX + key))[PREFIX + key] || null;
            if (e) mem.set(key, e);
            return e;
        } catch {
            return mem.get(key) || null;
        }
    }

    // New page (Reddit is a single-page app): the same account may be noted again there.
    let lastPath = location.pathname;
    function pageChanged() {
        if (location.pathname === lastPath) return;
        lastPath = location.pathname;
        noted.clear();
    }

    RP.seen = { note, get, pageChanged, flush };
    addEventListener('pagehide', () => flush());
})();
