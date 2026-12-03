// The account card: one shared popover, opened from a badge.
(() => {
    'use strict';
    const RP = globalThis.RP;
    const { esc, icon } = RP;
    const ORIGIN = location.origin;
    // Data older than this gets an "old" hint; the Update button refreshes it.
    const STALE_MS = globalThis.RP_DEFAULTS.CACHE.staleAfterMs;

    let host = null; // shadow host appended to <html>
    let root = null;
    let cardEl = null;
    let anchor = null; // badge host the card belongs to
    let state = null;
    let rafPending = false;
    let session = 0; // bumps on every open so late responses for an old card are ignored

    function tagsFor(s) {
        const a = s.about;
        if (a?.status === 'suspended') {
            const tags = [{ label: 'Suspended', tone: 'danger' }];
            if (a.created && RP.ageDays(a.created) < RP.store.settings.newDays) tags.push({ label: 'New account', tone: 'alert' });
            if (a.blocked) tags.push({ label: 'Blocked', tone: 'muted' });
            return tags;
        }
        if (!a || a.status !== 'ok') return [];
        const tags = [];
        if (a.employee) tags.push({ label: 'Admin', tone: 'admin' });
        if (a.premium) tags.push({ label: 'Premium', tone: 'premium' });
        if (a.mod) tags.push(modTag(s));
        if (RP.ageDays(a.created) < RP.store.settings.newDays) tags.push({ label: 'New account', tone: 'alert' });
        if (a.karma < 0) tags.push({ label: 'Negative karma', tone: 'danger' });
        const sig = RP.signals(a, s.activity);
        if (sig.revived) {
            tags.push({
                label: 'Revived',
                tone: 'alert',
                title: `Silent for ${RP.spanText(sig.revived.days)}, then active again from ${RP.fmtDate(sig.revived.end)}`
            });
        }
        if (sig.hides) tags.push({ label: 'Hides activity', tone: 'danger-light', title: `No public posts or comments despite ${RP.fmtNum(a.karma)} karma: hidden from the profile, or deleted` });
        if (sig.oldLow && !sig.revived) tags.push({ label: 'Old, low karma', tone: 'muted', title: `${RP.ageLong(a.created)} old with ${RP.fmtNum(a.karma)} karma` });
        if (a.nsfw) tags.push({ label: 'NSFW profile', tone: 'danger' });
        if (a.blocked) tags.push({ label: 'Blocked', tone: 'muted' });
        return tags;
    }

    // Reddit's is_mod means "moderates at least one community", not this one.
    // Once the list is in, say which: "Mod of r/LosAngeles" only when it's true.
    function modTag(s) {
        const m = s.mods;
        if (!m || m.status !== 'ok') return { label: 'Moderator', tone: 'muted', title: 'Moderates at least one community' };
        const here = s.sub && m.list.find((c) => c.sub === s.sub);
        if (here) return { label: `Mod of ${here.name}`, tone: 'accent', title: `Moderates ${here.name}, where this was posted` };
        const n = m.list.length;
        if (!n) return { label: 'Mod (communities not public)', tone: 'muted', title: 'Moderates at least one community, but Reddit does not list which. Nothing to do with this one.' };
        const where = s.sub ? `, but not r/${s.subName || s.sub}` : '';
        return { label: `Mod of ${n} ${n === 1 ? 'community' : 'communities'}`, tone: 'muted', title: `Moderates ${m.list.map((c) => c.name).join(', ')}${where}` };
    }

    function ensureHost() {
        if (host?.isConnected) return;
        host = document.createElement('div');
        host.id = 'reddit-posed-card';
        root = host.attachShadow({ mode: 'open' });
        root.innerHTML = `<style>${RP.CARD_CSS}</style><div class="card" role="dialog" aria-modal="false" tabindex="-1"></div>`;
        cardEl = root.querySelector('.card');
        cardEl.addEventListener('click', onCardClick);
        cardEl.addEventListener('keydown', onTagKey);
        cardEl.addEventListener('input', onTagInput);
        cardEl.addEventListener('focusin', () => {
            if (state) state.pinned = true;
            paintSuggest();
        });
        cardEl.addEventListener('focusout', () => setTimeout(paintSuggest, 0));
        cardEl.addEventListener('pointerdown', () => state && (state.pinned = true));
        // Clicking a suggestion or a tag's × shouldn't pull focus out of the tag box.
        cardEl.addEventListener('mousedown', (e) => {
            if (e.target.closest('.tag-suggest .ut, .mytags button, .chip button')) e.preventDefault();
        });
        // Drag flagged communities (or Alt+Left/Right) to reorder; the first is the main one.
        RP.flagDrag(cardEl, (parent, subs) => {
            if (state) RP.store.orderFlags(state.about?.name || state.name, subs);
        });
        cardEl.addEventListener('pointerenter', () => clearTimeout(hoverCloseTimer));
        cardEl.addEventListener('pointerleave', (e) => e.pointerType === 'mouse' && scheduleHoverClose());
        // Keep Reddit's own listeners (post navigation, hovercards, keyboard shortcuts) out of the card.
        for (const type of ['click', 'mousedown', 'pointerdown', 'mouseup', 'keydown', 'keyup', 'keypress']) {
            cardEl.addEventListener(type, (e) => {
                if (type === 'keydown' && e.key === 'Escape') return;
                e.stopPropagation();
            });
        }
        document.documentElement.appendChild(host);
    }

    // ---------- rendering ----------

    const stat = (label, value) => `<div class="stat"><b title="${esc(RP.fmtNum(value))}">${esc(RP.fmtNum(value))}</b><span>${esc(label)}</span></div>`;
    const row = (label, valueHtml, title = '') =>
        `<div class="row"><span class="label">${esc(label)}</span><span class="value"${title ? ` title="${esc(title)}"` : ''}>${valueHtml}</span></div>`;
    const sk = (w = 90) => `<span class="skeleton sk-line" style="width:${w}px"></span>`;

    function avatarHtml(a, name) {
        if (a?.icon) return `<img class="avatar" src="${esc(a.icon)}" alt="" referrerpolicy="no-referrer">`;
        if (!a) return '<div class="avatar skeleton"></div>';
        return `<div class="avatar">${esc((name[0] || '?').toUpperCase())}</div>`;
    }

    // "Last active" is off by default (Settings → Display): from the cache it
    // can be weeks old, so when shown it says so on hover.
    function lastActiveRow(s, valueHtml) {
        if (!RP.store.settings.showLastActive) return '';
        const act = s.activity;
        if (!act || act.status !== 'ok' || !s.activityAt) return row('Last active', valueHtml);
        const old = Date.now() - s.activityAt > STALE_MS;
        const tip = `${RP.fmtDate(act.newest)}. Checked ${RP.relTime(s.activityAt / 1000)}${old ? ': they may have been active since. Press Update (↻) for a fresh check.' : '.'}`;
        return `<div class="row"><span class="label">Last active</span><span class="value${old ? ' stale' : ''}" title="${esc(tip)}">${valueHtml}${
            old ? ` <span class="old-mark">${icon('history', 12)}</span>` : ''
        }</span></div>`;
    }

    function activityRows(s) {
        const act = s.activity;
        if (s.activityError) return row('Most active in', '<span class="dim">Unavailable</span>') + lastActiveRow(s, '<span class="dim">Unavailable</span>');
        if (!act) return row('Most active in', sk(110)) + lastActiveRow(s, sk(60));
        if (act.status !== 'ok') {
            const why = act.status === 'empty' ? 'No public activity' : 'Hidden';
            return row('Most active in', `<span class="dim">${why}</span>`) + lastActiveRow(s, '<span class="dim">—</span>');
        }
        const top = act.top[0];
        const topHtml = top
            ? `<a href="${esc(`${ORIGIN}/${top.name}/`)}" target="_blank" rel="noopener">${esc(top.name)}</a>`
            : '<span class="dim">—</span>';
        return row('Most active in', topHtml, top ? `${top.count} of the last ${act.total} posts and comments` : '') + lastActiveRow(s, esc(RP.relTime(act.newest)));
    }

    // When each part of the card was fetched, next to the Update button's work.
    function freshnessHtml(s) {
        const a = s.about;
        if (!a?.fetchedAt) return '';
        const parts = [`Profile ${a.fromCloud ? 'from the shared cache, ' : ''}checked ${RP.relTime(a.fetchedAt / 1000)}`];
        if (s.activityAt) parts.push(`activity ${RP.relTime(s.activityAt / 1000)}`);
        const old = Date.now() - Math.min(a.fetchedAt, s.activityAt || Infinity) > STALE_MS;
        return `<p class="fresh${old ? ' old' : ''}">${esc(parts.join(' · '))}${old ? ' · <button class="link" data-act="update">Update</button>' : ''}</p>`;
    }

    // Top communities: flagged ones first (yours, or found by the SnarkScan
    // userscript; they stay when the profile hides its activity), then the
    // ones in the last 100 posts and comments. × removes a flag; the small
    // flag on a community from their activity adds one.
    function communitiesHtml(s) {
        const act = s.activity;
        const top = act?.status === 'ok' ? act.top : [];
        const flags = RP.store.flagsOf(s.key);
        const flagged = new Set(flags.map((f) => f.sub));
        const counts = new Map(top.map((t) => [t.name.toLowerCase(), t.count]));
        const sortable = flags.length > 1;
        const flagChips = flags
            .map((f, i) => {
                const recent = counts.get(`r/${f.sub}`);
                const when = f.at ? `, ${RP.relTime(f.at / 1000)}` : '';
                const tip =
                    f.src === 'snark'
                        ? `SnarkScan: at least ${RP.fmtNum(f.n)} archived posts and comments in r/${f.name}${when}. Activity alone doesn’t show what someone believes.`
                        : `Flagged by you${when}`;
                const num = f.n != null ? `≥${RP.fmtCompact(f.n)}` : recent ? String(recent) : '';
                const main = sortable && i === 0;
                const more = [recent ? `${recent} of their last ${act.total} posts and comments` : '', main ? 'Main community: listed first, and picks the flag’s colour.' : '', sortable ? 'Drag to reorder (or Alt+←/→).' : '']
                    .filter(Boolean)
                    .map((t) => `\n${t}`)
                    .join('');
                const drag = sortable ? ` draggable="true" data-flag-sub="${esc(f.sub)}"` : '';
                return `<span class="chip flag ${f.src}${main ? ' main' : ''}"${drag} title="${esc(tip + more)}">${icon('flag', 12)}<a href="${esc(`${ORIGIN}/r/${f.name}/`)}" target="_blank" rel="noopener" draggable="false"><span>r/${esc(f.name)}</span></a>${
                    num ? `<em>${esc(num)}</em>` : ''
                }<button type="button" data-act="unflag" data-sub="${esc(f.sub)}" title="Remove flag" aria-label="Remove flag r/${esc(f.name)}">${icon('x', 11)}</button></span>`;
            })
            .join('');
        const actChips = (top.length >= 2 || flags.length ? top : [])
            .filter((t) => !flagged.has(t.name.replace(/^r\//i, '').toLowerCase()))
            .map((t) => {
                const sub = /^r\//i.test(t.name) ? t.name.slice(2) : '';
                return `<span class="chip"><a href="${esc(`${ORIGIN}/${t.name}/`)}" target="_blank" rel="noopener" title="${t.count} of the last ${act.total}"><span>${esc(t.name)}</span><em>${t.count}</em></a>${
                    sub ? `<button type="button" class="flag-btn" data-act="flag" data-sub="${esc(sub)}" title="Flag ${esc(t.name)}" aria-label="Flag ${esc(t.name)}">${icon('flag', 11)}</button>` : ''
                }</span>`;
            })
            .join('');
        const hiddenNote =
            act && act.status !== 'ok' && !flags.length && s.about?.status === 'ok'
                ? `<p class="hint">${act.status === 'empty' ? 'No public activity.' : 'Their activity is hidden.'} You can still flag communities you know they’re in.</p>`
                : '';
        return `<div class="section-title">Top communities</div>${hiddenNote}<div class="chips">${flagChips}${actChips}<input class="flag-input" type="text" maxlength="24" placeholder="+ Flag a community" aria-label="Flag a community for u/${esc(
            s.name
        )}. Enter or comma to add." autocomplete="off" spellcheck="false"></div>`;
    }

    function moderatesHtml(s) {
        if (!s.about?.mod) return '';
        const title = '<div class="section-title">Moderates</div>';
        const m = s.mods;
        if (!m) return `${title}<div class="chips">${sk(96)}${sk(74)}</div>`;
        if (m.status === 'unreadable') return `${title}<p class="hint">Reddit sent a list this version can't read. Check their profile.</p>`;
        if (m.status !== 'ok') return `${title}<p class="hint">Reddit didn't share the list.</p>`;
        if (!m.list.length) return `${title}<p class="hint">Not listed publicly (private communities only, or hidden by Reddit).</p>`;
        // The community you're looking at goes first, then biggest to smallest.
        const list = [...m.list].sort((a, b) => (b.sub === s.sub) - (a.sub === s.sub));
        const shown = list.slice(0, 6);
        const more = list.length - shown.length;
        const chips = shown
            .map((c) => {
                const here = c.sub === s.sub;
                const members = c.subscribers != null ? `${RP.fmtNum(c.subscribers)} members` : '';
                const tip = [members, here ? 'where this was posted' : ''].filter(Boolean).join(' · ');
                return `<a class="chip${here ? ' here' : ''}" href="${esc(`${ORIGIN}/${c.name}/`)}" target="_blank" rel="noopener" title="${esc(tip)}"><span>${esc(c.name)}</span>${
                    c.subscribers != null ? `<em>${esc(RP.fmtCompact(c.subscribers))}</em>` : ''
                }</a>`;
            })
            .join('');
        const moreChip = more
            ? `<a class="chip" href="${esc(`${ORIGIN}/user/${encodeURIComponent(s.about.name)}/`)}" target="_blank" rel="noopener" title="See all on their profile"><span>+${more} more</span></a>`
            : '';
        return `${title}<div class="chips">${chips}${moreChip}</div>`;
    }

    // ---------- personal tags (like UTags: only you see them, shown on every badge) ----------

    const PRESET_TAGS = ['bot', 'troll', 'spam', 'karma farm', 'helpful', 'expert', 'friend'];

    function myTagsHtml(s) {
        const tags = RP.store.tagsOf(s.key);
        const full = tags.length >= RP.store.MAX_TAGS;
        const chips = tags
            .map((t) => RP.tagChip(t, `<button type="button" data-act="untag" data-tag="${esc(t)}" title="Remove tag" aria-label="Remove tag ${esc(t)}">${icon('x', 11)}</button>`))
            .join('');
        const ph = tags.length ? '+ Tag' : '+ Add a tag (only you see it)';
        return `<div class="mytags">${chips}<input class="tag-input" type="text" maxlength="32" placeholder="${esc(ph)}" aria-label="Add a tag for u/${esc(s.name)}. Enter or comma to add." autocomplete="off" spellcheck="false"${
            full ? ` disabled title="Up to ${RP.store.MAX_TAGS} tags"` : ''
        }></div><div class="tag-suggest" role="listbox" aria-label="Suggested tags"></div>`;
    }

    function suggestions(s, draft) {
        const have = new Set(RP.store.tagsOf(s.key).map((t) => t.toLowerCase()));
        const q = RP.cleanTag(draft).toLowerCase();
        const seen = new Set();
        const out = [];
        for (const t of [...RP.store.allTags(), ...PRESET_TAGS]) {
            const k = t.toLowerCase();
            if (seen.has(k) || have.has(k) || (q && !k.includes(q))) continue;
            seen.add(k);
            out.push(t);
        }
        if (q) out.sort((a, b) => b.toLowerCase().startsWith(q) - a.toLowerCase().startsWith(q));
        return out.slice(0, 8);
    }

    function paintSuggest() {
        const box = root?.querySelector('.tag-suggest');
        if (!box || !state) return;
        const inp = root.querySelector('.tag-input');
        if (!inp || root.activeElement !== inp) {
            box.innerHTML = '';
            return;
        }
        box.innerHTML = suggestions(state, inp.value)
            .map((t) => `<span class="ut" role="option" data-act="add-tag" data-tag="${esc(t)}" style="--h:${RP.tagHue(t)}" title="Add “${esc(t)}”"><span class="ut-t">${esc(t)}</span></span>`)
            .join('');
    }

    async function addTags(s, tags) {
        await RP.store.addTags(s.about?.name || s.name, tags);
        if (state === s) render();
    }
    async function removeTags(s, tags) {
        await RP.store.removeTags(s.about?.name || s.name, tags);
        if (state === s) render();
    }

    function commitDraft(inp, keepLast = false) {
        const s = state;
        const parts = inp.value.split(',');
        const rest = keepLast ? parts.pop() : '';
        const add = parts.map(RP.cleanTag).filter(Boolean);
        inp.value = rest;
        s.tagDraft = rest;
        if (add.length) return addTags(s, add);
        paintSuggest();
    }

    // The "+ Flag a community" box: Enter or comma adds, Backspace on empty does nothing.
    function commitFlags(inp, keepLast = false) {
        const s = state;
        const parts = inp.value.split(/[,\s]+/);
        const rest = keepLast ? parts.pop() : '';
        const subs = parts.map(RP.cleanSub).filter(Boolean);
        const bad = parts.some((p) => p.trim() && !RP.cleanSub(p));
        inp.value = rest;
        s.flagDraft = rest;
        inp.classList.toggle('bad', bad);
        for (const sub of subs) RP.store.flagSub(s.about?.name || s.name, sub);
    }

    function onTagKey(e) {
        const inp = e.target;
        if (inp.classList?.contains('flag-input')) {
            if (e.key === 'Enter') {
                e.preventDefault();
                commitFlags(inp);
            }
            return;
        }
        if (!inp.classList?.contains('tag-input')) return;
        if (e.key === 'Enter') {
            e.preventDefault();
            commitDraft(inp);
        } else if (e.key === 'Backspace' && !inp.value) {
            const tags = RP.store.tagsOf(state.key);
            if (tags.length) removeTags(state, [tags[tags.length - 1]]);
        }
    }

    function onTagInput(e) {
        const inp = e.target;
        if (inp.classList?.contains('flag-input')) {
            state.flagDraft = inp.value;
            inp.classList.remove('bad');
            if (/[,\s]/.test(inp.value)) commitFlags(inp, true);
            return;
        }
        if (!inp.classList?.contains('tag-input')) return;
        state.tagDraft = inp.value;
        if (inp.value.includes(',')) commitDraft(inp, true);
        else paintSuggest();
    }

    function statusHtml(s) {
        const a = s.about;
        if (s.aboutError) {
            return `<div class="status error">${esc(s.aboutError)} <button class="icon-btn" data-act="retry" title="Try again" style="display:inline-grid;width:22px;height:22px;vertical-align:middle">${icon('refresh', 13)}</button></div>`;
        }
        if (!a || a.status === 'ok') return s.notice ? `<div class="status ${s.notice.tone}">${esc(s.notice.text)}</div>` : '';
        const text = {
            suspended: 'This account has been suspended by Reddit.',
            missing: 'This account was deleted, or Reddit is hiding it (shadowbanned accounts look the same).',
            private: 'Reddit would not share this profile.'
        }[a.status];
        return `<div class="status ${a.status === 'suspended' ? 'error' : 'info'}">${esc(text)}</div>`;
    }

    // Suspended accounts: the age and karma Reddit still has, plus what
    // Reddit-Posed has seen (Reddit never publishes the suspension date).
    function suspendedBody(s) {
        const a = s.about;
        const h = s.history || {};
        const age = a.created
            ? RP.ageDays(a.created) < RP.store.settings.newDays
                ? `<span class="warn">${esc(RP.ageLong(a.created))}</span>`
                : esc(RP.ageLong(a.created))
            : '<span class="dim">Not shared by Reddit</span>';
        const seen = [];
        if (h.lastContentAt) seen.push(row('Newest post or comment seen', esc(RP.relTime(h.lastContentAt / 1000)), RP.fmtDate(h.lastContentAt / 1000)));
        if (h.lastOkAt) seen.push(row('Last seen active', esc(RP.fmtDate(h.lastOkAt / 1000)), 'Reddit-Posed saw the profile working then'));
        if (h.firstSuspendedAt) seen.push(row('First seen suspended', esc(RP.fmtDate(h.firstSuspendedAt / 1000))));
        const known = a.karma != null || a.postKarma != null;
        return `
            <div class="box">${row('Account age', age, a.created ? `Created ${RP.fmtDate(a.created)}` : '')}${row(
                'Suspended',
                '<span class="dim">Date not public</span>',
                'Reddit only tells the account owner when a suspension started or ends'
            )}</div>
            ${known ? `<div class="stats">${stat('Karma', a.karma)}${stat('Post', a.postKarma)}${stat('Comment', a.commentKarma)}${stat('Followers', null)}</div>` : ''}
            ${timelineHtml(s)}
            <div class="section-title">Account details</div>
            ${row('Created', a.created ? `${esc(RP.fmtDate(a.created))} <span class="dim">· ${esc(RP.ageShort(a.created))}</span>` : '<span class="dim">Unknown</span>')}
            ${seenRow(s)}
            ${seen.length ? `<div class="section-title">Seen by Reddit-Posed</div>${seen.join('')}<p class="hint">Gives a window for when the suspension happened.</p>` : ''}
            ${communitiesHtml(s)}
            <div class="divider"></div>
            ${row('User ID', a.id ? `<button class="copy-id" data-act="copy-id" title="Copy user ID">${esc(a.id)}${icon('copy', 13)}</button>` : '<span class="dim">—</span>')}
            ${freshnessHtml(s)}`;
    }

    // ---------- timeline: sign-up → today ----------

    function timelineHtml(s) {
        const a = s.about;
        const start = a?.created;
        const end = Date.now() / 1000;
        if (!start || end - start < 86400) return '';
        const span = end - start;
        const pos = (t) => Math.min(100, Math.max(0, ((t - start) / span) * 100));
        const act = s.activity?.status === 'ok' ? s.activity : null;
        const times = act?.times?.length ? act.times : act ? [act.newest, act.oldest].filter(Boolean) : [];

        // The longest silence worth showing: a revived gap, or any gap of 90+ days.
        let gap = RP.signals(a, s.activity).revived;
        if (!gap && act?.gap?.days >= 90) gap = act.gap;
        if (!gap && act?.complete && act.oldest && (act.oldest - start) / 86400 >= 90) gap = { days: (act.oldest - start) / 86400, end: act.oldest };
        const gapHtml = gap
            ? `<span class="tl-gap" style="left:${pos(gap.end - gap.days * 86400)}%;width:${Math.max(0.8, pos(gap.end) - pos(gap.end - gap.days * 86400))}%" title="${esc(
                  `Silent for ${RP.spanText(gap.days)}, until ${RP.fmtDate(gap.end)}`
              )}"></span>`
            : '';
        const dots = times.map((t) => `<span class="tl-dot" style="left:${pos(t).toFixed(2)}%"></span>`).join('');
        const susp = a.status === 'suspended' && s.history?.firstSuspendedAt
            ? `<span class="tl-mark susp" style="left:${pos(s.history.firstSuspendedAt / 1000)}%" title="First seen suspended ${esc(RP.fmtDate(s.history.firstSuspendedAt / 1000))}"></span>`
            : '';

        // Axis: the sign-up year, a couple of years between, today.
        const y0 = new Date(start * 1000).getFullYear();
        const y1 = new Date().getFullYear();
        const labels = [`<span style="left:0%">${y0}</span>`];
        const years = [];
        for (let y = y0 + 1; y <= y1; y++) years.push(y);
        const step = Math.ceil(years.length / 3) || 1;
        for (let i = step - 1; i < years.length; i += step) {
            const p = pos(Date.UTC(years[i], 0, 1) / 1000);
            if (p > 12 && p < 84) labels.push(`<span style="left:${p}%">${years[i]}</span>`);
        }
        labels.push('<span style="left:100%">Today</span>');

        const summary = act
            ? times.length > 2
                ? `${act.total >= 100 ? 'Last 100' : act.total} posts & comments`
                : `${RP.plural(act.total, 'post or comment')}`
            : s.activity?.status === 'empty'
              ? 'No public posts or comments'
              : a.status === 'suspended'
                ? 'Suspended'
                : '';
        const label = `Account timeline: joined ${RP.fmtDate(start)}${gap ? `, silent ${RP.spanText(gap.days)}` : ''}${summary ? `, ${summary.toLowerCase()}` : ''}`;
        return `<div class="timeline" role="img" aria-label="${esc(label)}">
            <div class="tl-head">Timeline<span>${esc(summary)}</span></div>
            <div class="tl-track"><div class="tl-in">${gapHtml}${dots}${susp}<span class="tl-mark" style="left:0%" title="Joined ${esc(RP.fmtDate(start))}"></span></div></div>
            <div class="tl-axis">${labels.join('')}</div>
        </div>`;
    }

    // "Seen by you": threads you've come across them in (content/seen.js).
    function seenRow(s) {
        if (!RP.store.settings.rememberSeen) return '';
        const e = s.seen;
        if (!e?.n) return '';
        const subs = Object.entries(e.subs || {}).sort((x, y) => y[1] - x[1]);
        const tip = `First seen ${RP.fmtDate(e.first / 1000)}, last ${RP.relTime(e.fetchedAt / 1000)}${subs.length ? `. ${subs.map(([k, n]) => `r/${k} ×${n}`).join(', ')}` : ''}`;
        const value = e.n <= 1 ? '<span class="dim">First time</span>' : `${RP.fmtNum(e.n)} threads <span class="dim">· since ${esc(RP.fmtDate(e.first / 1000))}</span>`;
        const line = e.n > 1 && subs.length ? `<p class="seen-line">Mostly in ${subs.slice(0, 3).map(([k, n]) => `r/${esc(k)} ×${n}`).join(', ')}</p>` : '';
        return row('Seen by you', value, tip) + line;
    }

    // "Silent 6 years, then 40 posts and comments since Oct 3, 2026".
    function revivedRow(s) {
        const r = RP.signals(s.about, s.activity).revived;
        if (!r) return '';
        const after = r.after >= 100 ? '100+' : String(r.after);
        return row(
            'Activity gap',
            `<span class="warn">Silent ${esc(RP.spanText(r.days))}</span>`,
            `Then ${after} ${r.after === 1 ? 'post or comment' : 'posts and comments'} since ${RP.fmtDate(r.end)}. A long-quiet account that suddenly gets busy is a common sign of a bought or hijacked account, though people do come back.`
        );
    }

    function render() {
        if (!state || !cardEl) return;
        const s = state;
        const a = s.about;
        const ok = a?.status === 'ok';
        const suspended = a?.status === 'suspended';
        const name = a?.name || s.name;
        const title = ok && a.title && a.title.toLowerCase() !== name.toLowerCase() ? a.title : name;
        const hidden = RP.store.hidden.has(s.key);
        const tags = tagsFor(s);
        if (hidden) tags.push({ label: 'Hidden', tone: 'accent' });

        const body = ok
            ? `
            <div class="box">${activityRows(s)}${row(
                'Account age',
                RP.ageDays(a.created) < RP.store.settings.newDays ? `<span class="warn">${esc(RP.ageLong(a.created))}</span>` : esc(RP.ageLong(a.created)),
                `Created ${RP.fmtDate(a.created)}`
            )}</div>
            <div class="stats">
                ${stat('Karma', a.karma)}${stat('Post', a.postKarma)}${stat('Comment', a.commentKarma)}${stat('Followers', a.followers)}
            </div>
            ${timelineHtml(s)}
            <div class="section-title">Account details</div>
            ${row('Created', `${esc(RP.fmtDate(a.created))} <span class="dim">· ${esc(RP.ageShort(a.created))}</span>`)}
            ${seenRow(s)}
            ${row('Email verified', a.emailVerified == null ? '<span class="dim">Unknown</span>' : a.emailVerified ? 'Yes' : 'No')}
            ${
                s.activity?.status === 'ok'
                    ? row('Recent activity', `${RP.plural(s.activity.posts, 'post')} <span class="dim">·</span> ${RP.plural(s.activity.comments, 'comment')}`, `Across ${RP.plural(s.activity.communities, 'community').replace(/ys$/, 'ies')}`)
                    : ''
            }
            ${revivedRow(s)}
            ${communitiesHtml(s)}
            ${moderatesHtml(s)}
            <div class="divider"></div>
            ${row('User ID', a.id ? `<button class="copy-id" data-act="copy-id" title="Copy user ID">${esc(a.id)}${icon('copy', 13)}</button>` : '<span class="dim">—</span>')}
            ${freshnessHtml(s)}`
            : suspended
              ? suspendedBody(s)
              : !a && !s.aboutError
              ? `<div class="box">${row('Most active in', sk(110))}${RP.store.settings.showLastActive ? row('Last active', sk(60)) : ''}${row('Account age', sk(80))}</div>
               <div class="stats">${`<div class="stat"><b>${sk(44)}</b><span>&nbsp;</span></div>`.repeat(4)}</div>${communitiesHtml(s)}`
              : communitiesHtml(s); // deleted, or Reddit didn't answer: flags still show

        const blockLabel = a?.blocked ? 'Blocked' : s.blocking ? 'Blocking…' : 'Block';
        const canExport = ok || (suspended && !!a.created);

        // Re-renders replace the markup: keep what's being typed (tag or flag) and the scroll position.
        const oldInput = root.querySelector('.tag-input');
        const oldFlag = root.querySelector('.flag-input');
        const focused = root.activeElement;
        const typingIn = !focused ? '' : focused === oldInput ? '.tag-input' : focused === oldFlag ? '.flag-input' : '';
        const typing = typingIn ? { start: focused.selectionStart, end: focused.selectionEnd } : null;
        // A flagged community moved with Alt+Left/Right keeps the focus.
        const focusFlag = focused?.closest?.('[data-flag-sub]')?.dataset.flagSub || '';
        if (oldInput) s.tagDraft = oldInput.value;
        if (oldFlag) s.flagDraft = oldFlag.value;
        const scrollTop = cardEl.querySelector('.scroll')?.scrollTop || 0;

        cardEl.setAttribute('aria-label', `Account card for u/${name}`);
        cardEl.innerHTML = `
            <div class="scroll">
                <div class="hero${a && a.status !== 'ok' ? ' gone' : ''}" style="--hh:${RP.tagHue(name)}">
                    ${ok && a.banner ? `<img class="hero-img" src="${esc(a.banner)}" alt="" referrerpolicy="no-referrer">` : ''}
                    <div class="head-actions">
                        <button class="icon-btn" data-act="update" ${s.updating ? 'aria-busy="true"' : ''} title="${esc(
                            s.updating ? 'Updating…' : 'Update: ask Reddit again for the profile, recent activity and mod list'
                        )}">${icon(s.updated ? 'check' : 'refresh', 16, s.updating ? 'spin' : '')}</button>
                        <a class="icon-btn" href="${esc(`${ORIGIN}/user/${encodeURIComponent(name)}/`)}" target="_blank" rel="noopener" title="Open profile">${icon('external', 16)}</a>
                        <button class="icon-btn" data-act="close" title="Close (Esc)">${icon('x', 18)}</button>
                    </div>
                </div>
                <div class="head">
                    ${avatarHtml(a, name)}
                    <div class="ident">
                        <div class="name-line"><span class="name" title="${esc(title)}">${esc(title)}</span></div>
                        <div class="handle">u/${esc(name)}</div>
                        ${tags.length ? `<div class="tags">${tags.map((t) => `<span class="tag ${t.tone}" title="${esc(t.title || t.label)}"><span class="tag-t">${esc(t.label)}</span></span>`).join('')}</div>` : ''}
                    </div>
                </div>
                ${myTagsHtml(s)}
                ${ok && a.bio ? `<div class="bio">${esc(a.bio)}</div>` : ''}
                ${statusHtml(s)}
                <div class="body">${body}</div>
            </div>
            <footer class="actions">
                <div class="action-row">
                    <div>
                        <div class="group-title">Account</div>
                        <div class="controls">
                            <button class="action" data-act="hide" aria-pressed="${hidden}" title="${hidden ? 'Show this account’s posts and comments again' : 'Hide this account’s posts and comments (only in this browser)'}">
                                ${icon(hidden ? 'eye' : 'eyeOff')}<span>${hidden ? 'Unhide' : 'Hide'}</span>
                            </button>
                            <button class="action danger" data-act="block" ${a?.blocked ? 'aria-pressed="true" disabled' : ''} ${s.blocking ? 'aria-busy="true"' : ''} ${ok || a?.status === 'suspended' ? '' : 'disabled'} title="Block u/${esc(name)} on Reddit">
                                ${icon(a?.blocked ? 'check' : s.blocking ? 'loader' : 'ban', 18, s.blocking ? 'spin' : '')}<span>${blockLabel}</span>
                            </button>
                        </div>
                    </div>
                    <div>
                        <div class="group-title">Card</div>
                        <div class="controls">
                            <button class="action${s.flash === 'copy' ? ' ok' : ''}" data-act="copy" ${canExport ? '' : 'disabled'} title="Copy the card as an image">
                                ${icon(s.flash === 'copy' ? 'check' : 'copy')}<span>${s.flash === 'copy' ? 'Copied' : 'Copy'}</span>
                            </button>
                            <button class="action${s.flash === 'save' ? ' ok' : ''}" data-act="save" ${canExport ? '' : 'disabled'} title="Save the card as a PNG">
                                ${icon(s.flash === 'save' ? 'check' : 'download')}<span>${s.flash === 'save' ? 'Saved' : 'Save'}</span>
                            </button>
                        </div>
                    </div>
                </div>
            </footer>`;

        // A banner that won't load leaves the gradient behind it.
        cardEl.querySelector('.hero-img')?.addEventListener('error', (e) => e.target.remove());
        const img = cardEl.querySelector('img.avatar');
        img?.addEventListener('error', () => {
            const div = document.createElement('div');
            div.className = 'avatar';
            div.textContent = (name[0] || '?').toUpperCase();
            img.replaceWith(div);
        });
        cardEl.querySelector('.scroll').scrollTop = scrollTop;
        const input = cardEl.querySelector('.tag-input');
        if (input) input.value = s.tagDraft || '';
        const flagInput = cardEl.querySelector('.flag-input');
        if (flagInput) flagInput.value = s.flagDraft || '';
        const refocus = typingIn && cardEl.querySelector(typingIn);
        if (refocus && typing && !refocus.disabled) {
            refocus.focus({ preventScroll: true });
            refocus.setSelectionRange(typing.start, typing.end);
        }
        if (focusFlag) cardEl.querySelector(`[data-flag-sub="${CSS.escape(focusFlag)}"] a`)?.focus({ preventScroll: true });
        paintSuggest();
        schedulePosition();
    }

    // ---------- positioning ----------

    function schedulePosition() {
        if (rafPending) return;
        rafPending = true;
        requestAnimationFrame(() => {
            rafPending = false;
            position();
        });
    }

    function position() {
        if (!state || !cardEl) return;
        if (!anchor?.isConnected) return close();
        const r = anchor.getBoundingClientRect();
        const vw = document.documentElement.clientWidth;
        const vh = window.innerHeight;
        if (r.bottom < 0 || r.top > vh || (r.width === 0 && r.height === 0)) return close();
        const M = 10;
        const w = cardEl.offsetWidth;
        const h = cardEl.offsetHeight;
        // Prefer the right of the badge, top-aligned with it (like X-Posed);
        // then the left; then below.
        let left = r.right + 8;
        let top = r.top - 8;
        if (left + w > vw - M) left = r.left - w - 8;
        if (left < M) {
            left = Math.min(Math.max(M, r.left), vw - w - M);
            top = r.bottom + 8;
            if (top + h > vh - M && r.top - h - 8 >= M) top = r.top - h - 8;
        }
        top = Math.min(Math.max(M, top), Math.max(M, vh - h - M));
        cardEl.style.left = `${Math.round(left)}px`;
        cardEl.style.top = `${Math.round(top)}px`;
    }

    // ---------- actions ----------

    function flash(kind) {
        state.flash = kind;
        render();
        const s = state;
        setTimeout(() => {
            if (state === s && s.flash === kind) {
                s.flash = null;
                render();
            }
        }, 1600);
    }

    function notice(text, tone = 'error') {
        state.notice = { text, tone };
        render();
    }

    const snapshot = () => ({ about: state.about, activity: state.activity, mods: state.mods, sub: state.sub, theme: state.theme });

    async function onCardClick(e) {
        const btn = e.target.closest('[data-act]');
        if (!btn || btn.disabled) return;
        e.preventDefault();
        const s = state;
        const act = btn.dataset.act;
        if (act === 'close') return close(true);
        if (act === 'retry') return load(s.name, true);
        if (act === 'update') {
            // One profile request, plus activity and (for mods) the mod list.
            if (s.updating) return;
            s.updating = true;
            s.notice = null;
            render();
            await load(s.name, true);
            if (state !== s) return;
            s.updating = false;
            s.updated = !s.notice && !s.aboutError;
            render();
            setTimeout(() => {
                if (state === s && s.updated) {
                    s.updated = false;
                    render();
                }
            }, 1600);
            return;
        }
        if (act === 'untag') {
            await removeTags(s, [btn.dataset.tag]);
            root.querySelector('.tag-input')?.focus({ preventScroll: true });
            return;
        }
        if (act === 'flag' || act === 'unflag') {
            const who = s.about?.name || s.name;
            await (act === 'flag' ? RP.store.flagSub(who, btn.dataset.sub) : RP.store.unflagSub(who, btn.dataset.sub));
            return;
        }
        if (act === 'add-tag') {
            const inp = root.querySelector('.tag-input');
            if (inp) inp.value = s.tagDraft = '';
            const add = btn.dataset.tag;
            await addTags(s, [add]);
            root.querySelector('.tag-input')?.focus({ preventScroll: true });
            paintSuggest();
            return;
        }
        if (act === 'hide') {
            await RP.store.setHidden(s.about?.name || s.name, !RP.store.hidden.has(s.key));
            return;
        }
        if (act === 'copy-id') {
            try {
                await navigator.clipboard.writeText(s.about.id);
                btn.classList.add('done');
                btn.lastElementChild.outerHTML = icon('check', 13);
            } catch {
                notice('Could not copy to the clipboard.');
            }
            return;
        }
        if (act === 'block') {
            if (s.blocking) return;
            s.blocking = true;
            s.notice = null;
            render();
            try {
                await RP.api.block(s.about.name);
                s.about = { ...s.about, blocked: true };
                RP.inject?.markBlocked(s.key);
            } catch (err) {
                s.notice = { text: err.message || 'Block failed.', tone: 'error' };
            }
            s.blocking = false;
            if (state === s) render();
            return;
        }
        if (act === 'copy') {
            try {
                // Hand the clipboard a promise so the write starts inside the click.
                const png = RP.renderCardPng(snapshot());
                await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
                if (state === s) flash('copy');
            } catch (err) {
                console.error('[Reddit-Posed] copy failed', err);
                if (state === s) notice('Could not copy the image. Try Save instead.');
            }
            return;
        }
        if (act === 'save') {
            try {
                const blob = await RP.renderCardPng(snapshot());
                const url = URL.createObjectURL(blob);
                const link = document.createElement('a');
                link.href = url;
                link.download = `reddit-u-${s.about.name}.png`;
                document.documentElement.appendChild(link);
                link.click();
                link.remove();
                setTimeout(() => URL.revokeObjectURL(url), 10_000);
                if (state === s) flash('save');
            } catch (err) {
                console.error('[Reddit-Posed] save failed', err);
                if (state === s) notice('Could not create the image.');
            }
        }
    }

    // ---------- lifecycle ----------

    async function load(name, forceFresh = false) {
        const s = state;
        const my = session;
        const live = () => my === session;
        const redraw = () => live() && render();
        s.aboutError = null;
        const cached = forceFresh ? null : RP.api.peekStale(name) || (await RP.api.cachedStale(name));
        if (!live()) return;
        if (cached) {
            s.about = cached;
            render();
        }

        // Activity and the mod list come from the local cache first and don't
        // wait for the profile request: all three go out together. They
        // refresh WITH the profile: when the profile is about to be fetched,
        // and when the cached profile is newer than their copy (a badge
        // refreshed it), so the card never mixes a new profile with old activity.
        const profileRefresh = forceFresh || !cached || !RP.api.isFresh(cached) || RP.api.needsDetails(cached);
        const extraOpts = profileRefresh ? { force: true } : { olderThan: (cached.fetchedAt || 0) - 3600 * 1000 };
        const extras = [];
        let activityStarted = false;
        let modsStarted = false;
        const startActivity = () => {
            if (activityStarted) return;
            activityStarted = true;
            extras.push(
                RP.api
                    .loadActivity(name, (v, at) => {
                        if (!live()) return;
                        s.activity = v;
                        s.activityAt = at;
                        s.activityError = null;
                        redraw();
                    }, extraOpts)
                    .catch((err) => {
                        if (live() && !s.activity) {
                            s.activityError = err.message;
                            redraw();
                        }
                    })
            );
        };
        // Only mods need the list.
        const startMods = () => {
            if (modsStarted) return;
            modsStarted = true;
            extras.push(
                RP.api
                    .loadModerated(name, (v) => {
                        if (!live()) return;
                        s.mods = v;
                        redraw();
                    }, extraOpts)
                    .catch(() => {
                        if (live() && !s.mods) {
                            s.mods = { status: 'unavailable', list: [] };
                            redraw();
                        }
                    })
            );
        };
        // Suspended: what we've seen ourselves, plus this page's newest post or
        // comment by them. Read again shortly, after api.js has noted this visit.
        let historyRead = false;
        const loadHistory = () => {
            if (historyRead) return;
            historyRead = true;
            const read = async () => {
                const h = { ...((await RP.api.history(name)) || {}) };
                const latest = RP.inject?.hintsFor(s.key)?.latestTs || 0;
                if (latest > (h.lastContentAt || 0)) h.lastContentAt = latest;
                if (!live()) return;
                s.history = h;
                redraw();
            };
            read();
            setTimeout(read, 800);
        };
        // Where you've seen them (local, instant).
        RP.seen?.get(name).then((e) => {
            if (!live()) return;
            s.seen = e;
            redraw();
        });

        // On Update there's no cached copy to go by, but the one on screen says
        // what kind of account this is (no activity request for a suspended one).
        const basis = cached || s.about;
        if (basis?.status === 'suspended') loadHistory();
        if (!basis || basis.status === 'ok') startActivity();
        if (basis?.status === 'ok' && basis.mod) startMods();

        try {
            // Same rules as badges: a cached copy is used for the whole cache
            // duration (suspended/deleted: a day). Update asks again.
            const stale = !cached || !RP.api.isFresh(cached) || RP.api.needsDetails(cached);
            const about = stale ? await RP.api.getAbout(name, { priority: true, fresh: true }) : cached;
            if (!live()) return;
            if (about) s.about = about;
            render();
            if (about?.status === 'ok') {
                startActivity();
                if (about.mod) startMods();
            }
            if (about?.status === 'suspended') loadHistory();
        } catch (err) {
            if (!live()) return;
            if (!s.about) s.aboutError = err.message || 'Could not load this account.';
            else s.notice = { text: err.message, tone: 'error' };
            render();
        }
        await Promise.all(extras);
    }

    // ---------- hover to open (popup setting) ----------

    const HOVER_OPEN_MS = 350;
    const HOVER_CLOSE_MS = 300;
    let hoverOpenTimer = 0;
    let hoverCloseTimer = 0;

    function hoverEnter(badgeHost, name) {
        clearTimeout(hoverCloseTimer);
        clearTimeout(hoverOpenTimer);
        if (anchor === badgeHost && state) return;
        if (state?.pinned) return; // a card you clicked or typed in stays put
        // Moving between badges with a hover card already up feels instant.
        hoverOpenTimer = setTimeout(() => badgeHost.isConnected && open(badgeHost, name, { hover: true }), state ? 120 : HOVER_OPEN_MS);
    }

    function hoverLeave() {
        clearTimeout(hoverOpenTimer);
        scheduleHoverClose();
    }

    function scheduleHoverClose() {
        clearTimeout(hoverCloseTimer);
        if (!state?.viaHover || state.pinned) return;
        hoverCloseTimer = setTimeout(() => state?.viaHover && !state.pinned && close(), HOVER_CLOSE_MS);
    }

    function open(badgeHost, name, { hover = false } = {}) {
        clearTimeout(hoverOpenTimer);
        clearTimeout(hoverCloseTimer);
        if (anchor === badgeHost && state) {
            // Clicking a badge whose card came up on hover keeps it open.
            if (!hover && state.viaHover && !state.pinned) {
                state.pinned = true;
                return;
            }
            if (hover) return;
            return close(true);
        }
        close();
        ensureHost();
        session++;
        anchor = badgeHost;
        anchor.setExpanded?.(true);
        state = {
            name: RP.cleanName(name),
            key: RP.key(name),
            // Community the badge's post/comment is in: lowercase for matching, as-written for display.
            sub: (badgeHost.dataset.rpSub || '').toLowerCase(),
            subName: badgeHost.dataset.rpSub || '',
            about: null,
            activity: null,
            mods: null,
            theme: RP.theme(),
            viaHover: hover,
            pinned: !hover,
            tagDraft: '',
            flagDraft: ''
        };
        host.setAttribute('data-theme', state.theme);
        render();
        requestAnimationFrame(() => cardEl.classList.add('visible'));
        // A hover card mustn't steal focus from whatever you're typing in.
        if (!hover) cardEl.focus({ preventScroll: true });
        load(state.name);
    }

    function close(returnFocus = false) {
        if (!state) return;
        const prev = anchor;
        state = null;
        anchor = null;
        session++;
        prev?.setExpanded?.(false);
        if (cardEl) {
            cardEl.classList.remove('visible');
            cardEl.innerHTML = '';
        }
        if (returnFocus) prev?.focusButton?.();
    }

    document.addEventListener(
        'pointerdown',
        (e) => {
            if (!state) return;
            const path = e.composedPath();
            if (!path.includes(host) && !path.includes(anchor)) close();
        },
        true
    );
    document.addEventListener(
        'keydown',
        (e) => {
            if (!state || e.key !== 'Escape') return;
            const path = e.composedPath();
            // The filter dock handles its own Escape (closes its panel first).
            const dock = document.getElementById('reddit-posed-dock');
            if (dock && path.includes(dock)) return;
            // Focus elsewhere (a hover card over a comment box you're typing
            // in): close the card but leave the key and the focus to the page.
            if (!path.includes(host)) return close();
            e.stopPropagation();
            // First Escape clears a half-typed tag; the next one closes.
            const t = path[0];
            if (t?.classList?.contains('tag-input') && t.value) {
                t.value = state.tagDraft = '';
                paintSuggest();
                return;
            }
            if (t?.classList?.contains('flag-input') && t.value) {
                t.value = state.flagDraft = '';
                return;
            }
            close(true);
        },
        true
    );
    window.addEventListener('scroll', () => state && schedulePosition(), { capture: true, passive: true });
    window.addEventListener('resize', () => state && schedulePosition(), { passive: true });

    // Flags arrive twice per click (right away, then the saved copy) and in
    // bursts while SnarkScan labels a thread: redraw once for the lot.
    let flagRender = 0;
    RP.store.onChange((what) => {
        if (state && (what === 'hidden' || what === 'settings' || what === 'tags')) render();
        // A tag or flag couldn't be saved (store.js took it back).
        if (state && what === 'saveError') notice('That change couldn’t be saved. Reload the page and try again.');
        if (state && what === 'flags' && !flagRender) {
            flagRender = setTimeout(() => {
                flagRender = 0;
                if (state) render();
            }, 120);
        }
    });

    RP.card = {
        open,
        close,
        hoverEnter,
        hoverLeave,
        tagsFor,
        isOpenFor: (badgeHost) => anchor === badgeHost && !!state,
        // Reddit switched light/dark while the card is open.
        setTheme(theme) {
            if (!state || !host) return;
            state.theme = theme;
            host.setAttribute('data-theme', theme);
        }
    };
})();
