// Blocking filters: decides whether a post or comment matches the active
// filter profile, then hides it (with an optional slim "Show" bar) or
// highlights it. Account filters (age, karma, status, labels, profile text)
// use the author's about.json summary, so they apply once it has loaded.
(() => {
    'use strict';
    const RP = globalThis.RP;
    const { TYPES } = globalThis.RP_FILTERS;

    let compiled = null; // { mode, rules: [{ f, reason, account, test }] }

    // ---------- matching helpers ----------

    // "word", "two words", "/regex/flags". Plain entries match whole words when
    // they start/end with a letter or digit, anywhere otherwise (emoji, "r/").
    // Each /pattern/ gets its own RegExp: joined into the words' unicode-mode
    // one, a pattern that's only valid without the u flag (like /a\-b/) would
    // throw and silently switch off every word in the filter.
    function wordMatcher(list) {
        const parts = [];
        const patterns = [];
        for (const raw of list || []) {
            const w = String(raw).trim();
            if (!w) continue;
            const rx = w.match(/^\/(.+)\/([a-z]*)$/i);
            if (rx) {
                const re = compilePattern(rx[1]);
                if (re) patterns.push(re); // a bad pattern is skipped, the other words still work
                continue;
            }
            const esc = w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const pre = /^[\p{L}\p{N}_]/u.test(w) ? '(?<![\\p{L}\\p{N}_])' : '';
            const post = /[\p{L}\p{N}_]$/u.test(w) ? '(?![\\p{L}\\p{N}_])' : '';
            parts.push(pre + esc + post);
        }
        let words = null;
        try {
            if (parts.length) words = new RegExp(parts.join('|'), 'iu');
        } catch {
            words = null;
        }
        const all = words ? [words, ...patterns] : patterns;
        if (!all.length) return null;
        return (text) => !!text && all.some((re) => re.test(text));
    }

    function compilePattern(src) {
        for (const flags of ['iu', 'i']) {
            try {
                return new RegExp(src, flags);
            } catch {
                /* try the next flags */
            }
        }
        return null;
    }

    const cleanSub = (s) => String(s || '').trim().replace(/^\/?r\//i, '').replace(/\/.*$/, '').toLowerCase();
    const cleanHost = (s) => String(s || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '');

    function domainMatcher(list) {
        const hosts = [];
        const prefixes = [];
        for (const raw of list || []) {
            const d = cleanHost(raw).replace(/\/+$/, '');
            if (!d) continue;
            if (d.includes('/')) prefixes.push(d);
            else hosts.push(d);
        }
        if (!hosts.length && !prefixes.length) return null;
        return (info) => {
            const host = cleanHost(info.domain || '').replace(/\/.*$/, '');
            const url = cleanHost(info.url || '');
            const urlHost = url.replace(/[/?#].*$/, '');
            for (const h of hosts) {
                for (const cand of [host, urlHost]) {
                    if (cand && (cand === h || cand.endsWith(`.${h}`))) return true;
                }
            }
            return prefixes.some((p) => url.startsWith(p));
        };
    }

    // Reddit's suggested usernames: Adjective-Noun-1234, Adjective_Noun_1234.
    const GENERATED_RE = /^[A-Z][a-z]+[-_]?[A-Z][a-z]+[-_]?\d{2,5}$/;
    const DEFAULT_AVATAR_RE = /avatar_default|\/avatars\/defaults\//i;

    function compileRule(f) {
        const reason = TYPES[f.type].describe(f);
        const account = !!TYPES[f.type].account;
        let test = null;
        switch (f.type) {
            case 'communities': {
                const subs = new Set((f.subs || []).map(cleanSub).filter(Boolean));
                if (subs.size) {
                    test = (c) => {
                        if (!c.sub || !subs.has(c.sub)) return false;
                        // Browsing r/x itself is a deliberate choice.
                        return !(compiled.behavior.skipCommunityInside && c.pageSub === c.sub);
                    };
                }
                break;
            }
            case 'accounts': {
                const users = new Set((f.users || []).map((u) => RP.key(u)).filter(Boolean));
                if (users.size) test = (c) => users.has(c.key);
                break;
            }
            case 'age': {
                const days = Math.max(1, Number(f.days) || 30);
                test = (c) => !!c.account?.created && RP.ageDays(c.account.created) < days;
                break;
            }
            case 'karma': {
                const field = { total: 'karma', post: 'postKarma', comment: 'commentKarma' }[f.metric] || 'karma';
                const below = Number(f.below) || 0;
                test = (c) => c.account?.status === 'ok' && Number.isFinite(c.account[field]) && c.account[field] < below;
                break;
            }
            case 'status':
                if (f.suspended || f.missing) {
                    test = (c) => (f.suspended && c.account?.status === 'suspended') || (f.missing && c.account?.status === 'missing');
                }
                break;
            case 'labels': {
                const L = f.labels || {};
                if (Object.values(L).some(Boolean)) {
                    test = (c) => {
                        const a = c.account;
                        if (a?.status !== 'ok') return false;
                        return (
                            (L.nsfw && a.nsfw) ||
                            (L.premium && a.premium) ||
                            (L.mod && a.mod) ||
                            (L.employee && a.employee) ||
                            (L.unverified && a.emailVerified === false) ||
                            (L.defaultAvatar && (!a.icon || DEFAULT_AVATAR_RE.test(a.icon))) ||
                            (L.noFollowers && a.acceptsFollowers === false)
                        );
                    };
                }
                break;
            }
            case 'profile': {
                const m = wordMatcher(f.words);
                if (m) {
                    test = (c) =>
                        c.account?.status === 'ok' && ((f.inName !== false && m(c.account.title)) || (f.inBio !== false && m(c.account.bio)));
                }
                break;
            }
            case 'username': {
                const m = wordMatcher(f.words);
                const digits = Number(f.digits) || 0;
                const tail = digits ? new RegExp(`\\d{${digits},}$`) : null;
                if (f.generated || tail || m) {
                    test = (c) => (f.generated && GENERATED_RE.test(c.name)) || (tail && tail.test(c.name)) || (m && m(c.name));
                }
                break;
            }
            case 'keywords': {
                const m = wordMatcher(f.words);
                if (m) {
                    test = (c) => {
                        const i = c.info;
                        if (c.kind === 'comment') return f.inComments !== false && m(i.text);
                        return (f.inTitles !== false && m(i.title)) || (f.inText !== false && m(i.text));
                    };
                }
                break;
            }
            case 'domains': {
                const m = domainMatcher(f.domains);
                if (m) test = (c) => c.kind === 'post' && m(c.info);
                break;
            }
            case 'flair': {
                const m = wordMatcher(f.words);
                if (m) test = (c) => c.kind === 'post' && m(c.info.flair);
                break;
            }
            case 'tags': {
                const tags = new Set((f.tags || []).map((t) => String(t).trim().toLowerCase()).filter(Boolean));
                if (tags.size) test = (c) => RP.store.tagsOf(c.key).some((t) => tags.has(t.toLowerCase()));
                break;
            }
            case 'flagged': {
                // Communities flagged on the account's card, by you or SnarkScan.
                const subs = new Set((f.subs || []).map(cleanSub).filter(Boolean));
                if (f.any) test = (c) => RP.store.flagsOf(c.key).length > 0;
                else if (subs.size) test = (c) => RP.store.flagsOf(c.key).some((x) => subs.has(x.sub));
                break;
            }
            case 'activity': {
                // "Revived" and "hides activity" need the account's recent
                // activity, known once you've opened its card (cached after).
                // "Old, low karma" only needs the profile.
                if (f.revived || f.hides || f.oldLow) {
                    const opt = { oldYears: Number(f.oldYears) || undefined, oldMaxKarma: Number.isFinite(Number(f.oldMaxKarma)) ? Number(f.oldMaxKarma) : undefined };
                    test = (c) => {
                        const sig = RP.signals(c.account, RP.api.peekActivity(c.key), opt);
                        return !!((f.revived && sig.revived) || (f.hides && sig.hides) || (f.oldLow && sig.oldLow));
                    };
                }
                break;
            }
            case 'postTypes': {
                const k = f.kinds || {};
                if (Object.values(k).some(Boolean)) {
                    test = (c) => {
                        if (c.kind !== 'post') return false;
                        const i = c.info;
                        return !!((i.type && k[i.type]) || (k.nsfw && i.nsfw) || (k.spoiler && i.spoiler) || (k.promoted && i.promoted) || (k.crosspost && i.crosspost));
                    };
                }
                break;
            }
        }
        return test ? { f, reason, account, test } : null;
    }

    // Every profile is compiled: a profile can claim communities (Blocking →
    // profile → Communities) and then applies there, whatever the active one is.
    function compile() {
        const b = RP.store.blocking;
        compiled = {
            behavior: b.behavior,
            users: new Set(b.alwaysShow.users),
            subs: new Set(b.alwaysShow.subs.map(cleanSub)),
            active: b.profiles[b.active] ? b.active : Object.keys(b.profiles)[0],
            profiles: {},
            bySub: new Map(), // community -> profile id
            all: [] // every rule in every profile
        };
        for (const [id, p] of Object.entries(b.profiles)) {
            const rules = (p.filters || []).filter((f) => f.enabled !== false).map(compileRule).filter(Boolean);
            compiled.profiles[id] = { id, name: p.name, mode: p.mode === 'highlight' ? 'highlight' : 'hide', rules };
            compiled.all.push(...rules);
            for (const s of p.subs || []) if (!compiled.bySub.has(s)) compiled.bySub.set(s, id);
        }
        RP.log('filters compiled', Object.values(compiled.profiles).map((p) => `${p.name}: ${p.rules.length}`));
    }

    const profileForSub = (sub) => compiled.profiles[compiled.bySub.get(sub) || compiled.active];

    // Dock controls for this tab only: pause filtering, or show everything hidden.
    const tab = { paused: false, revealAll: false };

    // ---------- reading posts and comments ----------

    const text = (node) => (node?.textContent || '').replace(/\s+/g, ' ').trim();
    const attr = (el, ...names) => {
        for (const n of names) {
            const v = el.getAttribute(n);
            if (v != null && v !== '') return v;
        }
        return null;
    };
    const flag = (el, ...names) => names.some((n) => el.hasAttribute(n) && el.getAttribute(n) !== 'false');

    function typeFromNew(raw) {
        const t = String(raw || '').toLowerCase();
        if (!t) return null;
        if (t.includes('gallery') || t.includes('multi')) return 'gallery';
        if (t.includes('video') || t.includes('gif')) return 'video';
        if (t.includes('image')) return 'image';
        if (t.includes('poll')) return 'poll';
        if (t.includes('crosspost')) return 'crosspost';
        if (t.includes('link')) return 'link';
        if (t === 'self' || t.includes('text')) return 'text';
        return null;
    }

    function typeFromUrl(domain, url) {
        if (/^self\./i.test(domain || '')) return 'text';
        const u = String(url || '');
        if (/\/gallery\//.test(u)) return 'gallery';
        if (/(^|\/\/)(v\.redd\.it|youtube\.com|youtu\.be)|\.(mp4|webm|gifv)(\?|$)/i.test(u)) return 'video';
        if (/(^|\/\/)(i\.redd\.it|i\.imgur\.com)|\.(png|jpe?g|gif|webp)(\?|$)/i.test(u)) return 'image';
        return u ? 'link' : null;
    }

    function postInfo(el) {
        if (el.__rpInfo) return el.__rpInfo;
        let info;
        if (el.matches('.thing')) {
            const entry = el.querySelector(':scope > .entry');
            const domain = attr(el, 'data-domain') || '';
            const url = attr(el, 'data-url') || '';
            info = {
                title: text(entry?.querySelector('a.title')),
                text: text(entry?.querySelector('.usertext-body')),
                flair: text(entry?.querySelector('.linkflairlabel')) || attr(entry?.querySelector('.linkflairlabel') || el, 'title') || '',
                domain,
                url,
                type: typeFromUrl(domain, url),
                nsfw: attr(el, 'data-nsfw') === 'true' || el.classList.contains('over18'),
                spoiler: attr(el, 'data-spoiler') === 'true' || el.classList.contains('spoiler'),
                promoted: attr(el, 'data-promoted') === 'true' || el.classList.contains('promoted'),
                crosspost: !!attr(el, 'data-crosspost-root-author', 'data-crosspost-root-subreddit')
            };
        } else {
            const own = (sel) => [...el.querySelectorAll(sel)].find((n) => n.closest('shreddit-post, shreddit-ad-post') === el);
            const domain = attr(el, 'domain') || '';
            const url = attr(el, 'content-href') || '';
            const type = typeFromNew(attr(el, 'post-type')) || typeFromUrl(domain, url);
            info = {
                title: attr(el, 'post-title') || text(own('[slot="title"]')),
                text: text(own('[slot="text-body"]')),
                flair: text(own('shreddit-post-flair, [slot="post-flair"], flair-tag')),
                domain,
                url,
                type,
                nsfw: flag(el, 'nsfw', 'over-18', 'is-nsfw'),
                spoiler: flag(el, 'spoiler', 'is-spoiler'),
                promoted: el.localName === 'shreddit-ad-post' || flag(el, 'promoted', 'is-promoted'),
                crosspost: type === 'crosspost' || flag(el, 'is-crosspost')
            };
        }
        el.__rpInfo = info;
        return info;
    }

    function commentInfo(el) {
        // Comment bodies can expand or be edited, so read them each time.
        if (el.matches('.thing')) return { text: text(el.querySelector(':scope > .entry .usertext-body')) };
        const body = [...el.querySelectorAll('[slot="comment"]')].find((n) => n.closest('shreddit-comment') === el && !n.classList.contains('rp-filter-bar'));
        return { text: text(body) };
    }

    const pageSub = () => (location.pathname.match(/^\/r\/([^/]+)/) || [])[1]?.toLowerCase() || '';
    const onProfilePage = () => /^\/(?:u|user)\/[^/]+/i.test(location.pathname);
    // The post whose comments you opened: /r/x/comments/<id>/...
    const openedPostId = () => (location.pathname.match(/\/comments\/([a-z0-9]+)/i) || [])[1]?.toLowerCase() || '';

    function thingId(el) {
        const v = attr(el, 'data-fullname', 'thingid', 'id', 'post-id') || '';
        return /^t[13]_[a-z0-9]+$/i.test(v) ? v.toLowerCase() : '';
    }

    // ---------- evaluate ----------

    function evaluate(el) {
        if (!compiled) compile();
        if (tab.paused || !compiled.all.length) return null;
        const key = el.dataset.rpUser;
        const kind = el.dataset.rpKind;
        if (!key || !kind) return null;
        const b = compiled.behavior;
        if (b.skipOnProfiles && onProfilePage()) return null;
        if (b.keepOpenedPost && kind === 'post' && openedPostId() && thingId(el) === `t3_${openedPostId()}`) return null;
        if (compiled.users.has(key)) return null;
        const sub = String(el.dataset.rpSub || '').toLowerCase();
        if (sub && compiled.subs.has(sub)) return null;
        const prof = profileForSub(sub);
        if (!prof?.rules.length) return null;

        let infoCache = null;
        const ctx = {
            key,
            kind,
            name: el.dataset.rpName || key,
            sub,
            pageSub: pageSub(),
            account: RP.api.peekStale(key),
            get info() {
                return (infoCache ||= kind === 'post' ? postInfo(el) : commentInfo(el));
            }
        };
        // The first rule that matches decides. Flagged communities rules that
        // match colour the badge's flag: the one for the account's main
        // community (the first in the order you dragged them into) wins.
        let hit = null;
        const flagHits = [];
        for (const r of prof.rules) {
            if (r.f.scope === 'posts' && kind !== 'post') continue;
            if (r.f.scope === 'comments' && kind !== 'comment') continue;
            if (hit && r.f.type !== 'flagged') continue;
            try {
                if (r.test(ctx)) {
                    hit ||= r;
                    if (r.f.type === 'flagged') flagHits.push(r);
                }
            } catch (err) {
                RP.log('filter failed', r.f, err);
            }
        }
        return hit ? { mode: prof.mode, rule: hit, flag: flagFor(key, flagHits), profile: prof } : null;
    }

    // Of the Flagged communities rules that matched, the one whose community
    // comes first in the account's order. "Any community" counts as the first.
    function flagFor(key, rules) {
        if (rules.length < 2) return rules[0] || null;
        const order = RP.store.flagsOf(key).map((x) => x.sub);
        const rank = (r) => {
            if (r.f.any) return 0;
            const subs = new Set((r.f.subs || []).map((s) => cleanSub(s).toLowerCase()));
            const i = order.findIndex((s) => subs.has(s));
            return i < 0 ? order.length : i;
        };
        let best = rules[0];
        let bestRank = rank(best);
        for (const r of rules.slice(1)) {
            const k = rank(r);
            if (k < bestRank) [best, bestRank] = [r, k];
        }
        return best;
    }

    // ---------- applying ----------

    function bar(el, res) {
        const host = document.createElement('div');
        host.className = 'rp-filter-bar';
        host.setAttribute('data-theme', RP.theme());
        const shadow = host.attachShadow({ mode: 'open' });
        const name = el.dataset.rpName || el.dataset.rpUser;
        shadow.innerHTML = `<style>${RP.BAR_CSS}</style><div class="bar" role="note">${RP.icon('shield', 14)}<span class="what">Hidden ${
            el.dataset.rpKind === 'comment' ? 'comment' : 'post'
        } by u/${RP.esc(name)}</span><span class="why" title="${RP.esc(res.rule.reason)}">${RP.esc(res.rule.reason)}</span><button type="button">Show</button></div>`;
        const btn = shadow.querySelector('button');
        for (const type of ['click', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'keydown', 'keyup', 'auxclick']) {
            host.addEventListener(type, (e) => {
                e.stopPropagation();
                if (type === 'click' && e.composedPath().includes(btn)) {
                    e.preventDefault();
                    const hadFocus = shadow.activeElement === btn;
                    el.__rpRevealed = true;
                    apply(el);
                    // The bar (and its focused button) is gone: keep keyboard users on this post.
                    if (hadFocus && el.__rpBadge?.isConnected) el.__rpBadge.focusButton?.();
                }
            });
        }
        return host;
    }

    function placeBar(el, res) {
        const kind = el.dataset.rpKind;
        if (kind === 'post' && compiled.behavior.placeholder === 'remove') return removeBar(el);
        const sig = `${res.rule.f.id}:${res.rule.reason}`;
        if (el.__rpBar?.isConnected && el.__rpBar.__sig === sig) return;
        removeBar(el);
        const b = bar(el, res);
        b.__sig = sig;
        if (el.matches('.thing')) {
            if (kind === 'post') el.before(b);
            else {
                const body = el.querySelector(':scope > .entry > form.usertext, :scope > .entry .usertext-body');
                if (!body) return;
                body.before(b);
            }
        } else if (kind === 'post') {
            const article = el.parentElement?.localName === 'article' ? el.parentElement : null;
            (article || el).before(b);
        } else {
            const body = [...el.querySelectorAll('[slot="comment"]')].find((n) => n.closest('shreddit-comment') === el);
            if (!body) return;
            b.slot = 'comment'; // shown in the comment's own text slot
            body.before(b);
        }
        el.__rpBar = b;
    }

    function removeBar(el) {
        el.__rpBar?.remove();
        el.__rpBar = null;
    }

    function apply(el) {
        if (!el?.isConnected) return;
        const res = RP.store.on ? evaluate(el) : null;
        const badge = el.__rpBadge;
        const reason = res ? res.rule.reason : '';
        let state = '';
        // Hidden ones you chose to see (Show, or the dock's "Show all") stay marked.
        if (res) state = res.mode === 'hide' && !el.__rpRevealed && !tab.revealAll ? 'hide' : 'highlight';
        // A Flagged communities filter in highlight mode only colours the
        // badge's flag: the post or comment itself isn't highlighted.
        if (state === 'highlight' && res.mode === 'highlight' && res.rule.f.type === 'flagged') state = '';
        el.__rpMode = res ? res.mode : null;
        if (state === 'hide') placeBar(el, res);
        else removeBar(el);
        if (state) el.setAttribute('data-rp-filtered', state);
        else el.removeAttribute('data-rp-filtered');
        // A matching Flagged communities filter colours the badge's flag.
        const flagColor = res?.flag ? globalThis.RP_FILTERS.flagColor(res.flag.f.color) : '';

        // Count each post or comment once.
        if (res && !el.__rpCounted) {
            el.__rpCounted = true;
            const kind = el.dataset.rpKind;
            if (res.mode === 'hide') RP.stat(kind === 'post' ? 'postsHidden' : 'commentsHidden');
            else RP.stat('highlighted');
            RP.stat(`hit:${res.rule.f.type}`);
            RP.log(`${res.mode} ${kind} by u/${el.dataset.rpName}:`, reason);
        }
        const byFlag = res?.rule.f.type === 'flagged';
        if (badge && (badge.__rpMatch !== reason || badge.__rpFlagColor !== flagColor || badge.__rpMatchByFlag !== byFlag)) {
            badge.__rpMatch = reason;
            badge.__rpFlagColor = flagColor;
            badge.__rpMatchByFlag = byFlag;
            RP.inject?.paint(badge);
        }
        changed();
    }

    // The dock listens for "something on the page was filtered or shown".
    const listeners = new Set();
    let notifyTimer = 0;
    function changed() {
        if (notifyTimer || !listeners.size) return;
        notifyTimer = setTimeout(() => {
            notifyTimer = 0;
            for (const fn of listeners) fn();
        }, 250);
    }

    const SELECTOR = '[data-rp-kind][data-rp-user]:not(.rp-badge-host)';

    RP.filters = {
        apply,
        onChange: (fn) => listeners.add(fn),
        /** What's filtered on this page right now. */
        counts() {
            const c = { hidden: 0, shown: 0, highlighted: 0, posts: 0, comments: 0 };
            for (const el of document.querySelectorAll('[data-rp-filtered]')) {
                if (el.__rpMode === 'hide') {
                    if (el.getAttribute('data-rp-filtered') === 'hide') c.hidden++;
                    else c.shown++;
                    if (el.dataset.rpKind === 'post') c.posts++;
                    else c.comments++;
                } else c.highlighted++;
            }
            return c;
        },
        /** The profile in effect here: the one claiming this community, or the active one. */
        profileHere() {
            if (!compiled) compile();
            return profileForSub(pageSub()) || null;
        },
        hasRules() {
            if (!compiled) compile();
            return compiled.all.length > 0;
        },
        tab: {
            get paused() {
                return tab.paused;
            },
            get revealAll() {
                return tab.revealAll;
            },
            set(patch) {
                // "Hide again" means everything shown here, including posts
                // opened one at a time with their bar's Show button.
                if (tab.revealAll && patch.revealAll === false) {
                    for (const el of document.querySelectorAll(SELECTOR)) el.__rpRevealed = false;
                }
                Object.assign(tab, patch);
                RP.filters.applyAll();
            },
            // A new page: "Show all here" was for the old one. Pause stays (it says "in this tab").
            newPage() {
                tab.revealAll = false;
            }
        },
        applyKey(key) {
            for (const el of document.querySelectorAll(`[data-rp-kind][data-rp-user="${CSS.escape(key)}"]:not(.rp-badge-host)`)) apply(el);
        },
        applyAll() {
            compile();
            for (const el of document.querySelectorAll(SELECTOR)) apply(el);
            changed(); // the dock updates even when nothing on the page is filtered
        },
        // Lookups are needed even with badges off when a filter uses the author's profile.
        needsAccounts() {
            if (!compiled) compile();
            return RP.store.on && !tab.paused && compiled.all.some((r) => r.account);
        },
        // Activity filters read cached activity, so inject.js loads it from storage.
        needsActivity() {
            if (!compiled) compile();
            return RP.store.on && compiled.all.some((r) => r.f.type === 'activity' && (r.f.revived || r.f.hides));
        },
        clear(el) {
            removeBar(el);
            el.removeAttribute('data-rp-filtered');
        }
    };

    // Flags can arrive in bursts (SnarkScan labels a whole thread at once): one pass for the lot.
    let flagTimer = 0;
    RP.store.onChange((what) => {
        // Tags matter too: a "Your tags" filter follows your tagging.
        if (what === 'blocking' || what === 'settings' || what === 'tags') RP.filters.applyAll();
        if (what === 'flags' && !flagTimer && compiled?.all.some((r) => r.f.type === 'flagged')) {
            flagTimer = setTimeout(() => {
                flagTimer = 0;
                RP.filters.applyAll();
            }, 150);
        }
    });
    // Anything compiled before the saved filters loaded (say the popup asked
    // early) was built from the defaults: drop it.
    RP.store.ready.then(() => {
        compiled = null;
    });
})();
