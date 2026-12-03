'use strict';
/* global $, send, getSettings, renderUpdate, plural, applyTheme, UI_THEME_KEY, RP, RP_DEFAULTS, RP_FILTERS */

const VERSION = chrome.runtime.getManifest().version;
const { TYPES, POST_KINDS, LABELS, KARMA, FLAG_COLORS, ageText } = RP_FILTERS;
const CACHE_PREFIXES = ['c:', 'a:', 'm:', 'h:', 's:'];

// ---------- small helpers ----------

// Extra Lucide icons for this page (ISC licence); the rest come from content/util.js.
const PAGE_ICONS = {
    sliders: '<line x1="21" x2="14" y1="4" y2="4"/><line x1="10" x2="3" y1="4" y2="4"/><line x1="21" x2="12" y1="12" y2="12"/><line x1="8" x2="3" y1="12" y2="12"/><line x1="21" x2="16" y1="20" y2="20"/><line x1="12" x2="3" y1="20" y2="20"/><line x1="14" x2="14" y1="2" y2="6"/><line x1="8" x2="8" y1="10" y2="14"/><line x1="16" x2="16" y1="18" y2="22"/>',
    chart: '<line x1="18" x2="18" y1="20" y2="10"/><line x1="12" x2="12" y1="20" y2="4"/><line x1="6" x2="6" y1="20" y2="14"/>',
    cloud: '<path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/>',
    database: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5V19A9 3 0 0 0 21 19V5"/><path d="M3 12A9 3 0 0 0 21 12"/>',
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
    checkCircle: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    hash: '<line x1="4" x2="20" y1="9" y2="9"/><line x1="4" x2="20" y1="15" y2="15"/><line x1="10" x2="8" y1="3" y2="21"/><line x1="16" x2="14" y1="3" y2="21"/>',
    trendingDown: '<polyline points="22 17 13.5 8.5 8.5 13.5 2 7"/><polyline points="16 17 22 17 22 11"/>',
    badgeCheck: '<path d="M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z"/><path d="m9 12 2 2 4-4"/>',
    contact: '<path d="M16 2v2"/><path d="M7 22v-2a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v2"/><path d="M8 2v2"/><circle cx="12" cy="11" r="3"/><rect x="3" y="4" width="18" height="18" rx="2"/>',
    atSign: '<circle cx="12" cy="12" r="4"/><path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8"/>',
    text: '<path d="M17 6.1H3"/><path d="M21 12.1H3"/><path d="M15.1 18H3"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
    flag: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" x2="4" y1="22" y2="15"/>',
    image: '<rect width="18" height="18" x="3" y="3" rx="2" ry="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>',
    chevronRight: '<path d="m9 18 6-6-6-6"/>',
    chevronLeft: '<path d="m15 18-6-6 6-6"/>',
    plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
    pencil: '<path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/>',
    trash: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" x2="12" y1="3" y2="15"/>'
};

function svg(name, size = 18) {
    const body = PAGE_ICONS[name];
    if (!body) return RP.icon(name, size);
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;
}

function fillIcons(root = document) {
    for (const node of root.querySelectorAll('[data-icon]:empty')) node.innerHTML = svg(node.dataset.icon, Number(node.dataset.size) || 18);
}

function el(tag, props = {}, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
        if (v == null || v === false) continue;
        if (k === 'style') node.style.cssText = v;
        else if (k === 'html') node.innerHTML = v;
        else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
        else if (k in node && typeof v !== 'string') node[k] = v;
        else if (k === 'className' || k === 'textContent' || k === 'value' || k === 'type' || k === 'placeholder') node[k] = v;
        else node.setAttribute(k, v === true ? '' : v);
    }
    node.append(...children.flat().filter((c) => c != null && c !== false));
    return node;
}
const icon = (name, size) => el('span', { 'data-icon': name, html: svg(name, size) });

function toggle(checked, label, onChange, disabled = false) {
    const input = el('input', { type: 'checkbox', 'aria-label': label });
    input.checked = !!checked;
    input.disabled = disabled;
    input.addEventListener('change', () => onChange(input.checked));
    return el('label', { className: 'toggle' }, input, el('span', { className: 'slider' }));
}

function row(label, hint, control, extraClass = '') {
    return el('div', { className: `row ${extraClass}`.trim() }, el('div', { className: 'info' }, el('span', { className: 'label' }, label), hint ? el('span', { className: 'hint' }, hint) : null), control);
}

let toastTimer = 0;
function toast(text, bad = false) {
    const t = $('toast');
    t.textContent = text;
    t.classList.toggle('bad', bad);
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
}

function ago(ms) {
    if (!(ms > 1.5e12) || ms > Date.now() + 86400000) return '';
    const d = (Date.now() - ms) / 86400000;
    if (d < 1 / 24) return 'just now';
    if (d < 1) return `${Math.floor(d * 24)}h ago`;
    if (d < 30) return `${Math.floor(d)}d ago`;
    if (d < 365) return `${Math.floor(d / 30.44)}mo ago`;
    return `${Math.floor(d / 365.25)}y ago`;
}
const durationText = (days) => ({ 1: '1 day', 7: '1 week', 14: '2 weeks', 30: '30 days', 90: '3 months' })[days] || `${days} days`;
const fmtDay = (ms) => new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(ms));
const n = (v) => Number(v || 0).toLocaleString();

const profileLink = (name) =>
    el('a', { href: `https://www.reddit.com/user/${encodeURIComponent(name)}/`, target: '_blank', rel: 'noopener', className: 'who', title: `Open u/${name} on Reddit` }, `u/${name}`);

// ---------- navigation ----------

const PANELS = ['general', 'display', 'blocking', 'stats', 'cloud', 'data', 'tags', 'about'];

let currentPanel = 'general';

function showPanel(name, { focus = false } = {}) {
    if (!PANELS.includes(name)) name = 'general';
    currentPanel = name;
    for (const p of PANELS) $(`panel-${p}`).hidden = p !== name;
    for (const b of document.querySelectorAll('.nav-item')) {
        if (b.dataset.panel === name) b.setAttribute('aria-current', 'page');
        else b.removeAttribute('aria-current');
    }
    if (location.hash.slice(1) !== name && location.hash !== '#whats-new') history.replaceState(null, '', `#${name}`);
    if (name === 'stats') renderStats();
    if (name === 'data') renderCacheStats();
    if (focus) $(`panel-${name}`).querySelector('.title')?.scrollIntoView({ block: 'nearest' });
}

for (const b of document.querySelectorAll('.nav-item')) b.addEventListener('click', () => showPanel(b.dataset.panel, { focus: true }));
for (const b of document.querySelectorAll('[data-goto]')) b.addEventListener('click', () => showPanel(b.dataset.goto, { focus: true }));
window.addEventListener('hashchange', () => {
    const h = location.hash.slice(1);
    if (PANELS.includes(h)) showPanel(h);
});

// ---------- settings ----------

let settings = { ...RP_DEFAULTS.SETTINGS };

async function saveSetting(key, value) {
    const { rpSettings } = await chrome.storage.local.get('rpSettings');
    await chrome.storage.local.set({ rpSettings: { ...(rpSettings || {}), [key]: value } });
}

function renderSettings() {
    for (const input of document.querySelectorAll('[data-setting]')) {
        const v = settings[input.dataset.setting];
        if (input.type === 'checkbox') input.checked = !!v;
        else input.value = String(v);
        const needs = input.dataset.needs;
        const off = !settings.enabled && input.dataset.setting !== 'enabled';
        input.disabled = off || (needs ? !settings[needs] : false);
        input.closest('.row')?.classList.toggle('dim', input.disabled);
    }
    paintPreview();
    renderApiStatus();
    renderAccents();
    if (!$('panel-data').hidden) renderCacheStats(); // cache duration text
}

// Accent swatches (Display → Look). The page itself follows right away.
function renderAccents() {
    const box = $('accentPicker');
    const light = document.documentElement.dataset.theme === 'light';
    if (!box.childElementCount) {
        for (const [id, a] of Object.entries(RP_DEFAULTS.ACCENTS)) {
            const b = el('button', { type: 'button', className: 'swatch-btn', role: 'radio', title: a.label, 'aria-label': a.label, 'data-id': id }, el('span', {}));
            b.addEventListener('click', () => {
                settings.accent = id;
                applyAccent(id);
                renderSettings();
                saveSetting('accent', id);
            });
            box.append(b);
        }
    }
    for (const b of box.children) {
        const a = RP_DEFAULTS.ACCENTS[b.dataset.id];
        b.style.setProperty('--c', light ? a.light : a.dark);
        b.style.setProperty('--ink', light ? '#ffffff' : a.inkDark);
        b.setAttribute('aria-checked', String((settings.accent || 'teal') === b.dataset.id));
        b.disabled = !settings.enabled;
    }
}

for (const input of document.querySelectorAll('[data-setting]')) {
    input.addEventListener('change', () => {
        const key = input.dataset.setting;
        const value = input.type === 'checkbox' ? input.checked : input.dataset.type === 'number' ? Number(input.value) : input.value;
        settings[key] = value;
        renderSettings();
        saveSetting(key, value);
    });
}

chrome.storage.local.get(UI_THEME_KEY).then((r) => ($('uiTheme').value = r[UI_THEME_KEY] || 'dark'));
$('uiTheme').addEventListener('change', (e) => {
    applyTheme(e.target.value);
    chrome.storage.local.set({ [UI_THEME_KEY]: e.target.value });
    paintPreview();
    renderAccents();
});

// ---------- badge preview (the real badge styles from content/styles.js) ----------

let previewHost = null;
function paintPreview() {
    if (!previewHost) {
        previewHost = document.createElement('span');
        previewHost.className = 'rp-badge-host';
        previewHost.attachShadow({ mode: 'open' }).innerHTML = `<style>${RP.BADGE_CSS}</style><span class="main" data-tone=""><span class="ico"></span><span class="age"></span><span class="karma"></span><span class="utags"></span><span class="fl"></span></span>`;
        $('badgePreview').append(previewHost);
    }
    const s = settings;
    const root = previewHost.shadowRoot;
    previewHost.setAttribute('data-theme', document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');
    previewHost.dataset.size = s.badgeSize;
    previewHost.dataset.bg = s.badgeBg ? 'on' : 'off';
    const main = root.querySelector('.main');
    main.dataset.tone = 21 < s.newDays ? 'new' : '';
    const ico = root.querySelector('.ico');
    ico.hidden = !s.badgeIcon;
    ico.innerHTML = RP.icon('cake', 12);
    root.querySelector('.age').textContent = s.autoAge ? '3w' : '';
    root.querySelector('.karma').textContent = s.badgeKarma && s.autoAge ? '1.2K' : '';
    root.querySelector('.utags').innerHTML = s.badgeTags ? RP.tagChip('helpful') : '';
    root.querySelector('.fl').innerHTML = s.badgeFlags ? `${RP.icon('flag', 10)}<span>2</span>` : '';
    const on = s.enabled && s.badges;
    $('badgePreviewWrap').style.opacity = on ? '' : '.45';
    $('badgePreviewWrap').setAttribute('aria-label', on ? 'Badge preview' : 'Badge preview (badges are off)');
}

// ---------- Reddit API status ----------

let rate = null;
function renderApiStatus() {
    const box = $('apiStatus');
    const now = Date.now();
    let cls = '';
    let title = 'Reddit API: OK';
    let detail = 'No rate limits active';
    let ic = 'checkCircle';
    if (!settings.enabled) {
        cls = 'off';
        title = 'Reddit-Posed is off';
        detail = 'Turn it back on under General.';
        ic = 'info';
    } else if (rate?.coolUntil > now) {
        cls = 'limited';
        title = 'Rate Limited';
        detail = `Reddit asked for a pause. Lookups resume in ${Math.ceil((rate.coolUntil - now) / 1000)}s; cards still open from the cache.`;
        ic = 'alert';
    } else if (rate?.at && now - rate.at < 10 * 60 * 1000 && Number.isFinite(rate.remaining)) {
        const resetIn = rate.resetAt > now ? Math.ceil((rate.resetAt - now) / 1000) : 0;
        if (rate.remaining < 5 && resetIn) {
            cls = 'limited';
            title = 'Near the limit';
            detail = `${Math.max(0, Math.floor(rate.remaining))} requests left; badges wait ${resetIn}s for Reddit’s window to reset.`;
            ic = 'alert';
        } else {
            detail = `No rate limits active · ${Math.floor(rate.remaining)} requests left in this window${resetIn ? `, resets in ${resetIn}s` : ''}`;
        }
    } else {
        cls = 'idle';
        detail = 'No lookups in the last 10 minutes. This updates while Reddit is open.';
    }
    box.className = `api-status ${cls}`.trim();
    $('apiTitle').textContent = title;
    $('apiDetail').textContent = detail;
    const iconBox = box.querySelector('.api-icon');
    if (iconBox.dataset.icon !== ic || !iconBox.innerHTML) {
        iconBox.dataset.icon = ic;
        iconBox.innerHTML = svg(ic, 18);
    }
}
setInterval(renderApiStatus, 1000);

// =====================================================================
// Blocking
// =====================================================================

let bk = RP_DEFAULTS.defaultBlocking();
let hiddenAccounts = {};
const ui = { tab: 'add', editing: null, profileForm: null, subsForm: false, error: '' };

const activeProfile = () => bk.profiles[bk.active];

async function saveBlocking() {
    bk = RP_DEFAULTS.normalizeBlocking(bk);
    await chrome.storage.local.set({ rpBlocking: bk });
}

// Lists typed one per line or comma separated. /regex/ lines stay whole.
function parseList(text, cleanFn = (s) => s) {
    const out = [];
    for (const line of String(text || '').split('\n')) {
        const t = line.trim();
        if (!t) continue;
        const parts = /^\/.+\/[a-z]*$/i.test(t) ? [t] : t.split(',');
        for (const p of parts) {
            const v = cleanFn(p.trim());
            if (v && !out.includes(v)) out.push(v);
        }
    }
    return out;
}
const cleanSub = (s) => s.replace(/^\/?r\//i, '').replace(/\/.*$/, '').trim().toLowerCase();
const cleanUser = (s) => s.replace(/^\/?(?:u|user)\//i, '').replace(/^@/, '').replace(/\/.*$/, '').trim();
const validSub = (s) => /^[a-z0-9_]{2,21}$/i.test(s);
const validUser = (s) => /^[\w-]{1,32}$/.test(s);
// /pattern/ entries that won't compile are skipped when filtering; say so here instead.
function checkPatterns(words) {
    for (const w of words) {
        const m = w.match(/^\/(.+)\/[a-z]*$/i);
        if (!m) continue;
        try {
            new RegExp(m[1], 'i');
        } catch {
            throw new Error(`Not a valid pattern: ${w}`);
        }
    }
    return words;
}

function renderBlocking() {
    const panel = $('panel-blocking');
    const p = activeProfile();
    const f = p.filters;

    // Header: title, profile bar, Hide/Highlight.
    const select = el('select', { className: 'select', 'aria-label': 'Filter profile' }, ...Object.entries(bk.profiles).map(([id, pr]) => el('option', { value: id }, pr.name)));
    select.value = bk.active;
    select.addEventListener('change', async () => {
        bk.active = select.value;
        ui.editing = null;
        ui.subsForm = false;
        await saveBlocking();
        renderBlocking();
        toast(`Switched to “${activeProfile().name}”`);
    });

    let bar;
    if (ui.profileForm) {
        const input = el('input', { className: 'input', value: ui.profileForm.mode === 'rename' ? p.name : '', placeholder: 'Profile name', maxlength: '40', 'aria-label': 'Profile name' });
        const submit = async (e) => {
            e.preventDefault();
            const name = input.value.trim().slice(0, 40);
            if (!name) return input.focus();
            if (ui.profileForm.mode === 'rename') {
                const prof = bk.profiles[ui.profileForm.id];
                if (prof) prof.name = name;
            }
            else {
                const id = RP_DEFAULTS.newId();
                bk.profiles[id] = { name, mode: 'hide', filters: [], subs: [] };
                bk.active = id;
            }
            ui.profileForm = null;
            await saveBlocking();
            renderBlocking();
        };
        bar = el(
            'form',
            { className: 'profile-bar', onsubmit: submit },
            el('span', {}, ui.profileForm.mode === 'rename' ? 'Rename' : 'New profile'),
            input,
            el('button', { type: 'submit', className: 'btn btn-primary btn-small' }, 'Save'),
            el('button', { type: 'button', className: 'text-btn', onclick: () => ((ui.profileForm = null), renderBlocking()) }, 'Cancel')
        );
        setTimeout(() => input.focus(), 0);
    } else {
        const single = Object.keys(bk.profiles).length < 2;
        bar = el(
            'div',
            { className: 'profile-bar' },
            el('span', {}, 'Profile'),
            select,
            el('span', { className: 'divider' }),
            el('button', { type: 'button', className: 'text-btn', onclick: () => ((ui.profileForm = { mode: 'new', id: bk.active }), renderBlocking()) }, icon('plus', 16), 'New'),
            el('button', { type: 'button', className: 'text-btn', onclick: () => ((ui.profileForm = { mode: 'rename', id: bk.active }), renderBlocking()) }, 'Rename'),
            el(
                'button',
                {
                    type: 'button',
                    className: 'text-btn',
                    title: 'Use this profile automatically in chosen communities',
                    'aria-expanded': String(!!ui.subsForm),
                    onclick: () => ((ui.subsForm = !ui.subsForm), renderBlocking())
                },
                icon('hash', 16),
                'Communities'
            ),
            el(
                'button',
                {
                    type: 'button',
                    className: 'text-btn',
                    disabled: single,
                    title: single ? 'Keep at least one profile' : '',
                    onclick: async () => {
                        if (!confirm(`Delete the profile “${p.name}” and its ${plural(f.length, 'filter')}?`)) return;
                        delete bk.profiles[bk.active];
                        bk.active = Object.keys(bk.profiles)[0];
                        ui.editing = null;
                        ui.subsForm = false; // it was editing the deleted profile's communities
                        await saveBlocking();
                        renderBlocking();
                    }
                },
                'Delete'
            )
        );
    }

    const modeBtn = (mode, label) =>
        el(
            'button',
            {
                type: 'button',
                'aria-pressed': String(p.mode === mode),
                onclick: async () => {
                    p.mode = mode;
                    await saveBlocking();
                    renderBlocking();
                }
            },
            label
        );

    const head = el(
        'div',
        { className: 'bk-head' },
        el(
            'div',
            {},
            el('h2', { className: 'title' }, icon('shield'), 'Blocking'),
            el('p', { className: 'desc' }, 'Choose what appears in your feed. Filters live in profiles, so you can keep a strict set and a relaxed one and switch in a click.'),
            bar,
            ui.subsForm ? subsForm(p) : autoSubsLine(p)
        ),
        el('div', { className: 'mode' }, el('span', {}, 'Matching posts'), el('div', { className: 'segmented', role: 'group', 'aria-label': 'What happens to matching posts' }, modeBtn('hide', 'Hide'), modeBtn('highlight', 'Highlight')))
    );

    const tab = (id, label, count) =>
        el(
            'button',
            {
                type: 'button',
                className: 'tab',
                role: 'tab',
                'aria-selected': String(ui.tab === id),
                onclick: () => {
                    ui.tab = id;
                    ui.editing = null;
                    renderBlocking();
                }
            },
            label,
            count != null ? el('em', {}, String(count)) : null
        );
    const always = bk.alwaysShow.users.length + bk.alwaysShow.subs.length;
    const tabs = el('div', { className: 'tabs', role: 'tablist' }, tab('add', 'Add filter'), tab('saved', 'Saved filters', f.length), tab('always', 'Always Show', always), tab('behavior', 'Behavior'));

    let body;
    if (ui.editing) body = renderEditor();
    else if (ui.tab === 'saved') body = renderSaved();
    else if (ui.tab === 'always') body = renderAlways();
    else if (ui.tab === 'behavior') body = renderBehavior();
    else body = renderAddGrid();

    panel.replaceChildren(head, tabs, body);
    fillIcons(panel);
}

// "Used automatically in r/a, r/b": a profile can claim communities.
function autoSubsLine(p) {
    if (!p.subs?.length) return null;
    return el(
        'div',
        { className: 'auto-subs' },
        icon('hash', 14),
        `“${p.name}” is used automatically in`,
        ...p.subs.map((s) => el('span', { className: 'chip' }, `r/${s}`))
    );
}

function subsForm(p) {
    const pid = bk.active; // the profile this form edits, even if another becomes active meanwhile
    const ta = el('textarea', { className: 'input', placeholder: 'politics\nr/news', 'aria-label': 'Communities for this profile', spellcheck: 'false', value: (p.subs || []).join('\n') });
    const err = el('p', { className: 'error', role: 'alert', hidden: true });
    const save = async (e) => {
        e.preventDefault();
        const list = parseList(ta.value, cleanSub);
        const bad = list.filter((s) => !validSub(s));
        const taken = list.filter((s) => Object.entries(bk.profiles).some(([id, o]) => id !== pid && o.subs?.includes(s)));
        if (bad.length || taken.length) {
            err.textContent = bad.length
                ? `Not a community name: ${bad.slice(0, 3).join(', ')}`
                : `Already used by another profile: ${taken.slice(0, 3).map((x) => `r/${x}`).join(', ')}. A community can belong to one profile.`;
            err.hidden = false;
            return;
        }
        const prof = bk.profiles[pid];
        if (!prof) {
            err.textContent = 'That profile was deleted in another window.';
            err.hidden = false;
            return;
        }
        prof.subs = list;
        ui.subsForm = false;
        await saveBlocking();
        renderBlocking();
        toast(list.length ? `“${prof.name}” now applies in ${plural(list.length, 'community').replace(/ys$/, 'ies')}` : 'Automatic communities cleared');
    };
    setTimeout(() => ta.focus(), 0);
    return el(
        'form',
        { className: 'subs-form', onsubmit: save },
        el('span', { className: 'label' }, `Use “${p.name}” automatically in`),
        ta,
        el('span', { className: 'hint' }, 'One per line or comma separated. Posts and comments in these communities use this profile’s filters and Hide/Highlight choice, whichever profile is active. Everywhere else, the active profile applies. Leave empty to turn this off.'),
        err,
        el('div', { className: 'btn-group' }, el('button', { type: 'submit', className: 'btn btn-primary btn-small' }, 'Save'), el('button', { type: 'button', className: 'btn btn-small', onclick: () => ((ui.subsForm = false), renderBlocking()) }, 'Cancel'))
    );
}

function renderAddGrid() {
    const cards = Object.entries(TYPES).map(([type, t]) =>
        el(
            'button',
            { type: 'button', className: 'filter-card', onclick: () => openEditor(type) },
            icon(t.icon, 20),
            el('span', { className: 'fc-text' }, el('b', {}, t.title, t.account ? el('span', { className: 'fc-tag', title: 'Uses the author’s profile, loaded as you scroll' }, 'PROFILE') : null), el('small', {}, t.blurb)),
            el('span', { className: 'chev' }, icon('chevronRight', 18))
        )
    );
    return el(
        'div',
        {},
        el('h3', { className: 'bk-section-title' }, 'Add a filter'),
        el('p', { className: 'section-hint' }, `Choose what to match. Matching posts are ${activeProfile().mode === 'highlight' ? 'highlighted' : 'hidden'} in “${activeProfile().name}”; switch with Hide or Highlight above.`),
        el('div', { className: 'cards' }, cards)
    );
}

// `prefill` starts a new filter with some fields set (Your Tags → "Filter these accounts").
function openEditor(type, existing = null, prefill = null) {
    ui.editing = { type, draft: existing ? structuredClone(existing) : { type, enabled: true, scope: 'both', ...(prefill || {}) }, isNew: !existing, profileId: bk.active };
    ui.error = '';
    renderBlocking();
    $('panel-blocking').querySelector('.editor textarea, .editor input:not([type="radio"])')?.focus();
}

function renderEditor() {
    const { type, draft, isNew } = ui.editing;
    const t = TYPES[type];
    const fields = [];
    const textArea = (value, placeholder, label) => el('textarea', { className: 'input', placeholder, 'aria-label': label, spellcheck: 'false', value: (value || []).join('\n') });
    const check = (obj, key, label, def = false) => {
        const input = el('input', { type: 'checkbox' });
        obj[key] ??= def; // what you see is what gets saved
        input.checked = obj[key];
        input.addEventListener('change', () => (obj[key] = input.checked));
        return el('label', { className: 'check' }, input, label);
    };
    const field = (label, hint, ...controls) => el('div', { className: 'field' }, el('span', { className: 'label' }, label), ...controls, hint ? el('span', { className: 'hint' }, hint) : null);
    let collect = () => {};
    let scoped = true;

    switch (type) {
        case 'communities': {
            const ta = textArea(draft.subs, 'AskReddit\nr/pics, worldnews', 'Communities');
            fields.push(field('Communities', 'One per line or comma separated, with or without “r/”. Inside one of these communities (r/name) its filter is skipped unless you turn that off in Behavior.', ta));
            collect = () => {
                const all = parseList(ta.value, cleanSub);
                const bad = all.filter((s) => !validSub(s));
                if (bad.length) throw new Error(`Not a community name: ${bad.slice(0, 3).join(', ')}`);
                if (!all.length) throw new Error('Add at least one community.');
                draft.subs = all;
            };
            break;
        }
        case 'accounts': {
            const ta = textArea(draft.users, 'spez\nu/example', 'Usernames');
            fields.push(field('Usernames', 'One per line or comma separated, with or without “u/”. For a single account you can also use Hide on its card.', ta));
            collect = () => {
                const all = parseList(ta.value, cleanUser);
                const bad = all.filter((s) => !validUser(s));
                if (bad.length) throw new Error(`Not a Reddit username: ${bad.slice(0, 3).join(', ')}`);
                if (!all.length) throw new Error('Add at least one username.');
                draft.users = all.map((u) => u.toLowerCase());
            };
            break;
        }
        case 'age': {
            const days = draft.days || 30;
            // Show 30 as "30 days", not "1 months"; bigger round numbers in months or years.
            const unit = days % 365 === 0 ? 365 : days >= 60 && days % 30 === 0 ? 30 : 1;
            const num = el('input', { className: 'input', type: 'number', min: '1', max: '9999', value: String(days / unit), 'aria-label': 'Amount' });
            const sel = el('select', { className: 'select', 'aria-label': 'Unit' }, el('option', { value: '1' }, 'days'), el('option', { value: '30' }, 'months'), el('option', { value: '365' }, 'years'));
            sel.value = String(unit);
            fields.push(field('Accounts younger than', 'Suspended accounts count too, once Reddit-Posed knows their creation date.', el('div', { className: 'inline' }, num, sel)));
            collect = () => {
                const v = Math.round(Number(num.value) * Number(sel.value));
                if (!(v >= 1)) throw new Error('Enter an age of at least one day.');
                draft.days = v;
            };
            break;
        }
        case 'karma': {
            const sel = el('select', { className: 'select', 'aria-label': 'Karma type' }, ...Object.entries(KARMA).map(([k, v]) => el('option', { value: k }, v)));
            sel.value = draft.metric || 'total';
            const num = el('input', { className: 'input', type: 'number', step: '1', value: String(draft.below ?? 10), 'aria-label': 'Below' });
            fields.push(field('Match accounts with', 'Use 0 to match negative karma only.', el('div', { className: 'inline' }, sel, el('span', {}, 'below'), num)));
            collect = () => {
                if (!Number.isFinite(Number(num.value)) || num.value === '') throw new Error('Enter a number.');
                draft.metric = sel.value;
                draft.below = Math.round(Number(num.value));
            };
            break;
        }
        case 'status': {
            fields.push(
                field(
                    'Authors who are',
                    'Reddit shows deleted and shadowbanned accounts the same way, so they share one option.',
                    el('div', { className: 'checks' }, check(draft, 'suspended', 'Suspended by Reddit', true), check(draft, 'missing', 'Deleted or shadowbanned'))
                )
            );
            collect = () => {
                if (!draft.suspended && !draft.missing) throw new Error('Pick at least one status.');
            };
            break;
        }
        case 'labels': {
            draft.labels ||= {};
            fields.push(
                field(
                    'Accounts that have any of',
                    '“Default avatar” means the profile still uses one of Reddit’s stock Snoo pictures.',
                    el('div', { className: 'checks' }, ...Object.entries(LABELS).map(([k, v]) => check(draft.labels, k, v)))
                )
            );
            collect = () => {
                if (!Object.values(draft.labels).some(Boolean)) throw new Error('Pick at least one label.');
            };
            break;
        }
        case 'profile': {
            const ta = textArea(draft.words, 'crypto\n🚀\n/onlyf\\w+/', 'Words');
            fields.push(field('Words, phrases or emoji', 'One per line or comma separated. Words match whole words; wrap a line in slashes for a pattern, like /promo\\d+/.', ta));
            fields.push(field('Look in', null, el('div', { className: 'checks' }, check(draft, 'inName', 'Display name', true), check(draft, 'inBio', 'Bio (profile description)', true))));
            collect = () => {
                draft.words = checkPatterns(parseList(ta.value));
                if (!draft.words.length) throw new Error('Add at least one word.');
                if (draft.inName === false && draft.inBio === false) throw new Error('Pick where to look.');
            };
            break;
        }
        case 'username': {
            const digits = el('select', { className: 'select', 'aria-label': 'Trailing digits' }, el('option', { value: '0' }, 'Off'), ...[3, 4, 5, 6].map((d) => el('option', { value: String(d) }, `${d} or more`)));
            digits.value = String(draft.digits || 0);
            const ta = textArea(draft.words, 'bot\n/^throwaway/', 'Words in usernames');
            fields.push(field('Reddit’s suggested names', null, el('div', { className: 'checks' }, check(draft, 'generated', 'Auto-generated, like Ok_Sector_5541 or Born-Pea-1234'))));
            fields.push(field('Ending in digits', 'Matches names like throwaway83920.', digits));
            fields.push(field('Words or patterns', 'Optional. Matched anywhere in the username, without case.', ta));
            collect = () => {
                draft.digits = Number(digits.value);
                draft.words = checkPatterns(parseList(ta.value));
                if (!draft.generated && !draft.digits && !draft.words.length) throw new Error('Pick a pattern or add a word.');
            };
            break;
        }
        case 'keywords': {
            const ta = textArea(draft.words, 'spoiler\nbreaking news\n/\\bAMA\\b/', 'Keywords');
            fields.push(field('Words or phrases', 'One per line or comma separated. Words match whole words; wrap a line in slashes for a pattern.', ta));
            fields.push(
                field(
                    'Look in',
                    'Post text is read where Reddit shows it, such as previews in feeds and the opened post.',
                    el('div', { className: 'checks' }, check(draft, 'inTitles', 'Post titles', true), check(draft, 'inText', 'Post text', true), check(draft, 'inComments', 'Comments', true))
                )
            );
            scoped = false;
            collect = () => {
                draft.words = checkPatterns(parseList(ta.value));
                if (!draft.words.length) throw new Error('Add at least one word.');
                if (draft.inTitles === false && draft.inText === false && draft.inComments === false) throw new Error('Pick where to look.');
            };
            break;
        }
        case 'domains': {
            const ta = textArea(draft.domains, 'example.com\nyoutube.com/shorts', 'Domains');
            fields.push(field('Websites or URLs', 'A domain covers its subdomains (example.com matches news.example.com). An entry with a path matches URLs that start with it.', ta));
            scoped = false;
            collect = () => {
                draft.domains = parseList(ta.value, (s) => s.toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/+$/, ''));
                if (!draft.domains.length) throw new Error('Add at least one domain.');
            };
            break;
        }
        case 'flair': {
            const ta = textArea(draft.words, 'Meme\nShitpost', 'Flair words');
            fields.push(field('Flair words', 'Matched against the flair text a post is tagged with in its community.', ta));
            scoped = false;
            collect = () => {
                draft.words = checkPatterns(parseList(ta.value));
                if (!draft.words.length) throw new Error('Add at least one word.');
            };
            break;
        }
        case 'tags': {
            const ta = textArea(draft.tags, 'bot\ntroll', 'Tags');
            // Your existing tags, one click to add.
            const pick = knownTags.length
                ? el(
                      'div',
                      { className: 'chips' },
                      ...knownTags.slice(0, 30).map((t) =>
                          el(
                              'button',
                              {
                                  type: 'button',
                                  className: 'ut',
                                  style: `--h:${RP.tagHue(t)};padding:0 8px;cursor:pointer`,
                                  title: `Add “${t}”`,
                                  onclick: () => {
                                      const have = parseList(ta.value).map((x) => x.toLowerCase());
                                      if (!have.includes(t.toLowerCase())) ta.value = [...parseList(ta.value), t].join('\n');
                                  }
                              },
                              el('span', { className: 'ut-t' }, t)
                          )
                      )
                  )
                : el('p', { className: 'hint' }, 'You haven’t tagged anyone yet. Tag accounts from their card, then come back.');
            fields.push(field('Accounts tagged with any of', 'One per line or comma separated, any case. Tagging or untagging someone takes effect right away.', ta, pick));
            collect = () => {
                draft.tags = parseList(ta.value, (s) => s.replace(/[\s,]+/g, ' ').trim().slice(0, 32));
                if (!draft.tags.length) throw new Error('Add at least one tag.');
            };
            break;
        }
        case 'flagged': {
            const ta = textArea(draft.subs, 'hasan_piker\nr/fauxmoi', 'Communities');
            // Communities you've flagged accounts in, most accounts first: one click to add.
            const pick = knownSubs.length
                ? el(
                      'div',
                      { className: 'chips' },
                      ...knownSubs.slice(0, 30).map(({ sub, name, n: count }) =>
                          el(
                              'button',
                              {
                                  type: 'button',
                                  className: 'fchip pick',
                                  title: `Add r/${name} (${plural(count, 'account')})`,
                                  onclick: () => {
                                      const have = parseList(ta.value, cleanSub).map((x) => x.toLowerCase());
                                      if (!have.includes(sub)) ta.value = [...parseList(ta.value), name].join('\n');
                                  }
                              },
                              icon('flag', 12),
                              el('span', { className: 'ut-t' }, `r/${name}`),
                              el('em', {}, String(count))
                          )
                      )
                  )
                : el('p', { className: 'hint' }, 'No flagged communities yet. Flag one from a card’s Top communities, or let SnarkScan find them.');
            const any = check(draft, 'any', 'Any account with a flagged community');
            const sync = () => {
                ta.disabled = !!draft.any;
                pick.style.opacity = draft.any ? '.45' : '';
            };
            any.querySelector('input').addEventListener('change', sync);
            sync();
            fields.push(
                field(
                    'Accounts flagged in any of',
                    'One per line or comma separated, with or without “r/”. Matches communities on the account’s card under Top communities, flagged by you or found by SnarkScan. Flagging or removing one takes effect right away.',
                    ta,
                    pick,
                    el('div', { className: 'checks' }, any)
                )
            );
            // The colour the badge's flag turns (and the highlight) when this filter matches.
            if (!Object.hasOwn(FLAG_COLORS, draft.color)) draft.color = 'amber';
            const preview = el('span', { className: 'flag-preview' });
            const paintPreview = () => {
                preview.style.setProperty('--sw', FLAG_COLORS[draft.color].hex);
                preview.innerHTML = `${svg('flag', 12)}<span>3</span>`;
            };
            const swatches = el(
                'div',
                { className: 'flag-swatches', role: 'radiogroup', 'aria-label': 'Flag colour' },
                ...Object.entries(FLAG_COLORS).map(([k, c]) => {
                    const b = el('button', {
                        type: 'button',
                        className: 'flag-swatch',
                        role: 'radio',
                        title: c.label,
                        'aria-label': c.label,
                        'aria-checked': String(draft.color === k),
                        style: `--sw:${c.hex}`,
                        onclick: () => {
                            draft.color = k;
                            for (const o of swatches.children) o.setAttribute('aria-checked', String(o === b));
                            paintPreview();
                        }
                    });
                    return b;
                })
            );
            paintPreview();
            fields.push(
                field(
                    'Flag colour',
                    'When this filter matches, the flag on the badge turns this colour instead of showing the filter shield. In Highlight mode that’s all it does: the post or comment isn’t highlighted. If several of these filters match, the one for the account’s main community (first on its card) picks the colour.',
                    el('div', { className: 'inline' }, swatches, preview)
                )
            );
            collect = () => {
                if (draft.any) {
                    draft.subs = [];
                    return;
                }
                const all = parseList(ta.value, cleanSub);
                const bad = all.filter((s) => !validSub(s));
                if (bad.length) throw new Error(`Not a community name: ${bad.slice(0, 3).join(', ')}`);
                if (!all.length) throw new Error('Add at least one community, or tick “Any account with a flagged community”.');
                draft.subs = all.map((s) => s.toLowerCase());
            };
            break;
        }
        case 'activity': {
            const S = RP_DEFAULTS.SIGNALS;
            const years = el('input', { className: 'input', type: 'number', min: '1', max: '20', value: String(draft.oldYears ?? S.oldYears), 'aria-label': 'Minimum age in years' });
            const karma = el('input', { className: 'input', type: 'number', min: '1', value: String(draft.oldMaxKarma ?? S.oldMaxKarma), 'aria-label': 'Karma below' });
            fields.push(
                field(
                    'From a card you opened',
                    `Both need the account’s recent posts and comments, which Reddit-Posed fetches when you open its card (kept for ${durationText(settings.cacheDays || 30)}). Accounts you haven’t opened aren’t matched.`,
                    el(
                        'div',
                        { className: 'checks' },
                        check(draft, 'revived', `Revived: silent ${S.reviveGapDays / 365} year or more, active again within ${Math.round(S.reviveRecentDays / 30)} months`),
                        check(draft, 'hides', 'Hides activity: no public posts or comments despite karma')
                    )
                )
            );
            fields.push(
                field(
                    'From the profile alone',
                    'Works for every account with a badge. Lurkers who rarely post match too, so Highlight may suit this better than Hide.',
                    el('div', { className: 'checks' }, check(draft, 'oldLow', 'Old account with little karma')),
                    el('div', { className: 'inline', style: 'margin-top:8px' }, el('span', {}, 'At least'), years, el('span', {}, 'years old, with under'), karma, el('span', {}, 'karma'))
                )
            );
            collect = () => {
                if (!draft.revived && !draft.hides && !draft.oldLow) throw new Error('Pick at least one pattern.');
                const y = Number(years.value);
                const k = Number(karma.value);
                if (draft.oldLow && !(y >= 1 && k >= 1)) throw new Error('Enter an age of at least 1 year and karma of at least 1.');
                draft.oldYears = Math.round(y) || S.oldYears;
                draft.oldMaxKarma = Math.round(k) || S.oldMaxKarma;
            };
            break;
        }
        case 'postTypes': {
            draft.kinds ||= {};
            fields.push(field('Posts that are', 'Promoted posts are Reddit’s ads in your feed.', el('div', { className: 'checks' }, ...Object.entries(POST_KINDS).map(([k, v]) => check(draft.kinds, k, v)))));
            scoped = false;
            collect = () => {
                if (!Object.values(draft.kinds).some(Boolean)) throw new Error('Pick at least one type.');
            };
            break;
        }
    }

    if (scoped) {
        const scope = el(
            'div',
            { className: 'scope', role: 'radiogroup', 'aria-label': 'Apply to' },
            ...[
                ['both', 'Posts and comments'],
                ['posts', 'Posts only'],
                ['comments', 'Comments only']
            ].map(([v, label]) => {
                const input = el('input', { type: 'radio', name: 'scope', value: v });
                input.checked = (draft.scope || 'both') === v;
                input.addEventListener('change', () => (draft.scope = v));
                return el('label', {}, input, label);
            })
        );
        fields.push(field('Apply to', null, scope));
    } else draft.scope = type === 'keywords' ? 'both' : 'posts';

    const note =
        t.account && !settings.autoAge
            ? el('p', { className: 'editor-note' }, 'This filter needs each author’s profile. Reddit-Posed loads profiles for posts on screen while any profile filter is on, even with “Show Account Age” off.')
            : t.account
              ? el('p', { className: 'section-hint' }, 'Applies as each author’s profile loads, usually a moment after a post scrolls into view.')
              : null;

    const err = el('p', { className: 'error', role: 'alert' }, ui.error || '');
    err.hidden = !ui.error;

    const save = async () => {
        try {
            collect();
        } catch (e) {
            ui.error = e.message;
            err.textContent = e.message;
            err.hidden = false;
            return;
        }
        // Into the profile the editor was opened for, in the latest copy.
        const list = (bk.profiles[ui.editing.profileId] || activeProfile()).filters;
        if (isNew) list.push({ ...draft, id: RP_DEFAULTS.newId(), createdAt: Date.now() });
        else {
            const i = list.findIndex((x) => x.id === draft.id);
            if (i >= 0) list[i] = draft;
        }
        ui.editing = null;
        ui.tab = 'saved';
        await saveBlocking();
        renderBlocking();
        toast(isNew ? 'Filter added' : 'Filter saved');
    };

    return el(
        'div',
        { className: 'editor' },
        el('button', { type: 'button', className: 'text-btn back', onclick: () => ((ui.editing = null), renderBlocking()) }, icon('chevronLeft', 16), isNew ? 'All filters' : 'Saved filters'),
        el('h3', {}, icon(t.icon, 20), isNew ? `New ${t.title.toLowerCase()} filter` : `Edit ${t.title.toLowerCase()} filter`),
        el('p', { className: 'section-hint' }, t.blurb),
        ...fields,
        note,
        err,
        el(
            'div',
            { className: 'editor-actions' },
            el('button', { type: 'button', className: 'btn btn-primary', onclick: save }, isNew ? 'Add filter' : 'Save'),
            el('button', { type: 'button', className: 'btn', onclick: () => ((ui.editing = null), renderBlocking()) }, 'Cancel')
        )
    );
}

const SCOPE_TEXT = { both: 'Posts and comments', posts: 'Posts', comments: 'Comments' };

function renderSaved() {
    const p = activeProfile();
    const wrap = el('div', {});
    if (!p.filters.length) {
        wrap.append(
            el('p', { className: 'empty' }, `No filters in “${p.name}” yet. `, el('button', { type: 'button', className: 'link-btn', onclick: () => ((ui.tab = 'add'), renderBlocking()) }, 'Add one'))
        );
    } else {
        wrap.append(
            el(
                'ul',
                { className: 'saved' },
                ...p.filters.map((f) => {
                    const t = TYPES[f.type];
                    const ico = icon(t.icon, 20);
                    // A Flagged communities filter shows its flag colour.
                    if (f.type === 'flagged') ico.style.color = RP_FILTERS.flagColor(f.color);
                    return el(
                        'li',
                        { className: f.enabled === false ? 'off' : '' },
                        ico,
                        el('div', { className: 'sv-text' }, el('b', {}, t.title, el('span', { className: 'chip' }, SCOPE_TEXT[f.scope] || SCOPE_TEXT.both)), el('small', {}, t.describe(f))),
                        toggle(f.enabled !== false, `Turn the ${t.title} filter on or off`, async (on) => {
                            f.enabled = on;
                            await saveBlocking();
                            renderBlocking();
                        }),
                        el('button', { type: 'button', className: 'icon-button', title: 'Edit', 'aria-label': `Edit ${t.title} filter`, onclick: () => openEditor(f.type, f) }, icon('pencil', 16)),
                        el(
                            'button',
                            {
                                type: 'button',
                                className: 'icon-button danger',
                                title: 'Delete',
                                'aria-label': `Delete ${t.title} filter`,
                                onclick: async () => {
                                    p.filters = p.filters.filter((x) => x.id !== f.id);
                                    await saveBlocking();
                                    renderBlocking();
                                    toast('Filter deleted');
                                }
                            },
                            icon('trash', 16)
                        )
                    );
                })
            )
        );
    }

    // The card's Hide list: global, not part of a profile.
    const entries = Object.entries(hiddenAccounts).sort((a, b) => (b[1]?.at || 0) - (a[1]?.at || 0));
    wrap.append(
        el('h3', { className: 'subtitle' }, `Hidden from cards${entries.length ? ` (${entries.length})` : ''}`),
        el('p', { className: 'section-hint' }, 'Accounts you hid with Hide on their card. This list applies in every profile.'),
        el(
            'div',
            { className: 'group' },
            row('Hide these accounts', 'Turn hiding off without losing the list.', toggle(settings.hideEnabled, 'Hide these accounts', (on) => saveSetting('hideEnabled', on)))
        ),
        entries.length
            ? el(
                  'ul',
                  { className: 'rows' },
                  ...entries.map(([key, info]) => {
                      const name = info?.name || key;
                      return el(
                          'li',
                          {},
                          profileLink(name),
                          el('span', { className: 'meta' }, info?.at ? `Hidden ${ago(info.at)}` : ''),
                          el(
                              'button',
                              {
                                  type: 'button',
                                  className: 'btn btn-small',
                                  onclick: async () => {
                                      const { rpHidden: cur = {} } = await chrome.storage.local.get('rpHidden');
                                      delete cur[key];
                                      await chrome.storage.local.set({ rpHidden: cur });
                                  }
                              },
                              'Unhide'
                          )
                      );
                  })
              )
            : el('p', { className: 'empty' }, 'No hidden accounts. Use Hide on a card to stop seeing someone’s posts and comments.')
    );
    return wrap;
}

function listEditor({ title, hint, items, placeholder, clean, valid, link, onChange }) {
    const input = el('input', { className: 'input', placeholder, 'aria-label': title, spellcheck: 'false' });
    const err = el('p', { className: 'error', role: 'alert', hidden: true });
    const add = async (e) => {
        e.preventDefault();
        const vals = parseList(input.value, clean);
        const bad = vals.filter((v) => !valid(v));
        if (bad.length) {
            err.textContent = `Not valid: ${bad.slice(0, 3).join(', ')}`;
            err.hidden = false;
            return;
        }
        if (!vals.length) return;
        await onChange([...new Set([...items, ...vals.map((v) => v.toLowerCase())])]);
    };
    return el(
        'section',
        { className: 'list-editor' },
        el('h3', { className: 'subtitle' }, title, el('span', { className: 'count' }, items.length ? `  (${items.length})` : '')),
        el('p', { className: 'section-hint' }, hint),
        el('form', { className: 'add-row', onsubmit: add }, input, el('button', { type: 'submit', className: 'btn' }, 'Add')),
        err,
        items.length
            ? el(
                  'div',
                  { className: 'chips' },
                  ...items.map((v) =>
                      el(
                          'span',
                          { className: 'chip-x' },
                          el('a', { href: link(v), target: '_blank', rel: 'noopener' }, v.includes('/') ? v : link(v).includes('/user/') ? `u/${v}` : `r/${v}`),
                          el('button', { type: 'button', title: 'Remove', 'aria-label': `Remove ${v}`, onclick: () => onChange(items.filter((x) => x !== v)), html: svg('x', 14) })
                      )
                  )
              )
            : null
    );
}

function renderAlways() {
    return el(
        'div',
        {},
        el('p', { className: 'section-hint' }, 'Never filtered, in any profile. Use it for people and communities you trust, even if they match a broad filter like account age.'),
        listEditor({
            title: 'Accounts',
            hint: 'Usernames, one per line or comma separated.',
            items: bk.alwaysShow.users,
            placeholder: 'u/username',
            clean: cleanUser,
            valid: validUser,
            link: (v) => `https://www.reddit.com/user/${encodeURIComponent(v)}/`,
            onChange: async (items) => {
                bk.alwaysShow.users = items;
                await saveBlocking();
                renderBlocking();
            }
        }),
        listEditor({
            title: 'Communities',
            hint: 'Posts and comments in these communities are never filtered.',
            items: bk.alwaysShow.subs,
            placeholder: 'r/community',
            clean: cleanSub,
            valid: validSub,
            link: (v) => `https://www.reddit.com/r/${encodeURIComponent(v)}/`,
            onChange: async (items) => {
                bk.alwaysShow.subs = items;
                await saveBlocking();
                renderBlocking();
            }
        })
    );
}

function renderBehavior() {
    const b = bk.behavior;
    const set = (key) => async (v) => {
        b[key] = v;
        await saveBlocking();
    };
    const placeholder = el('select', { className: 'select', 'aria-label': 'Hidden posts' }, el('option', { value: 'collapse' }, 'Show a slim bar'), el('option', { value: 'remove' }, 'Remove completely'));
    placeholder.value = b.placeholder;
    placeholder.addEventListener('change', () => set('placeholder')(placeholder.value));
    return el(
        'div',
        {},
        el('p', { className: 'section-hint' }, 'How filters behave in every profile.'),
        el(
            'div',
            { className: 'group' },
            row('Hidden Posts', 'A slim bar says why a post was hidden and has a Show button. Hidden comments always keep the bar, so replies still make sense.', placeholder),
            row('Keep the Post You Opened', 'Never hide the post at the top of a comments page you opened yourself. Its comments are still filtered.', toggle(b.keepOpenedPost, 'Keep the post you opened', set('keepOpenedPost'))),
            row('Skip Profile Pages', 'No filtering on someone’s profile (u/name): you went there on purpose.', toggle(b.skipOnProfiles, 'Skip profile pages', set('skipOnProfiles'))),
            row('Skip a Community’s Own Page', 'A Communities filter for r/name doesn’t apply while you browse r/name itself.', toggle(b.skipCommunityInside, 'Skip a community’s own page', set('skipCommunityInside'))),
            row('Mark Matching Badges', 'Show a small shield on the badge of a highlighted post, or one you chose to show. Its tooltip says which filter matched.', toggle(b.markBadges, 'Mark matching badges', set('markBadges')))
        )
    );
}

// =====================================================================
// Statistics
// =====================================================================

let statsTab = 'overview';

// "Accounts you keep running into": the most-seen accounts (content/seen.js).
function mostSeen(all) {
    const rows = Object.entries(all)
        .filter(([k, v]) => k.startsWith('s:') && v?.n >= 2)
        .map(([k, v]) => ({ key: k.slice(2), ...v }))
        .sort((a, b) => b.n - a.n)
        .slice(0, 12);
    if (!rows.length) return null;
    const max = rows[0].n;
    return el(
        'div',
        {},
        el('h3', { className: 'st-sub' }, 'Accounts you keep running into'),
        el('p', { className: 'st-muted' }, 'Threads you’ve come across each one in over the last 6 months, and where.'),
        el(
            'ul',
            { className: 'st-list' },
            ...rows.map((r) => {
                const subs = Object.entries(r.subs || {}).sort((a, b) => b[1] - a[1]).slice(0, 3);
                return el(
                    'li',
                    { className: 'st-row' },
                    el('span', {}, profileLink(r.name || r.key), el('small', {}, subs.length ? `Mostly in ${subs.map(([s, c]) => `r/${s} ×${c}`).join(', ')}` : `Since ${fmtDay(r.first)}`)),
                    el('span', { className: 'n' }, n(r.n)),
                    el('span', { className: 'st-bar', style: `width:${(r.n / max) * 100}%` })
                );
            })
        )
    );
}
let confirmReset = false;

async function renderStats() {
    const panel = $('panel-stats');
    const { rpStats = {}, rpCloudStats = {} } = await chrome.storage.local.get(['rpStats', 'rpCloudStats']);
    const filtered = (rpStats.postsHidden || 0) + (rpStats.commentsHidden || 0) + (rpStats.highlighted || 0);
    const since = rpStats.since ? `since ${fmtDay(rpStats.since)}` : 'so far';

    const listRows = (rows) => {
        const max = Math.max(1, ...rows.map((r) => r.n || 0));
        return el(
            'ul',
            { className: 'st-list' },
            ...rows.map((r) =>
                el(
                    'li',
                    { className: `st-row ${r.tone || ''}` },
                    el('span', {}, r.label, r.note ? el('small', {}, r.note) : null),
                    el('span', { className: 'n' }, n(r.n)),
                    el('span', { className: 'st-bar', style: `width:${((r.n || 0) / max) * 100}%` })
                )
            )
        );
    };

    let content;
    if (statsTab === 'filters') {
        const rows = Object.entries(TYPES)
            .map(([type, t]) => ({ label: t.title, n: rpStats[`hit:${type}`] || 0 }))
            .filter((r) => r.n)
            .sort((a, b) => b.n - a.n);
        content = rows.length
            ? el('div', {}, el('p', { className: 'st-muted' }, 'Posts and comments each filter type matched, counted once per post or comment per page view.'), listRows(rows))
            : el('p', { className: 'empty' }, 'No filter has matched anything yet. Add filters under Blocking.');
    } else if (statsTab === 'accounts') {
        const all = await chrome.storage.local.get(null);
        const summaries = Object.entries(all)
            .filter(([k]) => k.startsWith('c:'))
            .map(([, v]) => v)
            .filter((v) => v && typeof v === 'object');
        const buckets = [
            { label: 'Under a week', max: 7, tone: 'alert' },
            { label: '1 to 4 weeks', max: 30, tone: 'alert' },
            { label: '1 to 12 months', max: 365 },
            { label: '1 to 5 years', max: 365 * 5 },
            { label: '5 to 10 years', max: 365 * 10 },
            { label: '10 years or more', max: Infinity }
        ].map((b) => ({ ...b, n: 0 }));
        const labels = { mod: 0, premium: 0, nsfw: 0, employee: 0, unverified: 0 };
        let suspended = 0;
        let missing = 0;
        let dated = 0;
        for (const s of summaries) {
            if (s.status === 'suspended') suspended++;
            if (s.status === 'missing') missing++;
            const days = (Date.now() / 1000 - Number(s.created)) / 86400;
            // A hand-edited or imported entry may carry a date that isn't a number.
            if (s.created && Number.isFinite(days) && (s.status === 'ok' || s.status === 'suspended')) {
                dated++;
                buckets.find((b) => days < b.max).n++;
            }
            if (s.status === 'ok') {
                if (s.mod) labels.mod++;
                if (s.premium) labels.premium++;
                if (s.nsfw) labels.nsfw++;
                if (s.employee) labels.employee++;
                if (s.emailVerified === false) labels.unverified++;
            }
        }
        content = summaries.length
            ? el(
                  'div',
                  {},
                  el('div', { className: 'st-total' }, el('strong', {}, n(summaries.length)), el('span', {}, `accounts seen in the last ${durationText(settings.cacheDays || 30)}`)),
                  el('p', { className: 'st-muted' }, 'From your local cache, so it covers what you scrolled past in that time.'),
                  el('h3', { className: 'st-sub' }, `Account age (${n(dated)} with a known date)`),
                  listRows(buckets),
                  el('h3', { className: 'st-sub' }, 'Status and labels'),
                  listRows([
                      { label: 'Suspended', n: suspended, tone: 'danger' },
                      { label: 'Deleted or shadowbanned', n: missing, tone: 'danger' },
                      { label: 'Moderators', n: labels.mod },
                      { label: 'Reddit Premium', n: labels.premium },
                      { label: 'NSFW profiles', n: labels.nsfw },
                      { label: 'No verified email', n: labels.unverified },
                      { label: 'Reddit admins', n: labels.employee }
                  ]),
                  mostSeen(all)
              )
            : el('p', { className: 'empty' }, 'Nothing cached yet. Browse Reddit for a bit with badges on.');
    } else {
        content = el(
            'div',
            {},
            el('div', { className: 'st-total' }, el('strong', {}, n(filtered)), el('span', {}, `posts and comments filtered ${since}`)),
            el('p', { className: 'st-muted' }, 'Counted in this browser only. Nothing here is shared.'),
            listRows([
                { label: 'Posts hidden', n: rpStats.postsHidden },
                { label: 'Comments hidden', n: rpStats.commentsHidden },
                { label: 'Posts and comments highlighted', n: rpStats.highlighted },
                { label: 'Accounts blocked on Reddit', n: rpStats.blocks, note: 'From the card or the quick block button' },
                { label: 'Profiles looked up on Reddit', n: rpStats.lookups, note: 'about.json requests' },
                { label: 'Profiles from the shared cache', n: rpCloudStats.hits, note: 'Requests Reddit didn’t have to answer' }
            ])
        );
    }

    const tab = (id, label) =>
        el(
            'button',
            {
                type: 'button',
                className: 'tab',
                role: 'tab',
                'aria-selected': String(statsTab === id),
                onclick: () => {
                    statsTab = id;
                    renderStats();
                }
            },
            label
        );

    const resetBox = confirmReset
        ? el(
              'div',
              { className: 'confirm' },
              el('p', {}, 'Reset all statistics? The shared-cache counters and your account cache are kept.'),
              el(
                  'div',
                  { className: 'btn-group' },
                  el(
                      'button',
                      {
                          type: 'button',
                          className: 'btn btn-danger btn-small',
                          onclick: async () => {
                              confirmReset = false;
                              await chrome.storage.local.set({ rpStats: { since: Date.now() } });
                              renderStats();
                              toast('Statistics reset');
                          }
                      },
                      'Reset'
                  ),
                  el('button', { type: 'button', className: 'btn btn-small', onclick: () => ((confirmReset = false), renderStats()) }, 'Cancel')
              )
          )
        : null;

    panel.replaceChildren(
        ...[
        el('h2', { className: 'title' }, icon('chart'), 'Statistics'),
        el('p', { className: 'desc' }, 'What Reddit-Posed has done for you, and the accounts you’ve come across.'),
        el('div', { className: 'tabs', role: 'tablist' }, tab('overview', 'Overview'), tab('filters', 'Filters'), tab('accounts', 'Accounts seen')),
        content,
        el(
            'div',
            { className: 'st-actions' },
            el('span', { className: 'st-muted' }, rpStats.since ? `Counting since ${fmtDay(rpStats.since)}` : 'Counting starts with your first lookup.'),
            el('button', { type: 'button', className: 'btn btn-small', onclick: () => ((confirmReset = true), renderStats()) }, 'Reset statistics')
        ),
        resetBox
        ].filter(Boolean) // replaceChildren would print "null"
    );
    fillIcons(panel);
}

// =====================================================================
// Cloud cache
// =====================================================================

function showCloudError(text) {
    $('cloudError').textContent = text || '';
    $('cloudError').hidden = !text;
}

async function renderCloud() {
    const { rpCloud = {}, rpCloudStats = {}, rpStats = {} } = await chrome.storage.local.get(['rpCloud', 'rpCloudStats', 'rpStats']);
    const connected = !!(rpCloud.code && rpCloud.ok);
    const enabled = rpCloud.enabled !== false;
    $('cloudOn').hidden = !connected;
    $('cloudOff').hidden = connected;
    $('cloudEnabled').checked = enabled;
    $('cloudDot').className = `dot${enabled ? '' : ' off'}`;
    $('cloudStateText').textContent = enabled ? `Connected as ${rpCloud.label || 'you'}` : `Paused (code for ${rpCloud.label || 'you'} kept)`;
    $('cloudSync').disabled = !enabled;
    $('cloudTotal').textContent = Number.isFinite(rpCloud.total) ? n(rpCloud.total) : '—';
    $('cloudTotal').title = Number.isFinite(rpCloud.total) ? '' : 'The cache server doesn’t report this yet';
    $('cloudLookups').textContent = n(rpStats.lookups);
    $('cloudHits').textContent = n(rpCloudStats.hits);
    $('cloudShared').textContent = n(rpCloudStats.shared);
    if (rpCloud.code && !rpCloud.ok && rpCloud.error) showCloudError(rpCloud.error);
    renderUpdate($('update'), rpCloud);
}

$('cloudForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('cloudConnect');
    btn.disabled = true;
    btn.textContent = 'Checking…';
    showCloudError('');
    const res = await send({ type: 'rp:cloudConnect', code: $('cloudCode').value });
    btn.disabled = false;
    btn.textContent = 'Connect';
    if (!res.ok) showCloudError(res.error || 'Could not connect.');
    else {
        $('cloudCode').value = '';
        toast(`Connected as ${res.label}`);
    }
});
$('cloudEnabled').addEventListener('change', (e) => send({ type: 'rp:cloudToggle', enabled: e.target.checked }));
$('cloudDisconnect').addEventListener('click', async () => {
    if (!confirm('Disconnect from the shared cache? You’ll need your invite code to connect again.')) return;
    showCloudError('');
    await send({ type: 'rp:cloudDisconnect' });
});
$('cloudSync').addEventListener('click', async () => {
    const btn = $('cloudSync');
    const status = $('cloudSyncStatus');
    btn.disabled = true;
    status.className = 'status-text';
    status.textContent = 'Syncing…';
    const res = await send({ type: 'rp:cloudSync' });
    btn.disabled = false;
    if (res.ok) {
        status.className = 'status-text ok';
        // Same window as background.js cloudSync (what the Worker still accepts).
        status.textContent = res.sent ? `Shared ${n(res.accepted)} of ${plural(res.sent, 'account')} from the last 30 days.` : 'Nothing new to share: no accounts looked up in the last 30 days.';
    } else {
        status.className = 'status-text bad';
        status.textContent = res.error || 'Sync failed.';
    }
});

// =====================================================================
// Data & cache
// =====================================================================

// "1.5 MB", "50 MB" (no ".0"), "12 KB".
const fmtBytes = (b) => {
    if (b < 1024 * 1024) return `${Math.max(1, Math.round(b / 1024))} KB`;
    const mb = b / 1024 / 1024;
    return `${mb >= 100 || Number.isInteger(mb) ? Math.round(mb) : mb.toFixed(1)} MB`;
};
const utf8 = new TextEncoder();
const entryBytes = (k, v) => utf8.encode(k).length + utf8.encode(JSON.stringify(v ?? null)).length; // same as background.js

// Storage gauge: what each part of the cache takes against the limit, and
// whether a full cache duration fits at your browsing pace.
async function renderCacheStats() {
    const all = await chrome.storage.local.get(null);
    const days = settings.cacheDays || 30;
    const limit = (settings.storageMb || 50) * 1024 * 1024;
    const parts = RP_DEFAULTS.CACHE.parts.map((p, i) => ({ ...p, i, count: 0, bytes: 0 }));
    const yours = { label: 'Your settings, filters & tags', count: 0, bytes: 0, i: 'you', never: true };
    const cWeek = { n: 0, oldest: Infinity };
    const weekAgo = Date.now() - 7 * 86400 * 1000;
    for (const [k, v] of Object.entries(all)) {
        const b = entryBytes(k, v);
        const part = parts.find((p) => k.startsWith(p.prefix));
        if (part) {
            part.count++;
            part.bytes += b;
            if (part.prefix === 'c:' && Number.isFinite(v?.fetchedAt) && !v.fromCloud) {
                cWeek.oldest = Math.min(cWeek.oldest, v.fetchedAt);
                if (v.fetchedAt > weekAgo) cWeek.n++;
            }
        } else {
            yours.count++;
            yours.bytes += b;
        }
    }
    const cachePart = parts.filter((p) => p.trim || p.prefix === 'h:');
    const cacheBytes = cachePart.reduce((s, p) => s + p.bytes, 0);
    const used = cacheBytes + yours.bytes;
    const pct = Math.min(100, (cacheBytes / limit) * 100);

    $('stoUsed').textContent = fmtBytes(used);
    $('stoLimit').textContent = fmtBytes(limit);
    $('stoPct').textContent = `${pct < 1 && cacheBytes ? '<1' : Math.round(pct)}% of limit`;
    $('stoPct').className = `sto-pct${pct > 90 ? ' bad' : pct > 70 ? ' warn' : ''}`;
    $('cacheUsers').textContent = n(parts[0].count);
    $('cacheDuration').textContent = durationText(days);
    const meter = $('stoMeter');
    meter.setAttribute('aria-valuenow', String(Math.round(pct)));
    meter.setAttribute('aria-valuetext', `${fmtBytes(cacheBytes)} of ${fmtBytes(limit)}`);
    meter.replaceChildren(
        ...cachePart
            .filter((p) => p.bytes)
            .map((p) => el('span', { className: `seg seg-${p.i}`, style: `width:${Math.max(0.4, (p.bytes / limit) * 100)}%`, title: `${p.label}: ${fmtBytes(p.bytes)}` }))
    );
    $('stoLegend').replaceChildren(
        ...[...cachePart, yours].map((p) =>
            el(
                'li',
                {},
                el('span', { className: `swatch seg-${p.i}` }),
                el('span', { className: 'lg-label' }, p.label, el('small', {}, p.never ? 'Never removed, not counted' : p.prefix === 'h:' ? '6 months' : p.prefix === 's:' ? '6 months' : durationText(days))),
                el('span', { className: 'lg-count' }, p.count ? n(p.count) : '—'),
                el('span', { className: 'lg-size' }, p.bytes ? fmtBytes(p.bytes) : '0 KB')
            )
        )
    );

    // Forecast from the last week of your own lookups (shared-cache copies
    // arrive too, but they don't say anything about your pace).
    const spanDays = Math.min(7, (Date.now() - cWeek.oldest) / 86400000);
    const f = $('stoForecast');
    if (!(spanDays >= 1) || cWeek.n < 50) {
        f.className = 'forecast';
        f.textContent = `Browse Reddit for a day or two and this will estimate how much ${durationText(days)} of cache needs at your pace.`;
        return;
    }
    const perDay = cWeek.n / spanDays;
    const avg = parts[0].bytes / Math.max(1, parts[0].count);
    const others = cacheBytes - parts[0].bytes;
    const need = perDay * avg * days + others;
    const fitDays = Math.floor((limit - others) / (perDay * avg));
    const pace = `At your pace (about ${n(Math.round(perDay))} new accounts a day)`;
    if (need <= limit * 0.9) {
        f.className = 'forecast ok';
        f.textContent = `${pace}, ${durationText(days)} of cache needs about ${fmtBytes(need)}, well within your ${fmtBytes(limit)} limit.`;
    } else {
        f.className = 'forecast warn';
        f.textContent = `${pace}, ${durationText(days)} of cache needs about ${fmtBytes(need)}. Your ${fmtBytes(limit)} limit holds about ${plural(Math.max(1, fitDays), 'day')}, so older accounts will be dropped sooner. Raise the limit to keep the full ${durationText(days)}.`;
    }
}

function dataStatus(text, ok = true) {
    const p = $('dataStatus');
    p.textContent = text;
    p.className = `result ${ok ? 'ok' : 'bad'}`;
    p.hidden = !text;
}

$('clearCache').addEventListener('click', async () => {
    const all = await chrome.storage.local.get(null);
    const keys = Object.keys(all).filter((k) => CACHE_PREFIXES.some((p) => k.startsWith(p)));
    await chrome.storage.local.remove(keys);
    dataStatus(`Cleared ${n(keys.length)} cached ${keys.length === 1 ? 'entry' : 'entries'}. Reload Reddit tabs to fetch fresh copies.`);
    renderCacheStats();
});

$('exportData').addEventListener('click', async () => {
    const all = await chrome.storage.local.get(null);
    const cache = Object.fromEntries(Object.entries(all).filter(([k]) => k.startsWith('c:') || k.startsWith('h:')));
    const data = {
        app: 'reddit-posed',
        version: VERSION,
        exportedAt: new Date().toISOString(),
        settings: { ...RP_DEFAULTS.SETTINGS, ...(all.rpSettings || {}) },
        blocking: RP_DEFAULTS.normalizeBlocking(all.rpBlocking),
        hidden: all.rpHidden || {},
        tags: all.rpTags || {},
        flags: all.rpFlags || {},
        uiTheme: all[UI_THEME_KEY] || 'dark',
        cloudEnabled: all.rpCloud ? all.rpCloud.enabled !== false : null,
        cache
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = el('a', { href: url, download: `reddit-posed-backup-${new Date().toISOString().slice(0, 10)}.json` });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    dataStatus(`Exported settings, ${plural(Object.keys(data.blocking.profiles).length, 'filter profile')}, ${plural(Object.keys(data.tags).length, 'tagged account')} and ${n(Object.keys(cache).length)} cached entries.`);
});

// A setting the page offers as a menu only takes one of that menu's values
// (a hand-edited backup could say cacheDays: 5 and leave the menu blank).
function allowedSetting(key, value) {
    if (key === 'accent') return Object.hasOwn(RP_DEFAULTS.ACCENTS, value);
    const menu = document.querySelector(`select[data-setting="${CSS.escape(key)}"]`);
    if (menu) return [...menu.options].some((o) => o.value === String(value));
    return typeof value !== 'number' || (Number.isFinite(value) && value >= 0);
}

$('importData').addEventListener('click', () => $('importFile').click());
$('importFile').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
        if (file.size > 20 * 1024 * 1024) throw new Error('That file is too big to be a Reddit-Posed backup.');
        const data = JSON.parse(await file.text());
        if (data?.app !== 'reddit-posed') throw new Error('That isn’t a Reddit-Posed backup.');
        const cur = await chrome.storage.local.get(null);
        const out = {};
        const done = [];
        const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);

        if (isObj(data.settings)) {
            const s = { ...RP_DEFAULTS.SETTINGS, ...(cur.rpSettings || {}) };
            for (const [k, def] of Object.entries(RP_DEFAULTS.SETTINGS)) {
                if (k in data.settings && typeof data.settings[k] === typeof def && allowedSetting(k, data.settings[k])) s[k] = data.settings[k];
            }
            out.rpSettings = s;
            done.push('settings');
        }
        if (isObj(data.blocking)) {
            out.rpBlocking = RP_DEFAULTS.normalizeBlocking(data.blocking);
            done.push(plural(Object.keys(out.rpBlocking.profiles).length, 'filter profile'));
        }
        if (isObj(data.hidden)) {
            const merged = { ...(cur.rpHidden || {}) };
            let added = 0;
            for (const [k, v] of Object.entries(data.hidden)) {
                if (!/^[a-z0-9_-]{1,32}$/.test(k) || merged[k]) continue;
                merged[k] = { name: String(v?.name || k).slice(0, 32), at: Number(v?.at) || Date.now() };
                added++;
            }
            out.rpHidden = merged;
            done.push(`${plural(added, 'hidden account')} added`);
        }
        if (isObj(data.tags)) {
            // The service worker merges them, so a Reddit tab tagging someone meanwhile can't be overwritten.
            const r = await send({ type: 'rp:tags', op: { op: 'merge', tags: data.tags } });
            if (!r.ok) throw new Error(r.error || 'Couldn’t add the tags.');
            done.push(`${plural(r.changed, 'tag')} for ${plural(r.accounts, 'account')}`);
        }
        if (isObj(data.flags)) {
            // The service worker merges them, so a Reddit tab adding flags meanwhile can't be overwritten.
            const r = await send({ type: 'rp:flags', op: { op: 'merge', flags: data.flags } });
            if (!r.ok) throw new Error(r.error || 'Couldn’t add the flagged communities.');
            if (r.added) done.push(`${r.added.toLocaleString()} flagged ${r.added === 1 ? 'community' : 'communities'}`);
        }
        if (['dark', 'light', 'system'].includes(data.uiTheme)) {
            out[UI_THEME_KEY] = data.uiTheme;
            applyTheme(data.uiTheme);
            $('uiTheme').value = data.uiTheme;
        }
        let cached = 0;
        if (isObj(data.cache)) {
            for (const [k, v] of Object.entries(data.cache)) {
                if (!/^[ch]:[a-z0-9_-]{1,32}$/.test(k) || !isObj(v) || !Number.isFinite(v.fetchedAt)) continue;
                // A date in the future would never expire or be pruned.
                if (v.fetchedAt > Date.now() + 86400000) continue;
                if (k.startsWith('c:') && !['ok', 'suspended', 'missing'].includes(v.status)) continue;
                if (cur[k]?.fetchedAt >= v.fetchedAt) continue; // keep the newer copy
                out[k] = v;
                cached++;
            }
            if (cached) done.push(`${n(cached)} cached entries`);
        }
        await chrome.storage.local.set(out);
        if (typeof data.cloudEnabled === 'boolean' && cur.rpCloud?.code) await send({ type: 'rp:cloudToggle', enabled: data.cloudEnabled });
        dataStatus(done.length ? `Imported ${done.join(', ')}.` : 'Nothing to import in that file.', !!done.length);
        renderCacheStats();
    } catch (err) {
        dataStatus(err instanceof SyntaxError ? 'That file isn’t valid JSON.' : err.message, false);
    }
});

// =====================================================================
// Tags
// =====================================================================

// Every change to tags and flagged communities goes to the service worker,
// which runs them one at a time for every Reddit tab and this page
// (shared/tags.js, shared/flags.js), so nothing overwrites anything else.
async function tagOp(op) {
    const r = await send({ type: 'rp:tags', op });
    if (!r.ok) tagsStatus(r.error || 'Couldn’t change that tag.', false);
    return r;
}
async function flagOp(op) {
    const r = await send({ type: 'rp:flags', op });
    if (!r.ok) tagsStatus(r.error || 'Couldn’t change that community.', false);
    return r;
}

function tagsStatus(text, ok = true) {
    const p = $('tagsStatus');
    p.textContent = text;
    p.className = `result ${ok ? 'ok' : 'bad'}`;
    p.hidden = !text;
}

$('exportTags').addEventListener('click', async () => {
    const { rpTags = {}, rpFlags = {} } = await chrome.storage.local.get(['rpTags', 'rpFlags']);
    const tags = Object.fromEntries(Object.entries(rpTags).filter(([, v]) => v?.tags?.length));
    const flags = Object.fromEntries(Object.entries(rpFlags).filter(([, v]) => v && typeof v.subs === 'object' && (Object.keys(v.subs).length || v.dismissed?.length)));
    const nt = Object.keys(tags).length;
    const nf = Object.values(flags).filter((v) => Object.keys(v.subs).length).length;
    if (!nt && !nf) return tagsStatus('No tags or flagged communities to export yet.', false);
    const blob = new Blob([JSON.stringify({ app: 'reddit-posed', kind: 'tags', version: VERSION, exportedAt: new Date().toISOString(), tags, flags }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = el('a', { href: url, download: `reddit-posed-tags-${new Date().toISOString().slice(0, 10)}.json` });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    tagsStatus(`Exported tags for ${plural(nt, 'account')} and flagged communities for ${plural(nf, 'account')}.`);
});

$('importTags').addEventListener('click', () => $('importTagsFile').click());
$('importTagsFile').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
        if (file.size > 20 * 1024 * 1024) throw new Error('That file is too big to be a Reddit-Posed backup.');
        const data = JSON.parse(await file.text());
        // A tags export or a full backup from Data & Cache: both carry `tags`, newer ones `flags` too.
        const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
        if (data?.app !== 'reddit-posed' || (!isObj(data.tags) && !isObj(data.flags))) throw new Error('That file has no Reddit-Posed tags in it.');
        const none = { ok: true, changed: 0, added: 0 };
        const t = isObj(data.tags) ? await send({ type: 'rp:tags', op: { op: 'merge', tags: data.tags } }) : none;
        if (!t.ok) throw new Error(t.error || 'Couldn’t add the tags.');
        const f = isObj(data.flags) ? await send({ type: 'rp:flags', op: { op: 'merge', flags: data.flags } }) : none;
        if (!f.ok) throw new Error(f.error || 'Couldn’t add the flagged communities.');
        // Communities in the file that you've removed since stay removed.
        const kept = f.skipped ? ` ${plural(f.skipped, 'community').replace(/ys$/, 'ies')} you’d removed stayed removed.` : '';
        if (!t.changed && !f.added) return tagsStatus(`Nothing new: you already have every tag and flagged community in that file.${kept}`);
        const parts = [];
        if (t.changed) parts.push(`${plural(t.changed, 'tag')} to ${plural(t.accounts, 'account')}${t.fresh ? ` (${t.fresh} newly tagged)` : ''}`);
        if (f.added) parts.push(plural(f.added, 'flagged community').replace(/ys$/, 'ies'));
        tagsStatus(`Added ${parts.join(' and ')}. What you had was kept.${kept}`);
    } catch (err) {
        tagsStatus(err instanceof SyntaxError ? 'That file isn’t valid JSON.' : err.message, false);
    }
});

// Communities across every account, most accounts first (the flagged-filter picker).
let knownSubs = [];
function setKnownSubs(rpFlags) {
    const count = new Map();
    for (const v of Object.values(rpFlags || {})) {
        for (const f of RP.flagList(v)) count.set(f.sub, { sub: f.sub, name: count.get(f.sub)?.name || f.name, n: (count.get(f.sub)?.n || 0) + 1 });
    }
    knownSubs = [...count.values()].sort((a, b) => b.n - a.n || a.sub.localeCompare(b.sub));
}

// "r/Foo" -> a community; anything else -> a tag. Returns { tags, subs, bad }.
function parseLabels(text) {
    const out = { tags: [], subs: [], bad: [] };
    for (const raw of String(text || '').split(',')) {
        const s = raw.trim();
        if (!s) continue;
        if (/^\/?r\//i.test(s)) {
            const sub = s.replace(/^\/?r\//i, '').replace(/\/+$/, '');
            if (validSub(sub)) out.subs.push(sub);
            else out.bad.push(s);
        } else {
            const t = RP.cleanTag(s);
            if (t) out.tags.push(t);
        }
    }
    return out;
}

/**
 * Adds tags and communities to one account. Returns { text, full }: a short
 * summary ('' if nothing new) and whether some tags didn't fit; null on an error.
 */
async function addLabels(key, name, text) {
    const { tags, subs, bad } = parseLabels(text);
    if (bad.length) {
        tagsStatus(`Not a community name: ${bad.slice(0, 3).join(', ')}`, false);
        return null;
    }
    let addedTags = 0;
    let full = false;
    if (tags.length) {
        const r = await tagOp({ op: 'add', key, name, tags });
        if (!r.ok) return null;
        addedTags = r.changed;
        if (r.changed < tags.length) {
            const { rpTags = {} } = await chrome.storage.local.get('rpTags');
            full = (rpTags[key]?.tags?.length || 0) >= MAX_TAGS;
        }
    }
    let addedSubs = 0;
    for (const sub of subs) {
        const r = await flagOp({ op: 'flag', key, name, sub });
        if (!r.ok) return null;
        addedSubs += r.changed;
    }
    return { text: [addedTags && plural(addedTags, 'tag'), addedSubs && plural(addedSubs, 'community').replace(/ys$/, 'ies')].filter(Boolean).join(' and '), full };
}
const FULL_NOTE = ' Some tags didn’t fit: an account can have up to 12 tags.';

// ---------- the list: what's shown ----------

const MAX_TAGS = 12; // per account, same as the card
const PAGE = 100; // rows drawn at a time
const CLOUD_MAX = 20; // chips in each filter row before "+n more"
const VIEWS = { all: 'All', tags: 'Tags', subs: 'Communities', both: 'Both' };
const VIEW_HINT = {
    all: 'Every account with tags or flagged communities',
    tags: 'Only accounts with tags, showing just their tags',
    subs: 'Only accounts with flagged communities, showing just those',
    both: 'Only accounts that have both tags and flagged communities'
};

const tv = {
    view: 'all',
    sort: 'new',
    source: 'any',
    tag: '', // tag picked in the filter row (lowercase)
    sub: '', // community picked (lowercase)
    limit: PAGE,
    openTags: false, // filter rows show every chip
    openSubs: false,
    adding: null, // { key, draft }: the add box on a row
    renaming: null, // { tag, draft }
    armed: { id: '', timer: 0 } // a remove button waiting for its second click
};
// Your view, sort and source are remembered (this browser only).
try {
    const saved = JSON.parse(localStorage.getItem('rpTagsView') || '{}');
    if (Object.hasOwn(VIEWS, saved.view)) tv.view = saved.view;
    if (['new', 'old', 'name', 'most'].includes(saved.sort)) tv.sort = saved.sort;
    if (['any', 'snark', 'you'].includes(saved.source)) tv.source = saved.source;
} catch {
    // private window or blocked storage: defaults
}
function rememberView() {
    try {
        localStorage.setItem('rpTagsView', JSON.stringify({ view: tv.view, sort: tv.sort, source: tv.source }));
    } catch {
        // fine without
    }
}

function setView(patch) {
    Object.assign(tv, patch, { limit: PAGE });
    if (tv.view === 'tags') tv.sub = '';
    if (tv.view === 'subs') tv.tag = '';
    rememberView();
    renderTags();
}

// Two clicks for anything that removes more than one chip.
function arm(id, run) {
    clearTimeout(tv.armed.timer);
    if (tv.armed.id !== id) {
        tv.armed = {
            id,
            timer: setTimeout(() => {
                tv.armed = { id: '', timer: 0 };
                renderTags();
            }, 4000)
        };
        return renderTags();
    }
    tv.armed = { id: '', timer: 0 };
    return run();
}
function armButton(id, idle, armedLabel, run) {
    const isArmed = tv.armed.id === id;
    return el('button', { type: 'button', className: `btn btn-small btn-danger${isArmed ? ' armed' : ''}`, onclick: () => arm(id, run) }, icon('trash', 14), isArmed ? armedLabel : idle);
}

// With two or more, they can be dragged into order (or moved with Alt+Left/Right).
// The first is the account's main community: listed first everywhere, and it
// picks the flag's colour when several Flagged communities filters match.
function flagChip(key, owner, f, i = 0, count = 1) {
    const by = f.src === 'snark' ? 'Found by SnarkScan' : 'Flagged by you';
    const sortable = count > 1;
    const main = sortable && i === 0 && f.main;
    const tip = [
        `${by}${f.n ? `: ≥${f.n.toLocaleString()} posts and comments` : ''}`,
        main ? `Main community for u/${owner}: listed first, and picks the flag’s colour.` : '',
        sortable ? 'Drag to reorder (or Alt+←/→).' : ''
    ]
        .filter(Boolean)
        .join('\n');
    return el(
        'span',
        { className: `fchip ${f.src}${main ? ' main' : ''}`, title: tip, ...(sortable ? { draggable: 'true', 'data-flag-sub': f.sub, 'data-flag-key': key } : {}) },
        icon('flag', 12),
        el('a', { className: 'ut-t', href: `https://www.reddit.com/r/${encodeURIComponent(f.name)}/`, target: '_blank', rel: 'noopener', draggable: 'false', 'data-focus': `flag:${key}:${f.sub}` }, `r/${f.name}`),
        f.n ? el('em', {}, `≥${RP.fmtNum(f.n)}`) : null,
        el('button', { type: 'button', className: 'ut-x', title: `Remove r/${f.name}`, 'aria-label': `Remove flagged community r/${f.name} from u/${owner}`, onclick: () => flagOp({ op: 'unflag', key, subs: [f.sub] }) }, '×')
    );
}

function tagChip(key, owner, t) {
    return el(
        'span',
        { className: 'ut', style: `--h:${RP.tagHue(t)}`, title: t },
        el('span', { className: 'ut-t' }, t),
        el('button', { type: 'button', className: 'ut-x', title: `Remove “${t}”`, 'aria-label': `Remove tag ${t} from u/${owner}`, onclick: () => tagOp({ op: 'remove', key, tags: [t] }) }, '×')
    );
}

// The "+" at the end of a row: type a tag or r/community, Enter adds it.
function addBox(r) {
    if (tv.adding?.key !== r.key) {
        return el(
            'button',
            {
                type: 'button',
                className: 'add-chip',
                'data-focus': `addbtn:${r.key}`,
                title: 'Add a tag or community',
                'aria-label': `Add a tag or community to u/${r.name}`,
                onclick: () => {
                    tv.adding = { key: r.key, draft: '' };
                    renderTags({ focus: `add:${r.key}` });
                }
            },
            icon('plus', 13)
        );
    }
    const inp = el('input', {
        className: 'input add-input',
        value: tv.adding.draft,
        placeholder: 'tag or r/community',
        'aria-label': `Add a tag or community to u/${r.name}`,
        'data-focus': `add:${r.key}`,
        spellcheck: 'false'
    });
    inp.addEventListener('input', () => tv.adding && (tv.adding.draft = inp.value));
    inp.addEventListener('keydown', async (e) => {
        if (e.key === 'Escape') {
            tv.adding = null;
            renderTags({ focus: `addbtn:${r.key}` });
        } else if (e.key === 'Enter') {
            e.preventDefault();
            const text = inp.value;
            if (!text.trim()) {
                tv.adding = null;
                return renderTags();
            }
            const done = await addLabels(r.key, r.name, text);
            if (done === null) return;
            if (done.full) tagsStatus(`u/${r.name} has the most tags an account can have.${done.text ? ` Added ${done.text}.` : ''}`, false);
            // Clear only what was sent: keep anything typed while it saved.
            if (tv.adding?.key === r.key && tv.adding.draft === text) tv.adding.draft = '';
            renderTags({ focus: `add:${r.key}` });
        }
    });
    inp.addEventListener('blur', () => {
        // Clicked away with nothing typed: close it.
        setTimeout(() => {
            if (tv.adding?.key === r.key && !tv.adding.draft.trim() && !document.activeElement?.matches?.('.add-input')) {
                tv.adding = null;
                renderTags();
            }
        }, 150);
    });
    return inp;
}

let renderSeq = 0;
let pendingFocus = ''; // asked for by a draw a newer one replaced
// Each row's flagged communities in their full order (the view may show only some).
const flagOrder = new Map();
RP.flagDrag($('tagsList'), (parent, shown, moved) => {
    const key = parent.querySelector('[data-flag-key]')?.dataset.flagKey;
    const full = flagOrder.get(key);
    if (!full) return;
    // Hidden ones (another source) keep their places; the shown ones take the new order.
    const set = new Set(shown);
    let i = 0;
    const subs = full.map((s) => (set.has(s) ? shown[i++] : s));
    flagOp({ op: 'order', key, subs }).then((r) => r.ok && renderTags({ focus: document.activeElement?.closest?.('[data-flag-sub]') ? `flag:${key}:${moved}` : '' }));
});

async function renderTags({ focus = '' } = {}) {
    const my = ++renderSeq;
    if (focus) pendingFocus = focus;
    const { rpTags = {}, rpFlags = {} } = await chrome.storage.local.get(['rpTags', 'rpFlags']);
    if (my !== renderSeq) return; // a newer draw is on its way, and takes the focus request with it
    focus = pendingFocus;
    pendingFocus = '';
    // Keep focus (and the caret, in a text box) where you were across a redraw.
    const activeEl = document.activeElement;
    const active = activeEl?.dataset?.focus || '';
    const keep = focus || active;
    const caret = active && !focus && activeEl.tagName === 'INPUT' ? activeEl.selectionStart : null;
    setKnownSubs(rpFlags);

    // One row per account with tags, flagged communities or both.
    const rows = new Map();
    for (const [key, v] of Object.entries(rpTags)) {
        if (v?.tags?.length) rows.set(key, { key, name: v.name || key, tags: v.tags, flags: [], at: v.at || 0 });
    }
    for (const [key, v] of Object.entries(rpFlags)) {
        const flags = RP.flagList(v);
        if (!flags.length) continue;
        const row = rows.get(key) || { key, name: v.name || key, tags: [], flags: [], at: 0 };
        if (row.name === key && v.name) row.name = v.name; // SnarkScan only knows lowercase names
        row.flags = flags;
        // When the account was first flagged. Older versions restamped `at` on
        // every change, so the earliest community's time corrects those.
        const first = Math.min(v.at || Infinity, ...flags.map((f) => f.at || Infinity));
        if (Number.isFinite(first)) row.at = row.at ? Math.min(row.at, first) : first;
        rows.set(key, row);
    }
    const all = [...rows.values()];

    const hasFlags = all.some((r) => r.flags.length);
    const hasTags = all.some((r) => r.tags.length);
    // The source only applies while its menu shows (not in Tags, not without communities).
    const source = hasFlags && tv.view !== 'tags' ? tv.source : 'any';
    const srcOk = (f) => source === 'any' || f.src === source;

    // How many accounts each view has (the Show buttons), with the source applied.
    const counts = { all: 0, tags: 0, subs: 0, both: 0 };
    for (const r of all) {
        const t = r.tags.length > 0;
        const f = r.flags.some(srcOk);
        if (t) counts.tags++;
        if (f) counts.subs++;
        if (t && f) counts.both++;
        if (source === 'any' || f) counts.all++;
    }

    // Which kinds of chip this view shows.
    const showTags = tv.view !== 'subs';
    const showSubs = tv.view !== 'tags';

    // Rows in this view, before the tag, community and search filters.
    const inView = all
        .map((r) => ({ ...r, shownFlags: showSubs ? r.flags.filter(srcOk) : [] }))
        .filter((r) => {
            if (tv.view === 'tags') return r.tags.length > 0;
            if (tv.view === 'subs') return r.shownFlags.length > 0;
            if (tv.view === 'both') return r.tags.length > 0 && r.shownFlags.length > 0;
            // All: a source picked narrows it to accounts with such a community.
            return source === 'any' || r.shownFlags.length > 0;
        });

    // The filter rows count within this view.
    const tagCount = new Map();
    const subCount = new Map();
    for (const r of inView) {
        if (showTags) {
            for (const t of r.tags) {
                const k = t.toLowerCase();
                tagCount.set(k, { label: tagCount.get(k)?.label || t, n: (tagCount.get(k)?.n || 0) + 1 });
            }
        }
        for (const f of r.shownFlags) {
            const c = subCount.get(f.sub) || { n: 0, spell: new Map() };
            c.n++;
            c.spell.set(f.name, (c.spell.get(f.name) || 0) + 1);
            subCount.set(f.sub, c);
        }
    }
    // A community's label: the spelling most accounts have.
    for (const c of subCount.values()) c.label = [...c.spell.entries()].sort((a, b) => b[1] - a[1])[0][0];
    if (tv.tag && !tagCount.has(tv.tag)) tv.tag = '';
    if (tv.sub && !subCount.has(tv.sub)) tv.sub = '';
    if (tv.renaming && tv.renaming.tag !== tv.tag) tv.renaming = null;

    const q = $('tagSearch').value.trim().toLowerCase().replace(/^\/?(?:r|u)\//, '');
    const shown = inView.filter((r) => {
        if (tv.tag && !r.tags.some((t) => t.toLowerCase() === tv.tag)) return false;
        if (tv.sub && !r.shownFlags.some((f) => f.sub === tv.sub)) return false;
        if (!q) return true;
        return r.key.includes(q) || (showTags && r.tags.some((t) => t.toLowerCase().includes(q))) || r.shownFlags.some((f) => f.sub.includes(q));
    });
    const total = (r) => (showTags ? r.tags.length : 0) + r.shownFlags.length;
    const byName = (a, b) => a.key.localeCompare(b.key);
    const sorters = {
        new: (a, b) => b.at - a.at || byName(a, b),
        old: (a, b) => a.at - b.at || byName(a, b),
        name: byName,
        most: (a, b) => total(b) - total(a) || b.at - a.at
    };
    shown.sort(sorters[tv.sort] || sorters.new);

    // ---- toolbar ----
    $('tagsToolbar').hidden = !all.length;
    $('tagsView').replaceChildren(
        ...Object.entries(VIEWS).map(([v, label]) =>
            el(
                'button',
                {
                    type: 'button',
                    'aria-pressed': String(tv.view === v),
                    'data-focus': `view:${v}`,
                    title: VIEW_HINT[v],
                    disabled: v !== 'all' && !counts[v] && tv.view !== v,
                    onclick: () => setView({ view: v })
                },
                label,
                el('em', {}, counts[v].toLocaleString())
            )
        )
    );
    $('tagsSource').value = tv.source;
    $('tagsSource').hidden = !hasFlags || tv.view === 'tags';
    $('tagsSort').value = tv.sort;
    $('tagSearch').title = tv.view === 'tags' || !hasFlags ? 'Search names and tags' : tv.view === 'subs' || !hasTags ? 'Search names and communities' : 'Search names, tags and communities';

    // ---- filter rows ----
    const cloudOf = (map, open, picked, makeChip, toggleOpen) => {
        const list = [...map.entries()].sort((a, b) => b[1].n - a[1].n || a[0].localeCompare(b[0]));
        const vis = open ? list : list.slice(0, CLOUD_MAX);
        if (picked && !vis.some(([k]) => k === picked)) vis.push(list.find(([k]) => k === picked));
        return [
            ...vis.map(([k, v]) => makeChip(k, v)),
            list.length > CLOUD_MAX ? el('button', { type: 'button', className: 'text-btn more', onclick: toggleOpen }, open ? 'Show fewer' : `+${list.length - CLOUD_MAX} more`) : ''
        ];
    };
    const tagCloud = $('tagCloud');
    tagCloud.replaceChildren(
        ...cloudOf(
            tagCount,
            tv.openTags,
            tv.tag,
            (k, { label, n: count }) =>
                el(
                    'button',
                    {
                        type: 'button',
                        className: `ut${tv.tag === k ? ' on' : ''}`,
                        style: `--h:${RP.tagHue(label)}`,
                        title: tv.tag === k ? 'Show every tag again' : `Show only accounts tagged “${label}”`,
                        'aria-pressed': String(tv.tag === k),
                        'data-focus': `tag:${k}`,
                        onclick: () => setView({ tag: tv.tag === k ? '' : k })
                    },
                    el('span', { className: 'ut-t' }, label),
                    el('em', {}, String(count))
                ),
            () => ((tv.openTags = !tv.openTags), renderTags())
        )
    );
    tagCloud.hidden = !showTags || !tagCount.size;
    const subCloud = $('subCloud');
    subCloud.replaceChildren(
        ...cloudOf(
            subCount,
            tv.openSubs,
            tv.sub,
            (k, { label, n: count }) =>
                el(
                    'button',
                    {
                        type: 'button',
                        className: `fchip pick${tv.sub === k ? ' on' : ''}`,
                        title: tv.sub === k ? 'Show every community again' : `Show only accounts flagged in r/${label}`,
                        'aria-pressed': String(tv.sub === k),
                        'data-focus': `sub:${k}`,
                        onclick: () => setView({ sub: tv.sub === k ? '' : k })
                    },
                    icon('flag', 12),
                    el('span', { className: 'ut-t' }, `r/${label}`),
                    el('em', {}, String(count))
                ),
            () => ((tv.openSubs = !tv.openSubs), renderTags())
        )
    );
    subCloud.hidden = !showSubs || !subCount.size;

    // ---- what you picked, and what you can do with it ----
    const picked = $('tagsPicked');
    const tagLabel = tv.tag ? tagCount.get(tv.tag).label : '';
    const subLabel = tv.sub ? subCount.get(tv.sub).label : '';
    picked.hidden = !tv.tag && !tv.sub;
    if (!picked.hidden) {
        const parts = [];
        if (tv.tag && tv.renaming) {
            const inp = el('input', { className: 'input rename-input', value: tv.renaming.draft, 'aria-label': `New name for the tag “${tagLabel}”`, 'data-focus': 'rename', spellcheck: 'false' });
            const save = async () => {
                const to = RP.cleanTag(inp.value);
                if (!to) return;
                const r = await tagOp({ op: 'rename', from: tagLabel, to });
                if (!r.ok) return;
                tv.renaming = null;
                tv.tag = to.toLowerCase();
                tagsStatus(r.changed ? `Renamed “${tagLabel}” to “${to}” on ${plural(r.changed, 'account')}.` : '');
                renderTags();
            };
            inp.addEventListener('input', () => tv.renaming && (tv.renaming.draft = inp.value));
            inp.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    save();
                } else if (e.key === 'Escape') {
                    tv.renaming = null;
                    renderTags();
                }
            });
            parts.push(
                el(
                    'div',
                    { className: 'picked-row' },
                    el('span', { className: 'picked-what' }, 'Rename ', el('b', {}, `“${tagLabel}”`), ' to'),
                    inp,
                    el(
                        'span',
                        { className: 'picked-actions' },
                        el('button', { type: 'button', className: 'btn btn-small btn-primary', onclick: save }, 'Save'),
                        el('button', { type: 'button', className: 'btn btn-small', onclick: () => ((tv.renaming = null), renderTags()) }, 'Cancel')
                    ),
                    el('span', { className: 'hint' }, 'Every account with it gets the new name. If one already has a tag by that name, the two become one.')
                )
            );
        } else if (tv.tag) {
            const n = tagCount.get(tv.tag).n;
            parts.push(
                el(
                    'div',
                    { className: 'picked-row' },
                    el('span', { className: 'picked-what' }, el('span', { className: 'ut', style: `--h:${RP.tagHue(tagLabel)}` }, el('span', { className: 'ut-t' }, tagLabel)), ` on ${plural(n, 'account')}`),
                    el(
                        'span',
                        { className: 'picked-actions' },
                        el('button', { type: 'button', className: 'btn btn-small', title: 'Add a Blocking filter that hides or highlights their posts and comments', onclick: () => (openEditor('tags', null, { tags: [tagLabel] }), showPanel('blocking', { focus: true })) }, icon('shield', 14), 'Filter them'),
                        el('button', { type: 'button', className: 'btn btn-small', onclick: () => ((tv.renaming = { tag: tv.tag, draft: tagLabel }), renderTags({ focus: 'rename' })) }, icon('pencil', 14), 'Rename'),
                        armButton(`tag:${tv.tag}`, 'Remove from everyone', `Remove from ${plural(n, 'account')}?`, async () => {
                            const r = await tagOp({ op: 'drop', tag: tagLabel });
                            if (r.ok) tagsStatus(`Removed “${tagLabel}” from ${plural(r.changed, 'account')}.`);
                        })
                    )
                )
            );
        }
        if (tv.sub) {
            const n = subCount.get(tv.sub).n;
            parts.push(
                el(
                    'div',
                    { className: 'picked-row' },
                    el('span', { className: 'picked-what' }, el('span', { className: 'fchip pick on' }, icon('flag', 12), el('span', { className: 'ut-t' }, `r/${subLabel}`)), ` on ${plural(n, 'account')}`),
                    el(
                        'span',
                        { className: 'picked-actions' },
                        el('button', { type: 'button', className: 'btn btn-small', title: 'Add a Blocking filter that hides or highlights their posts and comments', onclick: () => (openEditor('flagged', null, { subs: [subLabel] }), showPanel('blocking', { focus: true })) }, icon('shield', 14), 'Filter them'),
                        el('a', { className: 'btn btn-small', href: `https://www.reddit.com/r/${encodeURIComponent(subLabel)}/`, target: '_blank', rel: 'noopener' }, `Open r/${subLabel} ↗`),
                        armButton(`sub:${tv.sub}`, 'Remove from everyone', `Remove from ${plural(n, 'account')}?`, async () => {
                            const r = await flagOp({ op: 'drop', sub: tv.sub });
                            if (r.ok) tagsStatus(`Removed r/${subLabel} from ${plural(r.changed, 'account')}. SnarkScan won’t add it back to them.`);
                        })
                    )
                )
            );
        }
        picked.replaceChildren(...parts, el('button', { type: 'button', className: 'text-btn picked-clear', onclick: () => setView({ tag: '', sub: '' }) }, icon('x', 14), 'Clear'));
    }

    // ---- the rows ----
    $('tagsList').replaceChildren(
        ...shown.slice(0, tv.limit).map((r) => {
            const { key, name } = r;
            flagOrder.set(key, r.flags.map((f) => f.sub));
            const mainSub = r.flags[0]?.sub;
            const chips = [
                ...(showTags ? r.tags.map((t) => tagChip(key, name, t)) : []),
                ...r.shownFlags.map((f, i) => flagChip(key, name, { ...f, main: f.sub === mainSub }, i, r.shownFlags.length)),
                addBox(r)
            ];
            // The trash removes what this row shows, nothing the view hides.
            const rowTags = showTags ? r.tags : [];
            const rowSubs = r.shownFlags.map((f) => f.sub);
            const what = [rowTags.length && plural(rowTags.length, 'tag'), rowSubs.length && plural(rowSubs.length, 'flagged community').replace(/ys$/, 'ies')].filter(Boolean).join(' and ');
            const id = `row:${key}`;
            const isArmed = tv.armed.id === id;
            return el(
                'li',
                {},
                el('span', { className: 'who-col' }, profileLink(name), r.at ? el('small', { className: 'when', title: `First added ${fmtDay(r.at)}` }, `Added ${ago(r.at)}`) : null),
                el('span', { className: 'tagchips' }, ...chips),
                el('button', {
                    type: 'button',
                    className: `icon-button danger${isArmed ? ' armed' : ''}`,
                    title: isArmed ? `Click again to remove ${what} from u/${name}` : `Remove the ${what} shown here from u/${name}`,
                    'aria-label': isArmed ? `Confirm: remove ${what} from u/${name}` : `Remove ${what} from u/${name}`,
                    html: isArmed ? `${svg('trash', 14)}<span>Remove ${rowTags.length + rowSubs.length === 1 ? 'it' : `these ${rowTags.length + rowSubs.length}`}?</span>` : svg('trash', 16),
                    // First click only arms it: removed tags and communities don't come back on their own.
                    onclick: () =>
                        arm(id, async () => {
                            if (rowTags.length) await tagOp({ op: 'remove', key, tags: rowTags });
                            if (rowSubs.length) await flagOp({ op: 'unflag', key, subs: rowSubs });
                        })
                })
            );
        })
    );
    const more = $('tagsMore');
    more.hidden = shown.length <= tv.limit;
    more.textContent = `Show ${Math.min(PAGE, shown.length - tv.limit)} more (${(shown.length - tv.limit).toLocaleString()} left)`;

    const filtered = shown.length !== all.length;
    $('tagsShowing').textContent = all.length ? (filtered ? `Showing ${shown.length.toLocaleString()} of ${plural(all.length, 'account')}` : plural(all.length, 'account')) : '';
    $('tagsCount').textContent = all.length ? `(${all.length})` : '';
    $('tagsEmpty').hidden = all.length > 0;
    $('tagsList').hidden = !all.length;
    if (all.length && !shown.length) {
        $('tagsList').append(
            el(
                'li',
                { className: 'none' },
                'No accounts match.',
                el(
                    'button',
                    {
                        type: 'button',
                        className: 'text-btn',
                        onclick: () => {
                            $('tagSearch').value = '';
                            setView({ view: 'all', source: 'any', tag: '', sub: '' });
                        }
                    },
                    'Show everything'
                )
            )
        );
    }

    if (keep) {
        const f = document.querySelector(`[data-focus="${CSS.escape(keep)}"]`);
        if (f) {
            f.focus({ preventScroll: true });
            if (f.tagName === 'INPUT') {
                const at = caret ?? f.value.length;
                f.setSelectionRange(at, at);
            }
        }
    }
}

$('tagSearch').addEventListener('input', () => {
    tv.limit = PAGE;
    renderTags();
});
$('tagsSource').addEventListener('change', (e) => setView({ source: e.target.value }));
$('tagsSort').addEventListener('change', (e) => setView({ sort: e.target.value }));
$('tagsMore').addEventListener('click', () => {
    tv.limit += PAGE;
    renderTags();
});

// "Add": someone you haven't tagged yet, or more for someone you have.
$('tagAdd').addEventListener('submit', async (e) => {
    e.preventDefault();
    const user = RP.cleanName($('tagAddUser').value);
    if (!RP.isRealUser(user)) return tagsStatus('Type a Reddit username, like u/example.', false);
    if (!$('tagAddWhat').value.trim()) return tagsStatus('Type a tag or a community (r/name) to add.', false);
    const sent = $('tagAddWhat').value;
    const done = await addLabels(RP.key(user), user, sent);
    if (done === null) return;
    // Clear only what was sent: keep anything typed while it saved.
    if ($('tagAddWhat').value === sent) $('tagAddWhat').value = '';
    if (!done.text) return tagsStatus(done.full ? `u/${user} has the most tags an account can have (12).` : `u/${user} already has all of those.`, !done.full);
    tagsStatus(`Added ${done.text} to u/${user}.${done.full ? FULL_NOTE : ''}`, !done.full);
});

// =====================================================================
// What's new, startup and live updates
// =====================================================================

for (const node of document.querySelectorAll('.wn-version, .version')) node.textContent = VERSION;
if (location.hash === '#whats-new') $('whatsNew').hidden = false;
$('wnClose').addEventListener('click', () => {
    $('whatsNew').hidden = true;
    history.replaceState(null, '', `#${currentPanel}`);
});

// Every tag in use, most used first (suggestions in the "Your tags" filter).
let knownTags = [];
function setKnownTags(rpTags) {
    const count = new Map();
    for (const v of Object.values(rpTags || {})) {
        for (const t of v?.tags || []) {
            const k = t.toLowerCase();
            count.set(k, { tag: count.get(k)?.tag || t, n: (count.get(k)?.n || 0) + 1 });
        }
    }
    knownTags = [...count.values()].sort((a, b) => b.n - a.n).map((x) => x.tag);
}

async function loadAll() {
    const r = await chrome.storage.local.get(['rpSettings', 'rpBlocking', 'rpHidden', 'rpRate', 'rpTags', 'rpFlags']);
    setKnownTags(r.rpTags);
    setKnownSubs(r.rpFlags);
    settings = { ...RP_DEFAULTS.SETTINGS, ...(r.rpSettings || {}) };
    bk = RP_DEFAULTS.normalizeBlocking(r.rpBlocking);
    hiddenAccounts = r.rpHidden || {};
    rate = r.rpRate || null;
}

let cacheTimer = 0;
let flagsTimer = 0;
chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes.rpSettings) {
        settings = { ...RP_DEFAULTS.SETTINGS, ...(changes.rpSettings.newValue || {}) };
        renderSettings();
        if (!ui.editing && !ui.profileForm && !ui.subsForm) renderBlocking();
    }
    if (changes.rpBlocking) {
        // Always take the latest (the dock and popup write it too); only the
        // redraw waits while a form is open, and forms save into this copy.
        bk = RP_DEFAULTS.normalizeBlocking(changes.rpBlocking.newValue);
        if (!ui.editing && !ui.profileForm && !ui.subsForm) renderBlocking();
    }
    if (changes.rpHidden) {
        hiddenAccounts = changes.rpHidden.newValue || {};
        if (!ui.editing && !ui.profileForm && !ui.subsForm) renderBlocking();
    }
    if (changes.rpTags) {
        setKnownTags(changes.rpTags.newValue);
        renderTags();
    }
    // SnarkScan can add flags in bursts while Reddit is open: redraw at most every half second.
    if (changes.rpFlags && !flagsTimer) {
        flagsTimer = setTimeout(() => {
            flagsTimer = 0;
            renderTags();
        }, 500);
    }
    if (changes.rpRate) {
        rate = changes.rpRate.newValue || null;
        renderApiStatus();
    }
    if (changes.rpCloud || changes.rpCloudStats) renderCloud();
    if (changes.rpStats) {
        renderCloud();
        if (!$('panel-stats').hidden && !confirmReset) renderStats();
    }
    // Cache entries change constantly while Reddit is open: recount at most every 2s.
    if (!cacheTimer && Object.keys(changes).some((k) => /^[camhs]:/.test(k))) {
        cacheTimer = setTimeout(() => {
            cacheTimer = 0;
            if (!$('panel-data').hidden) renderCacheStats();
        }, 2000);
    }
});

// Draw with the defaults right away: Chrome's first storage read can take
// seconds (e.g. just after install), and until then every menu would show its
// first option. The saved values replace these as soon as they arrive.
fillIcons();
renderSettings();

loadAll().then(() => {
    fillIcons();
    renderSettings();
    renderBlocking();
    renderTags();
    renderCloud();
    const h = location.hash.slice(1);
    showPanel(PANELS.includes(h) ? h : 'general');
    send({ type: 'rp:cloudRefresh' }).then(renderCloud); // picks up revoked codes, new versions and the cloud total
    if (h === 'cloud') $('cloudCode').focus();
});
