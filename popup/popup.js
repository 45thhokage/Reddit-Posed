'use strict';
/* global $, send, getSettings, renderUpdate, plural, RP, RP_DEFAULTS */

const esc = RP.esc;
const openSettings = (hash = '') => {
    chrome.tabs.create({ url: chrome.runtime.getURL(`options/options.html${hash}`) });
    window.close();
};
$('openSettings').addEventListener('click', () => openSettings());
$('openBlocking').addEventListener('click', () => openSettings('#blocking'));
$('cloudSetup').addEventListener('click', () => openSettings('#cloud'));
for (const node of document.querySelectorAll('[data-icon]')) node.innerHTML = RP.icon(node.dataset.icon, 16);

// The active tab, if Reddit-Posed runs there (no "tabs" permission needed:
// a tab without our content script just doesn't answer).
let tabId = null;
let pageInfo = null;
async function askTab(msg) {
    if (tabId == null) {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        tabId = tab?.id ?? -1;
    }
    if (tabId < 0) return null;
    try {
        return await chrome.tabs.sendMessage(tabId, msg);
    } catch {
        return null;
    }
}

$('enabled').addEventListener('change', async (e) => {
    const { rpSettings } = await chrome.storage.local.get('rpSettings');
    await chrome.storage.local.set({ rpSettings: { ...(rpSettings || {}), enabled: e.target.checked } });
});

// ---------- lookup ----------

const nameFrom = (raw) => {
    const s = String(raw || '').trim();
    const m = s.match(/(?:reddit\.com)?\/?(?:u|user)\/([\w-]{1,32})/i);
    return (m ? m[1] : s.replace(/^@/, '')).trim();
};

function resultHtml(r, source) {
    const a = r.about;
    const name = a.name;
    const sig = r.signals || {};
    const chips = [];
    if (a.status === 'suspended') chips.push(['Suspended', 'danger']);
    if (a.status === 'missing') chips.push(['Deleted or shadowbanned', 'danger']);
    if (a.created && a.status !== 'missing' && RP.ageDays(a.created) < (r.newDays || 30)) chips.push(['New account', 'alert']);
    if (sig.revived) chips.push(['Revived', 'alert']);
    if (sig.hides) chips.push(['Hides activity', 'danger-light']);
    if (sig.oldLow && !sig.revived) chips.push(['Old, low karma', 'muted']);
    if (a.employee) chips.push(['Admin', 'alert']);
    if (a.mod) chips.push(['Moderator', 'muted']);
    if (r.hidden) chips.push(['Hidden by you', 'accent']);
    const age = a.created ? `${RP.ageLong(a.created)} <span class="dim">· since ${esc(RP.fmtDate(a.created))}</span>` : '<span class="dim">Age not shared by Reddit</span>';
    const seen = r.seen?.n > 1 ? `Seen by you in ${RP.fmtNum(r.seen.n)} threads` : r.seen?.n === 1 ? 'Seen by you once' : '';
    const tags = (r.tags || []).map((t) => RP.tagChip(t)).join('');
    const flags = (r.flags || [])
        .map(
            (f) =>
                `<a class="tag flag ${f.src === 'snark' ? 'snark' : 'you'}" href="https://www.reddit.com/r/${encodeURIComponent(f.name)}/" target="_blank" rel="noopener" title="${
                    f.src === 'snark' ? 'Found by SnarkScan' : 'Flagged by you'
                }">${RP.icon('flag', 10)}r/${esc(f.name)}${f.n ? `<em>≥${esc(RP.fmtNum(f.n))}</em>` : ''}</a>`
        )
        .join('');
    return `
        <div class="r-head">
            <div class="r-av" style="--hh:${RP.tagHue(name)}">${a.icon ? `<img src="${esc(a.icon)}" alt="" referrerpolicy="no-referrer">` : esc(name[0].toUpperCase())}</div>
            <div class="r-id"><b>u/${esc(name)}</b><span>${age}</span></div>
        </div>
        ${chips.length ? `<div class="r-chips">${chips.map(([t, tone]) => `<span class="tag ${tone}">${esc(t)}</span>`).join('')}</div>` : ''}
        ${
            a.status === 'ok' || Number.isFinite(a.karma)
                ? `<div class="r-stats"><div><b>${esc(RP.fmtNum(a.karma))}</b><span>Karma</span></div><div><b>${esc(RP.fmtNum(a.postKarma))}</b><span>Post</span></div><div><b>${esc(
                      RP.fmtNum(a.commentKarma)
                  )}</b><span>Comment</span></div></div>`
                : ''
        }
        ${tags ? `<div class="r-tags">${tags}</div>` : ''}
        ${flags ? `<div class="r-tags" aria-label="Flagged communities">${flags}</div>` : ''}
        <p class="r-foot">${esc([seen, source].filter(Boolean).join(' · '))}</p>
        <div class="r-actions">
            ${pageInfo?.on ? '<button type="button" class="primary" data-act="card">Open card on page</button>' : ''}
            <a href="https://www.reddit.com/user/${encodeURIComponent(name)}/" target="_blank" rel="noopener">Profile ↗</a>
        </div>`;
}

function showResult(html, isError = false) {
    const box = $('result');
    box.hidden = false;
    box.classList.toggle('error', isError);
    box.innerHTML = html;
    box.querySelector('img')?.addEventListener('error', (e) => e.target.remove());
}

// Each lookup gets a number: a slow answer for an earlier name mustn't replace a newer one.
let lookupSeq = 0;
let lookedUp = '';

async function lookup(raw) {
    const my = ++lookupSeq;
    const name = nameFrom(raw);
    if (!RP.isRealUser(name)) return showResult('That doesn’t look like a Reddit username.', true);
    const key = RP.key(name);
    lookedUp = name;
    const show = (...args) => my === lookupSeq && showResult(...args);
    const s = await getSettings();
    const local = await chrome.storage.local.get([`c:${key}`, `a:${key}`, `s:${key}`, 'rpTags', 'rpFlags', 'rpHidden']);
    const base = { tags: local.rpTags?.[key]?.tags || [], flags: RP.flagList(local.rpFlags?.[key]), hidden: !!local.rpHidden?.[key], seen: local[`s:${key}`], newDays: s.newDays };
    const sigOf = (about) => {
        const sig = RP.signals(about, local[`a:${key}`]?.value);
        return { ...sig, revived: !!sig.revived };
    };
    const cached = local[`c:${key}`];
    if (my !== lookupSeq) return;
    if (cached) show(resultHtml({ ...base, about: cached, signals: sigOf(cached) }, `checked ${RP.relTime(cached.fetchedAt / 1000)}`));
    else show('<p class="muted">Looking up…</p>');

    // A Reddit tab can ask Reddit (or use its cache); otherwise try the shared cache.
    const fresh = pageInfo ? await askTab({ type: 'rp:lookup', name }) : null;
    if (fresh?.ok) return show(resultHtml({ ...fresh, newDays: s.newDays }, fresh.about.fromCloud ? 'from the shared cache' : `checked ${RP.relTime(fresh.about.fetchedAt / 1000)}`));
    if (cached) return;
    const cloud = await send({ type: 'rp:cloudLookup', keys: [key] });
    // Same checks the content scripts make (api.js flushCloud) before trusting a shared copy.
    const hit = cloud?.results?.[key];
    const valid = hit && ['ok', 'suspended', 'missing'].includes(hit.status) && RP.key(hit.name || '') === key && Number.isFinite(hit.fetchedAt);
    if (valid) return show(resultHtml({ ...base, about: hit, signals: sigOf(hit) }, 'from the shared cache'));
    show(
        fresh?.error
            ? esc(fresh.error)
            : pageInfo
              ? 'Reddit didn’t answer. Try again in a moment.'
              : `u/${esc(name)} isn’t in your cache yet. Open any Reddit tab and look again, and Reddit-Posed will ask Reddit.`,
        true
    );
}

$('lookupForm').addEventListener('submit', (e) => {
    e.preventDefault();
    lookup($('lookup').value);
});
$('result').addEventListener('click', async (e) => {
    if (e.target.closest('[data-act="card"]')) {
        await askTab({ type: 'rp:openCard', name: lookedUp || nameFrom($('lookup').value), at: 'popup' });
        window.close();
    }
});

// ---------- this page ----------

function tile(value, label, tone = '', title = '') {
    return `<div class="tile ${tone}"${title ? ` title="${esc(title)}"` : ''}><b>${esc(value)}</b><span>${esc(label)}</span></div>`;
}

function renderPage() {
    const p = pageInfo;
    const tiles = $('tiles');
    if (!p) {
        tiles.hidden = true;
        $('pageEmpty').hidden = false;
        $('pageEmpty').textContent = 'Open a Reddit tab to see who’s on the page.';
        $('pageNote').textContent = '';
        $('pauseRow').hidden = true; // the tab went somewhere Reddit-Posed doesn't run
        return;
    }
    $('pageEmpty').hidden = !!p.accounts;
    $('pageEmpty').textContent = p.on ? 'No usernames on this page yet.' : 'Reddit-Posed is off.';
    tiles.hidden = !p.accounts;
    const f = p.filtered;
    const filtered = f.hidden + f.shown + f.highlighted;
    tiles.innerHTML =
        tile(RP.fmtNum(p.accounts), p.accounts === 1 ? 'account' : 'accounts', '', `${p.checked} checked so far`) +
        tile(RP.fmtNum(p.newAccounts), 'new', p.newAccounts ? 'alert' : '', `Younger than ${p.newDays} days`) +
        tile(RP.fmtNum(p.suspended + p.gone), 'suspended or gone', p.suspended + p.gone ? 'danger' : '') +
        tile(RP.fmtNum(filtered), f.highlighted && !f.hidden ? 'highlighted' : 'filtered', filtered ? 'accent' : '', `${f.hidden} hidden, ${f.shown} shown, ${f.highlighted} highlighted`);
    $('pageNote').textContent = p.checked < p.accounts ? `${p.checked} of ${p.accounts} checked` : '';
    $('pauseRow').hidden = false;
    $('pauseTab').checked = !!p.paused;
}

$('pauseTab').addEventListener('change', async (e) => {
    const r = await askTab({ type: 'rp:tabFilters', paused: e.target.checked });
    if (r?.ok) {
        pageInfo = r;
        renderPage();
    }
});

// ---------- profiles, status ----------

$('profileChips').addEventListener('click', async (e) => {
    const b = e.target.closest('button[data-id]');
    if (!b) return;
    const { rpBlocking } = await chrome.storage.local.get('rpBlocking');
    const bk = RP_DEFAULTS.normalizeBlocking(rpBlocking);
    if (!bk.profiles[b.dataset.id]) return;
    bk.active = b.dataset.id;
    await chrome.storage.local.set({ rpBlocking: bk });
    setTimeout(refreshPage, 400);
});

// A radio group: one tab stop, arrow keys move and pick (like native radios).
$('profileChips').addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    const all = [...$('profileChips').querySelectorAll('button[data-id]')];
    const i = all.indexOf(document.activeElement);
    if (i < 0) return;
    e.preventDefault();
    const next = all[(i + step + all.length) % all.length];
    for (const b of all) b.tabIndex = b === next ? 0 : -1;
    next.focus();
    next.click();
});

async function render() {
    const { rpCloud = {}, rpBlocking, rpRate } = await chrome.storage.local.get(['rpCloud', 'rpBlocking', 'rpRate']);
    const s = await getSettings();
    const on = s.enabled !== false;
    $('enabled').checked = on;
    document.body.classList.toggle('is-off', !on);
    $('sub').textContent = on ? 'Account cards for Reddit' : 'Off everywhere';

    const bk = RP_DEFAULTS.normalizeBlocking(rpBlocking);
    const chipsHtml = Object.entries(bk.profiles)
        .map(([id, p]) => {
            const n = p.filters.filter((f) => f.enabled !== false).length;
            return `<button type="button" role="radio" data-id="${esc(id)}" aria-checked="${id === bk.active}" tabindex="${id === bk.active ? 0 : -1}" title="${esc(`${plural(n, 'filter')}, ${p.mode}${p.subs?.length ? `; automatic in ${p.subs.map((x) => `r/${x}`).join(', ')}` : ''}`)}">${esc(p.name)}<em>${n}</em></button>`;
        })
        .join('');
    // Redrawn every 2 s with the page numbers: only touch the chips when they
    // changed, or a focused chip would lose keyboard focus.
    if ($('profileChips').__html !== chipsHtml) {
        const focused = document.activeElement?.closest?.('#profileChips button')?.dataset.id;
        $('profileChips').__html = chipsHtml;
        $('profileChips').innerHTML = chipsHtml;
        if (focused) $('profileChips').querySelector(`[data-id="${CSS.escape(focused)}"]`)?.focus();
    }
    const active = bk.profiles[bk.active];
    const auto = pageInfo?.profile?.auto ? ` · “${pageInfo.profile.name}” applies here` : '';
    $('profNote').textContent = `${active.mode === 'highlight' ? 'Highlight' : 'Hide'}${auto}`;

    const connected = !!(rpCloud.code && rpCloud.ok);
    const cloudOn = connected && rpCloud.enabled !== false;
    $('cloudDot').className = `dot${cloudOn ? '' : ' off'}`;
    $('cloudText').textContent = cloudOn ? `Shared cache · ${rpCloud.label || 'connected'}` : connected ? 'Shared cache paused' : 'Shared cache not connected';
    $('cloudSetup').hidden = connected;

    const now = Date.now();
    let api = 'Reddit API: OK';
    let tone = '';
    if (rpRate?.coolUntil > now) {
        api = `Rate limited, ${Math.ceil((rpRate.coolUntil - now) / 1000)}s`;
        tone = ' bad';
    } else if (rpRate?.at && now - rpRate.at < 600000 && Number.isFinite(rpRate.remaining)) api = `Reddit API: OK · ${Math.floor(rpRate.remaining)} left`;
    $('apiDot').className = `dot${tone}`;
    $('apiText').textContent = api;
    renderUpdate($('update'), rpCloud);
}

async function refreshPage() {
    pageInfo = await askTab({ type: 'rp:pageInfo' });
    if (pageInfo && !pageInfo.ok) pageInfo = null;
    renderPage();
    render();
}

chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && (changes.rpCloud || changes.rpSettings || changes.rpBlocking || changes.rpRate)) render();
});
render();
refreshPage();
setInterval(refreshPage, 2000); // the page keeps loading while the popup is open
send({ type: 'rp:cloudRefresh' }).then(render); // picks up revoked codes and new versions
$('lookup').focus();
