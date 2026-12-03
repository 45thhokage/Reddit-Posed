// Finds posts and comments, puts a badge next to each author, and applies the
// hidden-accounts list and blocking filters. Placement follows the Reddit
// Quick Block userscript:
//   new Reddit posts     <shreddit-post author>  -> after the author's hovercard
//   new Reddit comments  <shreddit-comment author> -> in this comment's own
//                         [slot="commentMeta"], after the author's hovercard
//   old Reddit           .thing.link / .thing.comment -> after this thing's own a.author
// Replies nest inside their parent, so every comment lookup is scoped to the
// comment itself and never picks up a reply's author.
(() => {
    'use strict';
    const RP = globalThis.RP;
    const isOld = location.hostname === 'old.reddit.com' || !!document.querySelector('body > #header #header-bottom-left');
    const MAX_ATTEMPTS = 12;

    let currentTheme = RP.theme(); // badges follow Reddit's light/dark mode
    const badges = new Map(); // key -> Set<host>
    const visible = new Map(); // key -> number of on-screen badges (or posts, with badges off)
    const requested = new Set(); // keys with an about.json request queued

    const settings = () => RP.store.settings;
    const badgesFor = (kind) => {
        const s = settings();
        return RP.store.on && s.badges && (kind === 'comment' ? s.badgesOnComments : s.badgesOnPosts);
    };

    // ---------- badge ----------

    function createBadge(name, { named = false } = {}) {
        const key = RP.key(name);
        const host = document.createElement('span');
        host.className = 'rp-badge-host';
        host.setAttribute('data-theme', currentTheme);
        host.dataset.rpUser = key;
        host.dataset.rpName = RP.cleanName(name);
        const shadow = host.attachShadow({ mode: 'open' });
        shadow.innerHTML = `<style>${RP.BADGE_CSS}</style><button type="button" class="main" aria-haspopup="dialog" aria-expanded="false">${
            named ? `<span class="name">u/${RP.esc(RP.cleanName(name))}</span>` : ''
        }<span class="ico"></span><span class="age"></span><span class="karma"></span><span class="flt"></span><span class="utags"></span><span class="fl"></span></button><button type="button" class="tc" hidden></button><button type="button" class="qb" hidden></button>`;
        const btn = shadow.querySelector('.main');
        const qb = shadow.querySelector('.qb');
        const tc = shadow.querySelector('.tc');

        // Reddit opens the post on any click inside it, and pops its own
        // profile card on hover. Keep all of that away from the badge.
        // Keys too: Reddit opens a focused post on Enter.
        for (const type of ['click', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'auxclick', 'dblclick', 'keydown', 'keyup', 'keypress']) {
            for (const el of [btn, qb, tc]) {
                el.addEventListener(type, (e) => {
                    e.stopPropagation();
                    if (type !== 'click') return;
                    e.preventDefault();
                    if (el === btn) RP.card.open(host, host.dataset.rpName);
                    else if (el === tc) RP.thread.jump(key, host);
                    else quickBlock(host);
                });
            }
        }
        host.addEventListener('mouseover', (e) => e.stopPropagation());
        // Hover-to-open (a setting). Mouse only: a tap is already a click.
        btn.addEventListener('pointerenter', (e) => {
            if (e.pointerType === 'mouse' && settings().hoverOpen) RP.card.hoverEnter(host, host.dataset.rpName);
        });
        btn.addEventListener('pointerleave', (e) => e.pointerType === 'mouse' && RP.card.hoverLeave());

        host.setExpanded = (v) => btn.setAttribute('aria-expanded', String(v));
        host.focusButton = () => btn.focus({ preventScroll: true });

        if (!badges.has(key)) badges.set(key, new Set());
        badges.get(key).add(host);
        paintBadge(host);
        io.observe(host);
        return host;
    }

    function paintBadge(host) {
        const btn = host.shadowRoot?.querySelector('.main');
        if (!btn) return;
        const st = settings();
        const key = host.dataset.rpUser;
        const name = host.dataset.rpName;
        const s = RP.api.peekStale(key);
        const hidden = RP.store.isHidden(key);
        let iconName = 'user';
        let text = '';
        let tone = '';
        let title = `u/${name}: open account card`;
        let karma = null;

        host.dataset.size = st.badgeSize || 'medium';
        host.dataset.bg = st.badgeBg === false ? 'off' : 'on';

        if (s?.status === 'ok') {
            iconName = 'cake';
            text = RP.ageShort(s.created);
            if (RP.ageDays(s.created) < st.newDays) tone = 'new';
            title = `u/${name}: account created ${RP.fmtDate(s.created)} (${text} old), ${RP.fmtNum(s.karma)} karma. Click for the card.`;
            karma = s.karma;
        } else if (s?.status === 'suspended') {
            iconName = 'alert';
            tone = 'gone';
            // Suspended accounts still have an age (see api.js enrichSuspended).
            text = s.created ? `${RP.ageShort(s.created)} · suspended` : 'suspended';
            title = s.created
                ? `u/${name} is suspended. Account created ${RP.fmtDate(s.created)} (${RP.ageShort(s.created)} old).`
                : `u/${name} is suspended`;
            karma = s.karma;
        } else if (s?.status === 'missing') {
            iconName = 'alert';
            text = 'gone';
            tone = 'gone';
            title = `u/${name} is deleted or shadowbanned`;
        }
        if (hidden) {
            iconName = 'eyeOff';
            title = `u/${name} is hidden by Reddit-Posed. Click to unhide.`;
            if (host.dataset.rpKind === 'comment') text = 'hidden';
        }

        btn.dataset.tone = tone;
        btn.dataset.hidden = String(hidden);
        const ico = btn.querySelector('.ico');
        // The cake and person icons are decoration; warnings always show.
        ico.hidden = !st.badgeIcon && (iconName === 'cake' || iconName === 'user') && !!text;
        if (ico.dataset.icon !== iconName) {
            ico.dataset.icon = iconName;
            ico.innerHTML = RP.icon(iconName, 12);
        }
        btn.querySelector('.age').textContent = text;

        const k = btn.querySelector('.karma');
        k.textContent = st.badgeKarma && Number.isFinite(karma) ? RP.fmtCompact(karma) : '';
        if (k.textContent) title += `\n${RP.fmtNum(karma)} karma`;

        // Flagged communities, painted first: a matching Flagged communities
        // filter colours the flag, and then the shield isn't needed.
        const flags = st.badgeFlags === false ? [] : RP.store.flagsOf(key);
        const flagColor = flags.length ? host.__rpFlagColor || '' : '';

        // A filter matched (highlight mode, or a hidden post you chose to show).
        const flt = btn.querySelector('.flt');
        const match = host.__rpMatch || '';
        const showMatch = !!match && RP.store.blocking.behavior.markBadges !== false && !(host.__rpMatchByFlag && flagColor);
        if (flt.dataset.on !== String(showMatch)) {
            flt.dataset.on = String(showMatch);
            flt.innerHTML = showMatch ? RP.icon('shield', 11) : '';
        }
        if (match) title += `\nMatches your filter: ${match}`;

        // Personal tags: first three, then "+n".
        const tags = st.badgeTags === false ? [] : RP.store.tagsOf(key);
        const tagSig = tags.join('|');
        const box = btn.querySelector('.utags');
        if (box.dataset.sig !== tagSig) {
            box.dataset.sig = tagSig;
            box.innerHTML = tags.slice(0, 3).map((t) => RP.tagChip(t)).join('') + (tags.length > 3 ? `<span class="ut" style="--h:210">+${tags.length - 3}</span>` : '');
        }
        if (tags.length) title += `\nYour tags: ${tags.join(', ')}`;

        // Flagged communities (card → Top communities): a flag and how many.
        const fl = btn.querySelector('.fl');
        if ((fl.dataset.color || '') !== flagColor) {
            fl.dataset.color = flagColor;
            fl.style.color = flagColor;
            fl.toggleAttribute('data-colored', !!flagColor);
        }
        const flagSig = flags.map((f) => f.sub).join('|');
        if (fl.dataset.sig !== flagSig) {
            fl.dataset.sig = flagSig;
            fl.innerHTML = flags.length ? `${RP.icon('flag', 10)}<span>${flags.length}</span>` : '';
        }
        if (flags.length) title += `\nFlagged in ${flags.map((f) => `r/${f.name}${f.n ? ` (≥${RP.fmtNum(f.n)})` : ''}`).join(', ')}`;

        // With hover-to-open the card is the tooltip; the browser's would sit on top of it.
        btn.title = st.hoverOpen ? '' : title;
        btn.setAttribute('aria-label', title);
        paintQuickBlock(host, s);
        paintThreadCount(host);
    }

    // "×3": comments by this account in the thread. Click jumps to the next one.
    function paintThreadCount(host) {
        const tc = host.shadowRoot?.querySelector('.tc');
        if (!tc) return;
        const n = settings().threadCount && RP.thread.isThread() ? RP.thread.countFor(host.dataset.rpUser) : 0;
        tc.hidden = n < 2;
        if (n < 2 || tc.dataset.n === String(n)) return;
        tc.dataset.n = String(n);
        tc.innerHTML = `${RP.icon('message', 11)}<span>${n}</span>`;
        tc.title = `${n} comments by u/${host.dataset.rpName} in this thread. Click to jump to the next one.`;
        tc.setAttribute('aria-label', tc.title);
    }

    // ---------- quick block (optional, like the Quick Block userscript) ----------

    const blockedKeys = new Set(); // blocked in this tab, cloud copies never say
    const blockingKeys = new Set(); // block request in flight, from any of the account's badges

    function paintQuickBlock(host, s = RP.api.peekStale(host.dataset.rpUser)) {
        const qb = host.shadowRoot?.querySelector('.qb');
        if (!qb) return;
        const key = host.dataset.rpUser;
        const name = host.dataset.rpName;
        qb.hidden = !settings().quickBlock || s?.status === 'missing';
        const st = blockedKeys.has(key) || s?.blocked ? 'done' : blockingKeys.has(key) ? 'busy' : host.__rpBlockError ? 'error' : '';
        if (qb.dataset.state === st && qb.childElementCount) return;
        qb.dataset.state = st;
        const label = { done: 'blocked', busy: 'blocking…', error: 'retry' }[st] || 'block';
        qb.innerHTML = `${RP.icon(st === 'done' ? 'check' : 'ban', 11)}<span>${label}</span>`;
        qb.title = st === 'done' ? `u/${name} is blocked` : st === 'error' ? host.__rpBlockError : `Block u/${name} on Reddit (one click, no confirmation)`;
        qb.setAttribute('aria-label', qb.title);
        qb.disabled = st === 'done' || st === 'busy';
    }

    async function quickBlock(host) {
        const key = host.dataset.rpUser;
        if (blockedKeys.has(key) || blockingKeys.has(key)) return;
        blockingKeys.add(key);
        host.__rpBlockError = null;
        paintAll(key);
        try {
            await RP.api.block(host.dataset.rpName);
            RP.inject.markBlocked(key);
        } catch (err) {
            host.__rpBlockError = err.message || 'Block failed.';
        }
        blockingKeys.delete(key);
        paintAll(key);
    }

    function paintAll(key) {
        const set = badges.get(key);
        if (!set) return;
        for (const host of set) {
            if (host.isConnected) paintBadge(host);
            else {
                set.delete(host);
                io.unobserve(host);
                // Unobserving skips the "left the screen" callback, so settle the count here.
                if (host.__rpVisible) visible.set(key, Math.max(0, (visible.get(key) || 0) - 1));
            }
        }
        if (!set.size) badges.delete(key);
    }

    RP.api.onSummary((key) => {
        paintAll(key);
        RP.filters.applyKey(key);
        RP.thread.schedule();
    });
    // A card fetched activity: activity filters may change.
    RP.api.onExtra((kind, key) => {
        if (kind !== 'activity') return;
        RP.filters.applyKey(key);
        RP.thread.schedule();
    });

    // Cached activity (from cards opened earlier) feeds the "revived" and
    // "hides activity" checks. Reading it is local, no request; once per account.
    const activityWarmed = new Set();
    function warmActivity(key) {
        if (activityWarmed.has(key)) return;
        if (!RP.filters.needsActivity()) return;
        activityWarmed.add(key);
        RP.api.cachedActivity(key).then((v) => {
            if (!v) return;
            RP.filters.applyKey(key);
            RP.thread.schedule();
        });
    }

    // ---------- lazy account loading ----------
    // Watches badges, or the posts themselves when their badges are off.

    const io = new IntersectionObserver(
        (entries) => {
            for (const { target, isIntersecting } of entries) {
                const key = target.dataset.rpUser;
                const was = target.__rpVisible === true;
                if (isIntersecting === was) continue;
                target.__rpVisible = isIntersecting;
                visible.set(key, Math.max(0, (visible.get(key) || 0) + (isIntersecting ? 1 : -1)));
                if (isIntersecting) want(key, target.dataset.rpName);
            }
        },
        { rootMargin: '300px 0px' }
    );

    function lookupsWanted() {
        const s = settings();
        return RP.store.on && ((s.autoAge && s.badges) || RP.filters.needsAccounts());
    }

    function want(key, name) {
        if (!lookupsWanted()) return;
        if (RP.api.peek(key) || requested.has(key)) return;
        requested.add(key);
        RP.api
            .getAbout(name, { shouldRun: () => (visible.get(key) || 0) > 0 })
            .catch(() => null)
            .finally(() => requested.delete(key));
    }

    function requestVisible() {
        const names = new Map();
        for (const el of document.querySelectorAll('[data-rp-user]')) {
            if (el.__rpVisible) names.set(el.dataset.rpUser, el.dataset.rpName);
        }
        for (const [key, name] of names) want(key, name);
    }

    // ---------- marking elements ----------

    // IDs and time from the page, used for suspended accounts (see api.js).
    function metaOf(el, kind) {
        const get = (...names) => {
            for (const n of names) {
                const v = el.getAttribute(n);
                if (v) return v;
            }
            return '';
        };
        const authorId = get('author-id', 'data-author-fullname');
        const thing = get('data-fullname', 'thingid', 'id', 'post-id');
        let ts = 0;
        if (isOld) {
            ts = Number(get('data-timestamp')) / 1000 || Date.parse(el.querySelector(':scope > .entry .tagline time[datetime]')?.getAttribute('datetime') || '') / 1000;
        } else if (kind === 'post') {
            ts = Date.parse(get('created-timestamp')) / 1000;
        } else {
            const own = [...el.querySelectorAll('faceplate-timeago[ts], time[datetime]')].find((n) => n.closest('shreddit-comment') === el);
            ts = Date.parse(own?.getAttribute('ts') || own?.getAttribute('datetime') || get('created')) / 1000;
        }
        return {
            authorId: /^t2_[a-z0-9]+$/i.test(authorId) ? authorId.toLowerCase() : null,
            thing: /^t[13]_[a-z0-9]+$/i.test(thing) ? thing.toLowerCase() : null,
            ts: Number.isFinite(ts) && ts > 0 ? ts : 0
        };
    }

    function applyHiddenTo(el) {
        if (RP.store.isHidden(el.dataset.rpUser)) el.setAttribute('data-rp-hidden', '');
        else el.removeAttribute('data-rp-hidden');
    }

    function insertAfter(ref, badge, kind) {
        badge.dataset.rpKind = kind;
        ref.insertAdjacentElement('afterend', badge);
        paintBadge(badge);
    }

    // Marks an element done, remembers its badge (so a later pass can tell if
    // Reddit re-rendered the header and threw it away) and runs the filters.
    function finish(el, name, kind, badge) {
        const key = RP.key(name);
        el.setAttribute('data-rp', '1');
        el.__rpBadge = badge || null;
        el.dataset.rpUser = key;
        el.dataset.rpName = RP.cleanName(name);
        el.dataset.rpKind = kind;
        el.dataset.rpSub = subOf(el);
        el.__rpMeta = metaOf(el, kind);
        if (badge) badge.dataset.rpSub = el.dataset.rpSub;
        else io.observe(el); // no badge to watch: watch the post itself
        applyHiddenTo(el);
        RP.filters.apply(el);
        warmActivity(key);
        RP.seen.note(el);
        if (!RP.api.peek(key)) {
            RP.api.cached(key).then((hit) => {
                if (!hit) return;
                paintAll(key);
                RP.filters.applyKey(key);
                RP.thread.schedule();
            });
        }
    }

    // The community a post or comment belongs to, without "r/", as written.
    // Posts carry it as an attribute (new Reddit) or data-subreddit (old Reddit);
    // new-Reddit comments don't, but they only appear on /r/<sub>/comments/ pages.
    function subOf(el) {
        const raw =
            el.getAttribute('subreddit-prefixed-name') ||
            el.getAttribute('subreddit-name') ||
            el.getAttribute('data-subreddit') ||
            (location.pathname.match(/^\/r\/([^/]+)/) || [])[1] ||
            '';
        return raw.replace(/^r\//i, '');
    }

    const MAX_REVIVES = 5; // don't fight a component that keeps re-rendering

    function reviveLostBadges() {
        for (const el of document.querySelectorAll('[data-rp="1"]')) {
            if (!el.__rpBadge || el.__rpBadge.isConnected) continue;
            el.__rpRevives = (el.__rpRevives || 0) + 1;
            if (el.__rpRevives > MAX_REVIVES) {
                el.setAttribute('data-rp', 'none');
                continue;
            }
            el.removeAttribute('data-rp');
            el.removeAttribute('data-rp-tries');
        }
    }

    const userFromHref = (a) => {
        const m = (a.getAttribute('href') || '').match(/^(?:https?:\/\/[^/]+)?\/(?:u|user)\/([^/?#]+)/i);
        return m ? decodeURIComponent(m[1]) : null;
    };

    // Gives up on an element after a few passes so we don't retry it forever.
    function giveUp(el) {
        const n = Number(el.dataset.rpTries || 0) + 1;
        el.dataset.rpTries = String(n);
        if (n >= MAX_ATTEMPTS) el.setAttribute('data-rp', 'none');
    }

    // ---------- new Reddit ----------

    function scanNewPosts() {
        for (const post of document.querySelectorAll('shreddit-post:not([data-rp]), shreddit-ad-post:not([data-rp])')) {
            const name = post.getAttribute('author');
            if (!RP.isRealUser(name)) {
                post.setAttribute('data-rp', 'none');
                continue;
            }
            if (!badgesFor('post')) {
                finish(post, name, 'post', null);
                continue;
            }
            const key = RP.key(name);
            const own = (el) => el.closest('shreddit-post, shreddit-ad-post') === post && !el.closest('[slot="text-body"], shreddit-comment');
            const links = [...post.querySelectorAll('a[href*="/user/"], a[href*="/u/"]')].filter(
                (a) => own(a) && RP.key(userFromHref(a) || '') === key
            );
            const link =
                links.find((a) => RP.key(a.textContent.trim()) === key) || links.find((a) => a.textContent.trim()) || null;

            let placed = null;
            if (link) {
                const hc = link.closest('faceplate-hovercard');
                const ref = hc && post.contains(hc) ? hc : link;
                placed = createBadge(name);
                insertAfter(ref, placed, 'post');
            } else {
                // Feeds like Home show the community instead of the author.
                // Add a named badge at the end of the credit bar.
                const bar = [...post.querySelectorAll('[slot="credit-bar"]')].find(own);
                if (bar) {
                    placed = createBadge(name, { named: true });
                    placed.dataset.rpKind = 'post';
                    bar.appendChild(placed);
                    paintBadge(placed);
                }
            }
            if (placed) finish(post, name, 'post', placed);
            else {
                giveUp(post);
                // Still filter it, even if the header never shows up.
                if (post.getAttribute('data-rp') === 'none') finish(post, name, 'post', null);
            }
        }
    }

    function scanNewComments() {
        for (const comment of document.querySelectorAll('shreddit-comment:not([data-rp])')) {
            const name = comment.getAttribute('author');
            if (!RP.isRealUser(name)) {
                comment.setAttribute('data-rp', 'none');
                continue;
            }
            if (!badgesFor('comment')) {
                finish(comment, name, 'comment', null);
                continue;
            }
            const key = RP.key(name);
            const isOwn = (el) => el.closest('shreddit-comment') === comment;
            const meta = [...comment.querySelectorAll('[slot="commentMeta"]')].find(isOwn);
            const authorLink = [...(meta || comment).querySelectorAll('a[href*="/user/"], a[href*="/u/"]')].find(
                (a) => isOwn(a) && !a.closest('[slot="commentAvatar"]') && RP.key(a.textContent.trim()) === key
            );

            if (!authorLink && !meta) {
                giveUp(comment); // header not rendered yet; retry next pass
                continue;
            }
            const badge = createBadge(name);
            if (authorLink) {
                // After the hovercard wrapper so hovering the badge doesn't open
                // Reddit's own profile popup.
                const hc = authorLink.closest('faceplate-hovercard');
                const ref = hc && isOwn(hc) && (!meta || meta.contains(hc)) ? hc : authorLink;
                insertAfter(ref, badge, 'comment');
            } else {
                badge.dataset.rpKind = 'comment';
                meta.appendChild(badge);
                paintBadge(badge);
            }
            finish(comment, name, 'comment', badge);
        }
    }

    // ---------- profile pages: a badge for the profile's owner ----------
    // Their comments on their own profile carry no author link, so without
    // this a profile can have no badge at all, and so no card to tag them from.

    let profileBadge = null;

    function scanProfile() {
        const m = location.pathname.match(/^\/(?:u|user)\/([^/?#]+)/i);
        const name = m ? decodeURIComponent(m[1]) : '';
        if (!m || !RP.isRealUser(name) || !RP.store.on || !settings().badges) {
            if (profileBadge?.isConnected) profileBadge.remove();
            profileBadge = null;
            return;
        }
        const key = RP.key(name);
        if (profileBadge?.isConnected && profileBadge.dataset.rpUser === key) return;
        profileBadge?.remove();
        profileBadge = null;
        // New Reddit: the display name in the header. Old Reddit: the sidebar title.
        const heading = isOld
            ? document.querySelector('.side .titlebox h1')
            : document.querySelector('h1[data-testid="profile-display-name"]') || document.querySelector('[data-testid="profile-main"] h1');
        if (!heading) return;
        const badge = createBadge(name);
        badge.dataset.rpKind = 'profile';
        badge.dataset.rpSub = '';
        badge.classList.add('rp-profile-badge');
        heading.insertAdjacentElement('afterend', badge);
        paintBadge(badge);
        profileBadge = badge;
        if (!RP.api.peek(key)) {
            RP.api.cached(key).then((hit) => hit && paintAll(key));
        }
    }

    // ---------- old Reddit ----------

    function scanOld() {
        for (const thing of document.querySelectorAll('.thing.link:not([data-rp]), .thing.comment:not([data-rp])')) {
            const kind = thing.classList.contains('comment') ? 'comment' : 'post';
            const authorLink = thing.querySelector(':scope > .entry .tagline a.author');
            const name = thing.getAttribute('data-author') || authorLink?.textContent.trim();
            if (!authorLink || !RP.isRealUser(name)) {
                thing.setAttribute('data-rp', 'none');
                continue;
            }
            let badge = null;
            if (badgesFor(kind)) {
                badge = createBadge(name);
                insertAfter(authorLink, badge, kind);
            }
            finish(thing, name, kind, badge);
        }
    }

    // ---------- main loop ----------

    let lastHref = location.href;
    let scanTimer = 0;

    function scan() {
        scanTimer = 0;
        if (location.href !== lastHref) {
            lastHref = location.href;
            RP.seen.pageChanged();
            RP.card.close();
            RP.filters.tab.newPage();
            RP.filters.applyAll(); // page-dependent rules (profile pages, the opened post)
        }
        if (!RP.store.on) return RP.thread.schedule(0); // clears comment counts
        const theme = RP.theme();
        if (theme !== currentTheme) {
            currentTheme = theme;
            for (const host of document.querySelectorAll('.rp-badge-host, .rp-filter-bar')) host.setAttribute('data-theme', theme);
            RP.card.setTheme(theme); // an open card
            RP.dock?.render();
        }
        try {
            reviveLostBadges();
            if (isOld) scanOld();
            else {
                scanNewPosts();
                scanNewComments();
            }
            scanProfile();
        } catch (err) {
            console.error('[Reddit-Posed] scan failed', err);
        }
        try {
            RP.snark.scan();
        } catch (err) {
            console.error('[Reddit-Posed] SnarkScan labels', err);
        }
        RP.thread.schedule();
    }

    function scheduleScan(delay = 200) {
        if (!scanTimer) scanTimer = setTimeout(scan, delay);
    }

    // Takes everything off the page, e.g. when the extension or a kind of
    // badge is switched off. The next scan puts back what's still wanted.
    function resetAll() {
        RP.card.close();
        for (const host of document.querySelectorAll('.rp-badge-host')) {
            io.unobserve(host);
            host.remove();
        }
        for (const el of document.querySelectorAll('[data-rp]')) {
            io.unobserve(el);
            RP.filters.clear(el);
            el.removeAttribute('data-rp');
            el.removeAttribute('data-rp-tries');
            el.removeAttribute('data-rp-hidden');
            el.__rpBadge = null;
            el.__rpVisible = false;
            el.__rpRevives = 0;
        }
        badges.clear();
        visible.clear();
        profileBadge = null;
    }

    function applySettings() {
        const root = document.documentElement;
        root.dataset.rpBadges = RP.store.on && settings().badges ? 'on' : 'off';
        // Accent colour: custom properties inherit into every shadow root (styles.js TOKENS).
        const A = globalThis.RP_DEFAULTS.ACCENTS;
        const a = A[settings().accent] || A.teal;
        root.style.setProperty('--rp-user-accent-dark', a.dark);
        root.style.setProperty('--rp-user-accent-light', a.light);
        root.style.setProperty('--rp-user-ink-dark', a.inkDark);
    }

    function reapplyHidden() {
        for (const el of document.querySelectorAll('[data-rp-kind][data-rp-user]:not(.rp-badge-host)')) applyHiddenTo(el);
        for (const key of badges.keys()) paintAll(key);
    }

    RP.inject = {
        // Fade a blocked account's posts and comments (their replies fade with them).
        markBlocked(key) {
            blockedKeys.add(key);
            for (const el of document.querySelectorAll(`[data-rp-kind][data-rp-user="${CSS.escape(key)}"]:not(.rp-badge-host)`)) {
                el.style.transition = 'opacity .3s';
                el.style.opacity = '0.3';
            }
            paintAll(key);
        },
        paint: paintBadge,
        paintKey: paintAll,
        /** Author ID, post/comment IDs and the newest timestamp on this page for an account. */
        hintsFor(key) {
            let authorId = null;
            let latest = 0;
            const things = [];
            for (const el of document.querySelectorAll(`[data-rp-kind][data-rp-user="${CSS.escape(key)}"]:not(.rp-badge-host)`)) {
                const m = el.__rpMeta || (el.__rpMeta = metaOf(el, el.dataset.rpKind));
                if (m.authorId && !authorId) authorId = m.authorId;
                if (m.thing && things.length < 5 && !things.includes(m.thing)) things.push(m.thing);
                if (m.ts > latest) latest = m.ts;
            }
            return { authorId, things, latestTs: latest ? latest * 1000 : 0 };
        }
    };

    // Settings that change which badges exist need a fresh pass; the rest repaint.
    const layoutSig = () => {
        const s = settings();
        return [RP.store.on, s.badges, s.badgesOnPosts, s.badgesOnComments].join();
    };
    let lastLayout = '';
    let flagPaint = 0;

    RP.store.ready.then(() => {
        lastLayout = layoutSig();
        applySettings();
        scan();
        new MutationObserver(() => scheduleScan()).observe(document.documentElement, { childList: true, subtree: true });
        setInterval(scan, 1500); // catches lazily rendered comment headers
    });

    RP.store.onChange((what) => {
        applySettings();
        if (what === 'hidden') reapplyHidden();
        if (what === 'tags') for (const key of badges.keys()) paintAll(key);
        if (what === 'flags' && !flagPaint) {
            // SnarkScan can flag a whole thread at once: repaint once for the lot.
            flagPaint = setTimeout(() => {
                flagPaint = 0;
                for (const key of badges.keys()) paintAll(key);
            }, 150);
        }
        if (what === 'blocking' || what === 'settings') {
            // A new activity filter may need cached activity.
            for (const el of document.querySelectorAll('[data-rp-kind][data-rp-user]:not(.rp-badge-host)')) warmActivity(el.dataset.rpUser);
        }
        if (what === 'blocking') {
            for (const key of badges.keys()) paintAll(key);
            requestVisible(); // a new account filter may need lookups
        }
        if (what === 'settings') {
            const sig = layoutSig();
            if (sig !== lastLayout) {
                lastLayout = sig;
                resetAll();
            }
            reapplyHidden();
            scheduleScan(0);
            requestVisible();
        }
    });
})();
