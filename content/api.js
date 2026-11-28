// Reddit data access. All requests go to the page's own origin (www, old or sh),
// so they carry the user's session and need no extra host permission.
//
// Badge lookups go through one paced queue that spreads them over Reddit's
// rate-limit window (x-ratelimit-* headers) and keeps a reserve untouched.
// Card requests skip that queue and go out at once, in parallel, spending the
// reserve: you're waiting on them. Badge requests are dropped if their badge
// scrolled out of view before their turn came.
(() => {
    'use strict';
    const RP = globalThis.RP;

    const ORIGIN = location.origin;
    const MIN_GAP_MS = 400;
    const RESERVE = 12; // requests per window kept back for cards
    // Everything is reused for Settings → Data & Cache → "Keep account details"
    // (30 days by default). Nothing refreshes on a timer: a card's Update
    // button asks Reddit again. Suspended and deleted accounts are re-checked
    // daily, since suspensions end.
    const cacheMs = () => (Number(RP.store?.settings?.cacheDays) || 30) * 86400 * 1000;
    const GONE_MS = globalThis.RP_DEFAULTS.CACHE.goneMs;
    const CACHE_PREFIX = 'c:';
    // Suspension history: Reddit never says *when* another account was
    // suspended, so we keep what we've seen ourselves (first seen suspended,
    // last seen active, newest post or comment of theirs we came across).
    const HISTORY_PREFIX = 'h:';
    // Card extras: recent activity and the moderated list. Same lifetime as profiles.
    const EXTRA = {
        activity: { prefix: 'a:' },
        mods: { prefix: 'm:' }
    };

    const memory = new Map(); // key -> summary
    const inflight = new Map(); // key -> Promise<summary>
    const queue = [];
    let running = false;
    let nextAllowed = 0;
    let remaining = null; // requests left in Reddit's window
    let resetAt = 0; // when that window resets
    let coolUntil = 0; // after a 429

    function updatePace(res) {
        const rem = parseFloat(res.headers.get('x-ratelimit-remaining'));
        const reset = parseFloat(res.headers.get('x-ratelimit-reset'));
        let gap = MIN_GAP_MS;
        if (Number.isFinite(rem) && Number.isFinite(reset)) {
            remaining = rem;
            resetAt = Date.now() + reset * 1000;
            const spare = rem - RESERVE;
            gap = spare < 1 ? (reset + 1) * 1000 : Math.max(MIN_GAP_MS, (reset * 1000) / spare);
            reportRate();
        }
        // The latest answer wins, so a fresh window after a long wait speeds badges back up.
        nextAllowed = Date.now() + gap;
    }

    // The settings page shows Reddit's rate-limit state ("API status").
    let rateWritten = 0;
    function reportRate(force = false) {
        const now = Date.now();
        if (!force && now - rateWritten < 15_000) return;
        rateWritten = now;
        try {
            chrome.storage.local.set({ rpRate: { remaining, resetAt, coolUntil, at: now } });
        } catch {
            /* extension context gone */
        }
    }

    async function pump() {
        if (running) return;
        running = true;
        try {
            while (queue.length) {
                const wait = Math.max(nextAllowed, coolUntil) - Date.now();
                if (wait > 0) await RP.sleep(wait);
                const item = queue.shift();
                if (!item) break;
                // Checked after the wait, so badges that scrolled away meanwhile cost nothing.
                if (item.shouldRun && !item.shouldRun()) {
                    item.resolve(undefined);
                    continue;
                }
                nextAllowed = Date.now() + MIN_GAP_MS; // also spaces retries after network errors
                try {
                    item.resolve(await send(item.path));
                } catch (err) {
                    item.reject(err);
                }
            }
        } finally {
            running = false;
        }
    }

    async function send(path) {
        let res;
        try {
            res = await fetch(ORIGIN + path, { credentials: 'include', headers: { accept: 'application/json' } });
        } catch {
            throw new Error('Couldn’t reach Reddit. Check your connection and try again.');
        }
        updatePace(res);
        if (res.status === 429) {
            coolUntil = Date.now() + 60_000;
            reportRate(true);
            RP.log('rate limited (429) on', path);
            throw Object.assign(new Error('Reddit is rate limiting requests. Try again in a minute.'), { code: 429 });
        }
        const isJson = (res.headers.get('content-type') || '').includes('json');
        // Only Reddit's own JSON 404 means "no such account". An HTML 404, or a
        // 403 "blocked by network security" page, is a transient failure and
        // must not be cached (or shared with the group) as an account state.
        if (res.status === 404 && isJson) return { __status: 404 };
        if (res.status === 403) throw Object.assign(new Error('Reddit refused the request (HTTP 403). Try again later.'), { code: 403 });
        if (res.status >= 500) throw Object.assign(new Error(`Reddit is having trouble right now (HTTP ${res.status}). Try again in a few minutes.`), { code: res.status });
        if (!res.ok) throw Object.assign(new Error(`Reddit returned an error (HTTP ${res.status}). Try again later.`), { code: res.status });
        if (!isJson) throw new Error('Reddit sent back a web page instead of account data. Make sure you’re signed in to Reddit, then try again.');
        return res.json();
    }

    async function sendNow(path) {
        const now = Date.now();
        if (now < coolUntil) throw Object.assign(new Error('Reddit is rate limiting requests. Try again in a minute.'), { code: 429 });
        // Only hold back when the window is truly spent.
        if (remaining != null && remaining < 1 && now < resetAt) await RP.sleep(Math.min(resetAt - now + 250, 15_000));
        if (remaining != null) remaining--;
        return send(path);
    }

    function request(path, { priority = false, shouldRun } = {}) {
        if (priority) return sendNow(path);
        return new Promise((resolve, reject) => {
            queue.push({ path, resolve, reject, shouldRun });
            pump();
        });
    }

    // ---------- card extras cache (activity, moderated list) ----------

    const extraMem = new Map(); // prefix+key -> { value, fetchedAt }
    const extraInflight = new Map();

    const extraSubscribers = new Set(); // fn(kind, key, value)

    async function readExtra(kind, key) {
        const k = EXTRA[kind].prefix + key;
        const mem = extraMem.get(k);
        if (mem && Date.now() - mem.fetchedAt < cacheMs()) return mem;
        try {
            const hit = (await chrome.storage.local.get(k))[k];
            if (hit?.value && Number.isFinite(hit.fetchedAt) && Date.now() - hit.fetchedAt < cacheMs()) {
                extraMem.set(k, hit);
                return hit;
            }
        } catch {
            /* extension context gone */
        }
        return null;
    }

    function writeExtra(kind, key, value) {
        const k = EXTRA[kind].prefix + key;
        const entry = { value, fetchedAt: Date.now() };
        extraMem.set(k, entry);
        try {
            chrome.storage.local.set({ [k]: entry });
        } catch {
            /* extension context gone */
        }
        for (const fn of extraSubscribers) fn(kind, key, value);
    }

    /**
     * Cached-first loader for the card's extras. A cached copy is used as is
     * (onValue gets its fetch time, so the card can say how old it is); Reddit
     * is only asked when there's no copy, or with force (the Update button).
     */
    async function loadExtra(kind, name, fetcher, onValue, { force = false, olderThan = 0 } = {}) {
        const key = RP.key(name);
        const hit = await readExtra(kind, key);
        if (hit) onValue(hit.value, hit.fetchedAt);
        // `olderThan`: the profile is newer than this copy, so it follows the profile.
        if (hit && !force && hit.fetchedAt >= olderThan) return;
        const ik = kind + key;
        let p = extraInflight.get(ik);
        if (!p) {
            p = fetcher().finally(() => extraInflight.delete(ik));
            extraInflight.set(ik, p);
        }
        try {
            const value = await p;
            // A transient "unavailable" never replaces a good cached copy.
            if (value.status === 'unavailable' && hit) return;
            if (value.status !== 'unavailable') writeExtra(kind, key, value);
            onValue(value, Date.now());
        } catch (err) {
            if (!hit) throw err; // with a cached copy on screen, a failed refresh is fine
        }
    }

    const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
    const fullId = (id) => {
        const v = String(id || '');
        const t = v.startsWith('t2_') ? v : v ? `t2_${v}` : '';
        return /^t2_[a-z0-9]{1,16}$/.test(t) ? t : null;
    };

    const clean = (url) => (typeof url === 'string' && /^https:\/\//.test(url) ? url.replace(/&amp;/g, '&') : null);

    function normalizeAbout(json, name) {
        if (!json || json.__status) return { status: 'missing', name: RP.cleanName(name) };
        const d = json.data || {};
        // Suspended profiles come back nearly empty. Keep whatever is there;
        // enrichSuspended() fills in the creation date and karma.
        if (d.is_suspended) {
            return {
                status: 'suspended',
                name: d.name || RP.cleanName(name),
                id: fullId(d.id),
                created: num(d.created_utc) || null
            };
        }
        const sr = d.subreddit || {};
        const icon = clean(d.icon_img) || clean(sr.icon_img);
        return {
            status: 'ok',
            name: d.name || RP.cleanName(name),
            id: d.id ? `t2_${d.id}` : null,
            created: d.created_utc || null,
            karma: d.total_karma ?? (d.link_karma || 0) + (d.comment_karma || 0),
            postKarma: d.link_karma ?? null,
            commentKarma: d.comment_karma ?? null,
            awardKarma: (d.awardee_karma || 0) + (d.awarder_karma || 0),
            followers: sr.subscribers ?? null,
            title: (sr.title || '').trim() || null,
            bio: (sr.public_description || '').trim() || null,
            icon,
            banner: clean(sr.banner_img), // card hero
            nsfw: !!sr.over_18,
            premium: !!d.is_gold,
            employee: !!d.is_employee,
            mod: !!d.is_mod,
            emailVerified: d.has_verified_email ?? null,
            acceptsFollowers: d.accept_followers ?? null,
            blocked: !!d.is_blocked
        };
    }

    function normalizeOverview(json) {
        if (!json || json.__status) return { status: 'unavailable' };
        const items = json.data?.children || [];
        if (!items.length) return { status: 'empty' };
        // Longest silence between two of these posts/comments (RP.signals → "revived").
        const times = items.map((i) => i.data?.created_utc || 0).filter(Boolean).sort((a, b) => b - a);
        let gap = { days: 0, end: 0, after: 0 };
        for (let i = 0; i < times.length - 1; i++) {
            const days = (times[i] - times[i + 1]) / 86400;
            if (days > gap.days) gap = { days, end: times[i], after: i + 1 };
        }
        // Fewer than a full page and no next page: this is all they've got public.
        const complete = !json.data?.after && items.length < 100;
        let posts = 0;
        let comments = 0;
        let newest = 0;
        let oldest = Infinity;
        const subs = new Map();
        for (const { kind, data } of items) {
            if (kind === 't3') posts++;
            else if (kind === 't1') comments++;
            else continue;
            const t = data.created_utc || 0;
            newest = Math.max(newest, t);
            oldest = Math.min(oldest, t);
            const sub = data.subreddit_name_prefixed || (data.subreddit ? `r/${data.subreddit}` : null);
            // Posts to one's own profile come back as "u/name"; still worth counting.
            if (sub) subs.set(sub, (subs.get(sub) || 0) + 1);
        }
        const top = [...subs.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([name, count]) => ({ name, count }));
        // `times`: the card's timeline draws one dot per post or comment.
        return { status: 'ok', total: posts + comments, posts, comments, newest, oldest, top, communities: subs.size, gap, complete, times: times.slice(0, 100) };
    }

    const needsDetails = (s) => s?.status === 'suspended' && !s.created && !s.detailsTried;

    // What a suspended summary can inherit from an earlier copy of the same
    // account (an "ok" from before the suspension, or an enriched suspended one).
    function carryOver(summary, prev) {
        if (summary.status !== 'suspended' || summary.created || !prev?.created) return summary;
        if (summary.id && prev.id && summary.id !== prev.id) return summary;
        return {
            ...summary,
            id: summary.id || prev.id || null,
            created: prev.created,
            karma: prev.karma ?? null,
            postKarma: prev.postKarma ?? null,
            commentKarma: prev.commentKarma ?? null,
            icon: prev.icon || null,
            detailsTried: true
        };
    }

    /**
     * Suspended accounts: Reddit's about.json leaves out the creation date, but
     * the account-ID endpoint still has it (that's where Reddit's own hover card
     * gets "created" and karma). The ID comes from the page (author-id on new
     * Reddit, data-author-fullname on old), or from the post/comment itself.
     */
    async function enrichSuspended(summary, name, { priority = false, shouldRun } = {}) {
        const key = RP.key(name);
        // A queued badge request is skipped if a card already got the details.
        const opts = { priority, shouldRun: () => !memory.get(key)?.created && (!shouldRun || shouldRun()) };
        const hints = RP.inject?.hintsFor?.(key) || {};
        let id = summary.id || hints.authorId || null;
        let asked = false;
        try {
            if (!id && hints.things?.length) {
                const info = await request(`/api/info.json?id=${hints.things.slice(0, 5).join(',')}&raw_json=1`, opts);
                if (info === undefined) return memory.get(key)?.created ? carryOver(summary, memory.get(key)) : summary; // skipped
                asked = true;
                for (const c of info?.data?.children || []) {
                    if (RP.key(c.data?.author || '') === key && fullId(c.data?.author_fullname)) {
                        id = fullId(c.data.author_fullname);
                        break;
                    }
                }
            }
            if (id) {
                const json = await request(`/api/user_data_by_account_ids.json?ids=${id}`, opts);
                if (json === undefined) return memory.get(key)?.created ? carryOver(summary, memory.get(key)) : summary;
                asked = true;
                const u = json?.[id];
                if (u && RP.key(u.name || '') === key && num(u.created_utc)) {
                    const post = num(u.link_karma);
                    const comment = num(u.comment_karma);
                    RP.log('suspended account details', name, u);
                    return {
                        ...summary,
                        id,
                        created: num(u.created_utc),
                        postKarma: post,
                        commentKarma: comment,
                        karma: post != null || comment != null ? (post || 0) + (comment || 0) : null,
                        icon: clean(u.profile_img),
                        nsfw: !!u.profile_over_18,
                        detailsTried: true
                    };
                }
            }
        } catch (err) {
            RP.log('suspended account details failed', name, err);
            if (err?.code === 429) return summary; // try again later
        }
        // Nothing to go on yet (no ID on the page): leave it untried so a
        // later look, e.g. from the card, can try again.
        return asked ? { ...summary, id, detailsTried: true } : summary;
    }

    async function readHistory(key) {
        try {
            return (await chrome.storage.local.get(HISTORY_PREFIX + key))[HISTORY_PREFIX + key] || null;
        } catch {
            return null;
        }
    }

    async function noteSuspended(key, summary, prev) {
        const h = (await readHistory(key)) || {};
        const hints = RP.inject?.hintsFor?.(key) || {};
        const next = {
            name: summary.name,
            firstSuspendedAt: h.firstSuspendedAt || Date.now(),
            lastOkAt: Math.max(h.lastOkAt || 0, prev?.status === 'ok' && Number.isFinite(prev.fetchedAt) ? prev.fetchedAt : 0) || null,
            lastContentAt: Math.max(h.lastContentAt || 0, hints.latestTs || 0) || null,
            fetchedAt: Date.now() // for pruning
        };
        try {
            await chrome.storage.local.set({ [HISTORY_PREFIX + key]: next });
        } catch {
            /* extension context gone */
        }
        return next;
    }

    const isFresh = (s) => !!s && Date.now() - s.fetchedAt < (s.status === 'ok' ? cacheMs() : Math.min(GONE_MS, cacheMs()));

    async function readCache(key, allowStale = false) {
        // Reddit is a single-page app, so a tab can live for days: expire memory too.
        const mem = memory.get(key);
        if (mem && (allowStale || isFresh(mem))) return mem;
        try {
            const hit = (await chrome.storage.local.get(CACHE_PREFIX + key))[CACHE_PREFIX + key];
            if (hit && Number.isFinite(hit.fetchedAt) && (allowStale || isFresh(hit))) {
                if (!mem || mem.fetchedAt < hit.fetchedAt) memory.set(key, hit);
                return hit;
            }
        } catch {
            /* extension context gone */
        }
        return null;
    }

    function writeCache(key, summary) {
        memory.set(key, summary);
        try {
            chrome.storage.local.set({ [CACHE_PREFIX + key]: summary });
        } catch {
            /* extension context gone */
        }
    }

    // ---------- shared cache lookups, batched ----------
    // Names asked for within ~120 ms go to the service worker as one request
    // (up to 100 names), which forwards them to the Cloudflare Worker.

    const CLOUD_STATUSES = new Set(['ok', 'suspended', 'missing']);
    const cloudPending = new Map(); // key -> resolve[]
    let cloudTimer = 0;

    function cloudGet(key) {
        return new Promise((resolve) => {
            if (!cloudPending.has(key)) cloudPending.set(key, []);
            cloudPending.get(key).push(resolve);
            if (cloudPending.size >= 100) flushCloud();
            else if (!cloudTimer) cloudTimer = setTimeout(flushCloud, 120);
        });
    }

    async function flushCloud() {
        clearTimeout(cloudTimer);
        cloudTimer = 0;
        const batch = [...cloudPending.entries()].slice(0, 100);
        for (const [k] of batch) cloudPending.delete(k);
        if (cloudPending.size) cloudTimer = setTimeout(flushCloud, 0);
        const res = await RP.sendMessage({ type: 'rp:cloudLookup', keys: batch.map(([k]) => k) });
        const results = res?.results || {};
        for (const [k, resolvers] of batch) {
            const v = results[k];
            const valid =
                v && CLOUD_STATUSES.has(v.status) && RP.key(v.name || '') === k && Number.isFinite(v.fetchedAt) && isFresh(v) ? v : null;
            for (const r of resolvers) r(valid);
        }
    }

    const subscribers = new Set();

    const api = {
        peek: (name) => {
            const s = memory.get(RP.key(name));
            return isFresh(s) ? s : null;
        },
        // Last known value even if expired: fine to show while a refresh runs.
        peekStale: (name) => memory.get(RP.key(name)) || null,
        cached: (name) => readCache(RP.key(name)),
        // Stored copy of any age (pruned after the cache duration): something to show while a card refreshes.
        cachedStale: (name) => readCache(RP.key(name), true),
        isFresh,
        needsDetails,
        onSummary(fn) {
            subscribers.add(fn);
        },
        /** Recent activity already in memory (from a card you opened), or null. */
        peekActivity(name) {
            const hit = extraMem.get(EXTRA.activity.prefix + RP.key(name));
            return hit && Date.now() - hit.fetchedAt < cacheMs() ? hit.value : null;
        },
        /** Loads cached activity from storage into memory (no request to Reddit). */
        cachedActivity: (name) => readExtra('activity', RP.key(name)).then((hit) => hit?.value || null),
        /** fn(kind, key, value) when a card fetches fresh activity or a mod list. */
        onExtra(fn) {
            extraSubscribers.add(fn);
        },

        /**
         * Account summary from about.json.
         * @param {object} opts priority: jump the queue; fresh: skip the cache;
         *   shouldRun: checked just before sending (badges that left the screen).
         */
        async getAbout(name, { priority = false, fresh = false, shouldRun } = {}) {
            const key = RP.key(name);
            if (!fresh) {
                const cached = await readCache(key);
                if (cached && !needsDetails(cached)) return cached;
            }
            if (inflight.has(key) && !priority) return inflight.get(key);
            const publish = (summary, prev) => {
                writeCache(key, summary);
                if (summary.status === 'suspended') noteSuspended(key, summary, prev);
                for (const fn of subscribers) fn(key, summary);
                return summary;
            };
            const p = (async () => {
                const prev = memory.get(key) || (await readCache(key, true));
                // Shared cache first (a friend may have looked this account up already).
                if (!fresh && RP.store.cloud) {
                    const hit = await cloudGet(key);
                    if (hit) {
                        let s = carryOver({ ...hit, fromCloud: true }, prev);
                        if (needsDetails(s)) s = await enrichSuspended(s, name, { priority, shouldRun });
                        return publish(s, prev);
                    }
                }
                // A queued badge lookup is skipped if a card fetched the account meanwhile.
                const run = () => !isFresh(memory.get(key)) && (!shouldRun || shouldRun());
                const json = await request(`/user/${encodeURIComponent(RP.cleanName(name))}/about.json?raw_json=1`, { priority, shouldRun: run });
                if (json === undefined) return isFresh(memory.get(key)) ? memory.get(key) : null; // skipped
                RP.stat('lookups');
                let fetched = carryOver({ ...normalizeAbout(json, name), fetchedAt: Date.now() }, prev);
                if (needsDetails(fetched)) fetched = await enrichSuspended(fetched, name, { priority, shouldRun });
                const summary = publish(fetched, prev);
                if (RP.store.cloud) RP.sendMessage({ type: 'rp:cloudContribute', entries: { [key]: summary } });
                return summary;
            })().finally(() => {
                // A card's priority request can replace a badge's in-flight one;
                // the badge's finishing later mustn't drop the card's entry.
                if (inflight.get(key) === p) inflight.delete(key);
            });
            inflight.set(key, p);
            return p;
        },

        /** What Reddit-Posed itself has seen of a suspended account (see noteSuspended). */
        history: (name) => readHistory(RP.key(name)),

        /** The last 100 posts and comments, summarized. */
        async getActivity(name) {
            const json = await request(`/user/${encodeURIComponent(RP.cleanName(name))}/overview.json?limit=100&sort=new&raw_json=1`, {
                priority: true
            });
            return normalizeOverview(json);
        },

        /** Cached-first activity for the card: onValue may fire twice (cache, then fresh). */
        loadActivity(name, onValue, opts) {
            return loadExtra('activity', name, () => api.getActivity(name), onValue, opts);
        },

        /** Cached-first moderated list for the card. */
        loadModerated(name, onValue, opts) {
            return loadExtra('mods', name, () => api.getModerated(name), onValue, opts);
        },

        /**
         * Communities the account moderates (Reddit's own list, the one old
         * Reddit shows as "moderator of"). about.json's is_mod only says they
         * moderate *something*, which reads wrongly as "mod here".
         * Each item: { name: 'r/x' | 'u/x', sub: lowercase id, subscribers, nsfw }.
         */
        async getModerated(name) {
            const json = await request(`/user/${encodeURIComponent(RP.cleanName(name))}/moderated_subreddits.json?raw_json=1`, {
                priority: true
            });
            if (!json || json.__status) return { status: 'unavailable', list: [] };
            const rows = Array.isArray(json.data) ? json.data : [];
            const list = rows
                .map((r) => {
                    const sr = typeof r?.sr === 'string' ? r.sr : String(r?.sr_display_name_prefixed || '').replace(/^r\//i, '');
                    if (!/^[\w-]{1,32}$/.test(sr)) return null;
                    const profile = /^u_/i.test(sr); // other people's profile pages they help moderate
                    return {
                        name: profile ? `u/${sr.slice(2)}` : `r/${sr}`,
                        sub: sr.toLowerCase(),
                        subscribers: Number.isFinite(r.subscribers) ? r.subscribers : null,
                        nsfw: !!r.over_18
                    };
                })
                .filter(Boolean)
                .sort((a, b) => (b.subscribers || 0) - (a.subscribers || 0));
            // Entries we couldn't parse aren't "not public": say so instead of guessing.
            if (rows.length && !list.length) return { status: 'unreadable', list: [] };
            return { status: 'ok', list };
        },

        async block(name) {
            const me = await request('/api/me.json', { priority: true });
            const modhash = document.querySelector('input[name="uh"]')?.value || me?.data?.modhash;
            if (!modhash) throw new Error('Sign in to Reddit to block accounts.');
            let res;
            try {
                res = await fetch(`${ORIGIN}/api/block_user`, {
                    method: 'POST',
                    credentials: 'include',
                    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                    body: `name=${encodeURIComponent(RP.cleanName(name))}&uh=${encodeURIComponent(modhash)}`
                });
            } catch {
                throw new Error('Couldn’t reach Reddit to block this account. Check your connection and try again.');
            }
            if (res.status === 429) throw new Error('Reddit is rate limiting requests. Wait a minute, then try blocking again.');
            if (res.status === 401 || res.status === 403) throw new Error(`Reddit didn’t accept the block (HTTP ${res.status}). Reload the page while signed in, then try again.`);
            if (!res.ok) throw new Error(`Reddit didn’t block this account (HTTP ${res.status}). Try again, or block them from their profile.`);
            RP.stat('blocks');
            const key = RP.key(name);
            const prev = memory.get(key);
            if (prev) writeCache(key, { ...prev, blocked: true });
        }
    };

    RP.api = api;
})();
