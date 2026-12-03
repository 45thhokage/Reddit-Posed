// Shared helpers. Content scripts listed in the manifest share one isolated
// world, so every module hangs off a single RP namespace.
(() => {
    'use strict';
    const RP = (globalThis.RP = globalThis.RP || {});

    // Lucide icons (ISC licence, see third-party/LUCIDE-LICENSE.txt).
    const ICONS = {
        x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
        external: '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
        copy: '<rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
        download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/>',
        eyeOff: '<path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" x2="22" y1="2" y2="22"/>',
        eye: '<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
        ban: '<circle cx="12" cy="12" r="10"/><path d="m4.9 4.9 14.2 14.2"/>',
        check: '<path d="M20 6 9 17l-5-5"/>',
        cake: '<path d="M20 21v-8a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8"/><path d="M4 16s.5-1 2-1 2.5 2 4 2 2.5-2 4-2 2.5 2 4 2 2-1 2-1"/><path d="M2 21h20"/><path d="M7 8v3"/><path d="M12 8v3"/><path d="M17 8v3"/><path d="M7 4h.01"/><path d="M12 4h.01"/><path d="M17 4h.01"/>',
        user: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="10" r="3"/><path d="M7 20.662V19a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v1.662"/>',
        alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
        loader: '<path d="M21 12a9 9 0 1 1-6.219-8.56"/>',
        flag: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" x2="4" y1="22" y2="15"/>',
        bookmark: '<path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/>',
        tag: '<path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"/><circle cx="7.5" cy="7.5" r=".5" fill="currentColor"/>',
        shield: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/>',
        hash: '<line x1="4" x2="20" y1="9" y2="9"/><line x1="4" x2="20" y1="15" y2="15"/><line x1="10" x2="8" y1="3" y2="21"/><line x1="16" x2="14" y1="3" y2="21"/>',
        search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
        history: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>',
        message: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
        users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
        refresh: '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>'
    };

    RP.icon = (name, size = 18, extraClass = '') =>
        `<svg class="${extraClass}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${ICONS[name] || ''}</svg>`;

    const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    RP.esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

    RP.sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

    // "u/Name", "/user/Name/", "Name" -> "Name"
    RP.cleanName = (raw) => String(raw || '').trim().replace(/^\/?(?:u|user)\//i, '').replace(/\/.*$/, '');
    RP.key = (name) => RP.cleanName(name).toLowerCase();
    RP.isRealUser = (name) => {
        const n = RP.cleanName(name);
        return !!n && n !== '[deleted]' && n !== '[removed]' && /^[\w-]{1,32}$/.test(n);
    };

    const nf = new Intl.NumberFormat('en-US');
    const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
    RP.fmtNum = (n) => {
        if (n == null || !Number.isFinite(Number(n))) return '—';
        const v = Number(n);
        return Math.abs(v) >= 10_000_000 ? compact.format(v) : nf.format(v);
    };

    // "1 comment", "2 comments"
    RP.plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

    // Short counts for chips: 1.2M, 48K, 312.
    RP.fmtCompact = (n) => (Number.isFinite(Number(n)) ? compact.format(Number(n)) : '');

    const df = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    RP.fmtDate = (sec) => (sec ? df.format(new Date(sec * 1000)) : '—');

    // Compact age used on badges and next to dates: 18y, 7mo, 3w, 5d, 9h.
    RP.ageShort = (sec) => {
        if (!sec) return '';
        const s = Math.max(0, Date.now() / 1000 - sec);
        const d = s / 86400;
        if (d >= 365) return `${Math.floor(d / 365.25)}y`;
        if (d >= 30) return `${Math.floor(d / 30.44)}mo`;
        if (d >= 7) return `${Math.floor(d / 7)}w`;
        if (d >= 1) return `${Math.floor(d)}d`;
        const h = s / 3600;
        return h >= 1 ? `${Math.floor(h)}h` : `${Math.max(1, Math.floor(s / 60))}m`;
    };

    // Calendar-accurate long form for the card: "18 years, 4 months", "3 weeks, 2 days".
    RP.ageLong = (sec) => {
        if (!sec) return '—';
        const start = new Date(sec * 1000);
        const now = new Date();
        const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
        let months = (now.getFullYear() - start.getFullYear()) * 12 + now.getMonth() - start.getMonth();
        if (now.getDate() < start.getDate()) months--;
        if (months >= 1) {
            const years = Math.floor(months / 12);
            const rest = months % 12;
            if (!years) return plural(rest, 'month');
            return rest ? `${plural(years, 'year')}, ${plural(rest, 'month')}` : plural(years, 'year');
        }
        const days = Math.floor((now - start) / 86400000);
        if (days >= 7) return plural(Math.floor(days / 7), 'week') + (days % 7 ? `, ${plural(days % 7, 'day')}` : '');
        if (days >= 1) return plural(days, 'day');
        const hours = Math.floor((now - start) / 3600000);
        return hours >= 1 ? plural(hours, 'hour') : 'Under an hour';
    };

    RP.relTime = (sec) => {
        if (!sec) return '—';
        const s = Date.now() / 1000 - sec;
        if (s < 60) return 'just now';
        return `${RP.ageShort(sec)} ago`;
    };

    // Personal tags: tidy one up, or return '' if nothing is left.
    RP.cleanTag = (raw) => String(raw || '').replace(/[\s,]+/g, ' ').trim().slice(0, 32).trim();
    // Same tag, same colour, everywhere.
    RP.tagHue = (tag) => {
        let h = 0;
        for (const ch of String(tag).toLowerCase()) h = (h * 31 + ch.codePointAt(0)) >>> 0;
        return h % 360;
    };
    // Flagged communities of one account (rpFlags[key]), most active first:
    // [{ sub (lowercase), name, n (SnarkScan's count or null), src: 'snark' | 'you', at }].
    // An account's flagged communities: the order you dragged them into
    // first (the main one leads), then biggest count, then by name.
    RP.flagList = (entry) => {
        const order = Array.isArray(entry?.order) ? entry.order.map((s) => String(s).toLowerCase()) : [];
        const rank = (s) => {
            const i = order.indexOf(s);
            return i < 0 ? order.length : i;
        };
        return Object.entries(entry?.subs || {})
            .filter(([k, v]) => v && typeof v === 'object' && /^[A-Za-z0-9_]{2,21}$/.test(k))
            .map(([k, v]) => ({
                sub: k.toLowerCase(),
                name: /^[A-Za-z0-9_]{2,21}$/.test(String(v.name || '')) ? v.name : k,
                n: Number.isFinite(v.n) ? v.n : null,
                src: v.src === 'snark' ? 'snark' : 'you',
                at: Number(v.at) || 0
            }))
            .sort((a, b) => rank(a.sub) - rank(b.sub) || (b.n ?? -1) - (a.n ?? -1) || a.sub.localeCompare(b.sub));
    };

    // Drag an account's flagged communities into a new order (the card and
    // Settings → Your Tags), or move the focused one with Alt+Left/Right.
    // Items carry data-flag-sub and draggable="true" and sit in one parent;
    // onOrder(parent, subs, moved) gets that parent's subs in their new order.
    RP.flagDrag = (root, onOrder) => {
        const ITEM = '[data-flag-sub][draggable="true"]';
        const at = (e) => {
            const t = e.target;
            return (t?.nodeType === 3 ? t.parentElement : t)?.closest?.(ITEM) || null;
        };
        const subsIn = (parent) => [...parent.children].filter((n) => n.matches(ITEM)).map((n) => n.dataset.flagSub);
        const clear = () => {
            for (const n of root.querySelectorAll('[data-drop]')) n.removeAttribute('data-drop');
        };
        // Moves the chips on screen at once (they sit side by side), keeping
        // focus on the one you're moving; the saved order redraws them after.
        const place = (parent, list, moved) => {
            const items = [...parent.children].filter((n) => n.matches(ITEM));
            const by = new Map(items.map((n) => [n.dataset.flagSub, n]));
            const after = items[items.length - 1].nextSibling;
            const active = root.getRootNode().activeElement;
            for (const sub of list) if (by.has(sub)) parent.insertBefore(by.get(sub), after);
            if (active && parent.contains(active)) active.focus({ preventScroll: true });
            onOrder(parent, list, moved);
        };
        let dragged = null;
        root.addEventListener('dragstart', (e) => {
            const it = at(e);
            if (!it) return;
            dragged = it;
            it.classList.add('dragging');
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', `r/${it.dataset.flagSub}`);
        });
        root.addEventListener('dragover', (e) => {
            const it = dragged && at(e);
            if (!it || it.parentElement !== dragged.parentElement) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            const r = it.getBoundingClientRect();
            const side = it === dragged ? '' : e.clientX < r.left + r.width / 2 ? 'before' : 'after';
            if ((it.dataset.drop || '') !== side) {
                clear();
                if (side) it.dataset.drop = side;
            }
        });
        root.addEventListener('drop', (e) => {
            const it = dragged && at(e);
            if (!it || it.parentElement !== dragged.parentElement) return;
            e.preventDefault();
            const side = it.dataset.drop;
            const moved = dragged.dataset.flagSub;
            clear();
            if (!side) return;
            const list = subsIn(it.parentElement).filter((s) => s !== moved);
            list.splice(list.indexOf(it.dataset.flagSub) + (side === 'after' ? 1 : 0), 0, moved);
            place(it.parentElement, list, moved);
        });
        root.addEventListener('dragend', () => {
            dragged?.classList.remove('dragging');
            dragged = null;
            clear();
        });
        root.addEventListener('keydown', (e) => {
            if (!e.altKey || e.ctrlKey || e.metaKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
            const it = at(e);
            if (!it) return;
            const list = subsIn(it.parentElement);
            const i = list.indexOf(it.dataset.flagSub);
            const j = i + (e.key === 'ArrowLeft' ? -1 : 1);
            e.preventDefault(); // Alt+Left would otherwise go back a page
            if (j < 0 || j >= list.length) return;
            [list[i], list[j]] = [list[j], list[i]];
            place(it.parentElement, list, it.dataset.flagSub);
        });
    };

    RP.tagChip = (tag, extra = '') =>
        `<span class="ut" style="--h:${RP.tagHue(tag)}" title="${RP.esc(tag)}"><span class="ut-t">${RP.esc(tag)}</span>${extra}</span>`;

    RP.ageDays = (sec) => (sec ? (Date.now() / 1000 - sec) / 86400 : Infinity);

    // Light/dark detection that works on new Reddit, old Reddit and RES night mode.
    RP.theme = () => {
        const html = document.documentElement;
        if (html.classList.contains('theme-dark')) return 'dark';
        if (html.classList.contains('theme-light')) return 'light';
        for (const el of [document.body, html]) {
            if (!el) continue;
            const m = getComputedStyle(el).backgroundColor.match(/rgba?\(([^)]+)\)/);
            if (!m) continue;
            const [r, g, b, a = 1] = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
            if (a === 0) continue;
            const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
            return lum < 0.5 ? 'dark' : 'light';
        }
        return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    };

    RP.sendMessage = (msg) =>
        new Promise((resolve) => {
            try {
                chrome.runtime.sendMessage(msg, (res) => {
                    void chrome.runtime.lastError;
                    resolve(res);
                });
            } catch {
                resolve(undefined); // extension reloaded underneath the page
            }
        });

    /**
     * Account signals from the profile (about.json) and, when known, recent
     * activity (overview.json, fetched when you open a card).
     *   oldLow:  old account with little karma (profile only, always free)
     *   hides:   no public posts or comments despite karma: hidden from the
     *            profile (Reddit allows this since 2025) or deleted
     *   revived: a long silence that ended recently: { days, end, after }
     * `opt` overrides the old/low thresholds (filters have their own).
     */
    RP.signals = (a, act, opt = {}) => {
        const S = globalThis.RP_DEFAULTS.SIGNALS;
        const out = { oldLow: false, hides: false, revived: null };
        if (a?.status !== 'ok') return out;
        const years = opt.oldYears ?? S.oldYears;
        const maxKarma = opt.oldMaxKarma ?? S.oldMaxKarma;
        out.oldLow = !!a.created && RP.ageDays(a.created) >= years * 365 && Number.isFinite(a.karma) && a.karma < maxKarma;
        if (act?.status === 'empty' && (a.karma || 0) >= S.hidesMinKarma) out.hides = true;
        if (act?.status === 'ok') {
            let gap = act.gap?.days ? { ...act.gap } : null;
            // Their whole public history fits in one page: the time from
            // sign-up to the first post or comment is a silence too.
            if (act.complete && a.created && act.oldest) {
                const days = (act.oldest - a.created) / 86400;
                if (!gap || days > gap.days) gap = { days, end: act.oldest, after: act.total };
            }
            if (gap && gap.days >= S.reviveGapDays && Date.now() / 1000 - gap.end <= S.reviveRecentDays * 86400) out.revived = gap;
        }
        return out;
    };

    // "6 years", "14 months", "40 days": for silences.
    RP.spanText = (days) => {
        const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
        if (days >= 730) return plural(Math.floor(days / 365.25 + 0.05), 'year');
        if (days >= 60) return plural(Math.floor(days / 30.44 + 0.1), 'month');
        return plural(Math.max(1, Math.floor(days)), 'day');
    };

    // Console logs only with Debug Mode on (Settings → General).
    RP.log = (...args) => {
        if (RP.store?.settings?.debug) console.debug('[Reddit-Posed]', ...args);
    };

    // Usage counters for Settings → Statistics. Batched, and merged by the
    // service worker so tabs writing at the same time don't lose counts.
    const pendingStats = {};
    let statsTimer = 0;
    RP.stat = (field, n = 1) => {
        if (!n) return;
        pendingStats[field] = (pendingStats[field] || 0) + n;
        if (!statsTimer) {
            statsTimer = setTimeout(() => {
                statsTimer = 0;
                const deltas = { ...pendingStats };
                for (const k of Object.keys(pendingStats)) delete pendingStats[k];
                RP.sendMessage({ type: 'rp:stats', deltas });
            }, 4000);
        }
    };
})();
