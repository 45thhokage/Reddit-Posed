// Styles for the badge and card. Both live in shadow roots so Reddit's CSS
// can't reach in and ours can't leak out. Palette follows X-Posed's Graphite.
(() => {
    'use strict';
    const RP = globalThis.RP;

    const TOKENS = `
    :host {
        --rp-font: 'Segoe UI', ui-sans-serif, system-ui, -apple-system, sans-serif;
        --rp-surface: #1c1f22;
        --rp-surface-2: #25292d;
        --rp-inset: #16181b;
        --rp-border: #353b40;
        --rp-text: #ecf0f1;
        --rp-muted: #a5afb6;
        /* Accent (Settings → Display): set on <html> by inject.js, inherited here. */
        --rp-accent: var(--rp-user-accent-dark, #91d2c2);
        --rp-accent-soft: color-mix(in srgb, var(--rp-accent) 10%, transparent);
        --rp-accent-line: color-mix(in srgb, var(--rp-accent) 40%, transparent);
        --rp-on-accent: var(--rp-user-ink-dark, #102b25);
        --rp-alert: #e7b36a;
        --rp-alert-soft: rgba(231, 179, 106, .12);
        --rp-danger: #f38585;
        --rp-danger-soft: rgba(243, 133, 133, .1);
        --rp-danger-light: #f6b2b2;
        --rp-premium: #f0b35b;
        --rp-admin: #ff6a3d;
        --rp-filter: #c3a06c;
        --rp-filter-soft: rgba(195, 160, 108, .1);
        --rp-shadow: 0 10px 30px rgba(0, 0, 0, .35);
        --ut-fg: 72%;
        --ut-bg: 50% / .14;
        color-scheme: dark;
    }
    :host([data-theme="light"]) {
        --rp-surface: #ffffff;
        --rp-surface-2: #f0f2f2;
        --rp-inset: #f7f8f8;
        --rp-border: #d6dcdc;
        --rp-text: #20272a;
        --rp-muted: #59656b;
        --rp-accent: var(--rp-user-accent-light, #236c5c);
        --rp-accent-soft: color-mix(in srgb, var(--rp-accent) 8%, transparent);
        --rp-accent-line: color-mix(in srgb, var(--rp-accent) 35%, transparent);
        --rp-on-accent: #ffffff;
        --rp-alert: #895314;
        --rp-alert-soft: rgba(137, 83, 20, .08);
        --rp-danger: #ad3535;
        --rp-danger-soft: rgba(173, 53, 53, .07);
        --rp-danger-light: #c25b5b;
        --rp-premium: #9a6512;
        --rp-admin: #c2410c;
        --rp-filter: #906124;
        --rp-filter-soft: rgba(144, 97, 36, .08);
        --rp-shadow: 0 10px 30px rgba(20, 30, 40, .16);
        --ut-fg: 32%;
        --ut-bg: 45% / .1;
        color-scheme: light;
    }`;

    // Personal tags: hue comes from the tag text (RP.tagHue), so a tag looks the same everywhere.
    const TAG_CSS = `
    .ut {
        display: inline-flex; align-items: center; gap: 3px; max-width: 120px; min-width: 0;
        padding: 0 6px; border-radius: 999px; white-space: nowrap;
        color: hsl(var(--h) 65% var(--ut-fg));
        background: hsl(var(--h) 60% var(--ut-bg));
        border: 1px solid hsl(var(--h) 55% var(--ut-fg) / .35);
    }
    .ut-t { min-width: 0; overflow: hidden; text-overflow: ellipsis; }`;

    RP.BADGE_CSS = `
    ${TOKENS}
    /* position + z-index keep the badge above new Reddit's full-post click overlay */
    :host { display: inline-flex; flex: none; vertical-align: middle; margin: 0 4px; line-height: 1; position: relative; z-index: 2; overflow-wrap: normal; word-break: normal; white-space: nowrap; }
    button { all: unset; }
    .main {
        all: unset;
        box-sizing: border-box;
        display: inline-flex;
        align-items: center;
        gap: 4px;
        height: 20px;
        padding: 0 7px;
        border-radius: 999px;
        border: 1px solid rgba(165, 175, 182, .22);
        background: rgba(165, 175, 182, .08);
        color: var(--rp-muted);
        font: 600 11px/1 var(--rp-font);
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
        cursor: pointer;
        transition: background-color .12s, border-color .12s, color .12s;
    }
    .main:hover, .main[aria-expanded="true"] {
        background: rgba(165, 175, 182, .16);
        border-color: rgba(165, 175, 182, .4);
        color: var(--rp-text);
    }
    button:focus-visible { outline: 2px solid var(--rp-accent); outline-offset: 1px; }
    svg { flex: none; display: block; }
    .name { color: var(--rp-text); font-weight: 600; }
    .sep { opacity: .5; }
    .age:empty, .sep[hidden], .name:empty { display: none; }
    .main[data-tone="new"] { color: var(--rp-alert); border-color: color-mix(in srgb, var(--rp-alert) 45%, transparent); background: var(--rp-alert-soft); }
    .main[data-tone="gone"] { color: var(--rp-danger); border-color: color-mix(in srgb, var(--rp-danger) 40%, transparent); background: var(--rp-danger-soft); }
    .main[data-hidden="true"] { color: var(--rp-accent); border-color: var(--rp-accent-line); background: var(--rp-accent-soft); }
    .ico[hidden], .karma:empty, .flt:empty { display: none; }
    .ico { display: inline-flex; }
    .karma { opacity: .9; }
    .age:not(:empty) + .karma::before { content: '·'; margin-right: 4px; opacity: .6; }
    .flt { display: inline-flex; color: var(--rp-filter); }

    /* Settings → Display: size and background. */
    :host([data-size="small"]) .main { height: 17px; padding: 0 5px; gap: 3px; font-size: 10px; }
    :host([data-size="small"]) svg { width: 10px; height: 10px; }
    :host([data-size="large"]) .main { height: 23px; padding: 0 9px; gap: 5px; font-size: 12.5px; }
    :host([data-size="large"]) svg { width: 14px; height: 14px; }
    :host([data-bg="off"]) .main { padding: 0 2px; border-color: transparent !important; background: transparent !important; }
    :host([data-bg="off"]) .main:hover, :host([data-bg="off"]) .main[aria-expanded="true"] { text-decoration: underline; }
    ${TAG_CSS}
    .ut { height: 14px; font: 600 10px/1 var(--rp-font); }
    .utags { display: inline-flex; gap: 3px; min-width: 0; }
    .utags:empty { display: none; }
    /* Flagged communities: a flag and how many (the card lists them). */
    .fl { display: inline-flex; align-items: center; gap: 2px; color: var(--rp-filter); font-variant-numeric: tabular-nums; }
    .fl:empty { display: none; }
    /* Coloured by a matching Flagged communities filter: a solid flag in that colour. */
    .fl[data-colored] svg { fill: currentColor; fill-opacity: 1; }
    .fl[data-colored] span { font-weight: 700; }
    .qb {
        box-sizing: border-box; display: inline-flex; align-items: center; gap: 3px; height: 20px; margin-left: 3px; padding: 0 7px;
        border-radius: 999px; border: 1px solid color-mix(in srgb, var(--rp-danger) 30%, transparent);
        color: var(--rp-danger); font: 600 11px/1 var(--rp-font); white-space: nowrap; cursor: pointer;
        transition: background-color .12s, border-color .12s;
    }
    .qb:hover { background: var(--rp-danger-soft); border-color: color-mix(in srgb, var(--rp-danger) 55%, transparent); }
    .qb[data-state="busy"] { cursor: progress; opacity: .75; }
    .qb[data-state="done"] { color: var(--rp-muted); border-color: rgba(165, 175, 182, .25); cursor: default; }
    .qb[data-state="done"]:hover { background: none; }
    .qb[hidden] { display: none; }
    /* Comments by this account in the thread: click to jump to the next one. */
    .tc {
        box-sizing: border-box; display: inline-flex; align-items: center; gap: 3px; height: 20px; margin-left: 3px; padding: 0 6px;
        border-radius: 999px; border: 1px solid rgba(165, 175, 182, .22); color: var(--rp-muted);
        font: 600 11px/1 var(--rp-font); font-variant-numeric: tabular-nums; white-space: nowrap; cursor: pointer;
    }
    .tc:hover { color: var(--rp-text); border-color: rgba(165, 175, 182, .45); background: rgba(165, 175, 182, .1); }
    .tc[hidden] { display: none; }
    :host([data-size="small"]) .tc { height: 17px; font-size: 10px; padding: 0 5px; }
    :host([data-size="large"]) .tc { height: 23px; font-size: 12.5px; }
    :host([data-bg="off"]) .tc { border-color: transparent; }
    `;

    // The filter dock (content/dock.js): bottom-left pill + panel above it.
    RP.DOCK_CSS = `
    ${TOKENS}
    :host { all: initial; position: fixed; left: 16px; bottom: 16px; z-index: 2147482990; }
    *, *::before, *::after { box-sizing: border-box; }
    [hidden] { display: none !important; }
    .dock { display: flex; flex-direction: column; align-items: flex-start; gap: 8px; font: 500 12.5px/1.4 var(--rp-font); color: var(--rp-text); }
    button { font: inherit; color: inherit; cursor: pointer; }
    button:focus-visible, select:focus-visible { outline: 2px solid var(--rp-accent); outline-offset: 2px; }
    .pill {
        appearance: none; display: inline-flex; align-items: center; gap: 7px; height: 32px; margin: 0; padding: 0 12px 0 10px;
        border: 1px solid var(--rp-border); border-radius: 999px; background: color-mix(in srgb, var(--rp-surface) 92%, transparent);
        box-shadow: 0 6px 18px rgba(0, 0, 0, .22); backdrop-filter: blur(8px); color: var(--rp-muted); font-weight: 600;
        transition: border-color .15s, color .15s, transform .15s;
    }
    .pill:hover { color: var(--rp-text); border-color: var(--rp-accent-line); transform: translateY(-1px); }
    .pill svg { color: var(--rp-muted); }
    .pill[data-state="active"] { color: var(--rp-text); }
    .pill[data-state="active"] svg { color: var(--rp-filter); }
    .pill[data-state="paused"] { color: var(--rp-alert); border-color: color-mix(in srgb, var(--rp-alert) 45%, transparent); }
    .pill[data-state="paused"] svg { color: var(--rp-alert); }
    .pill em { font-style: normal; color: var(--rp-accent); font-weight: 600; }
    .panel {
        width: 272px; padding: 12px; border: 1px solid var(--rp-border); border-radius: 12px; background: var(--rp-surface);
        box-shadow: var(--rp-shadow); animation: rise .14s ease;
    }
    @keyframes rise { from { opacity: 0; transform: translateY(6px); } }
    .p-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 4px; font-size: 13.5px; }
    .x { appearance: none; display: grid; place-items: center; width: 26px; height: 26px; margin: -4px -4px 0 0; padding: 0; border: 0; border-radius: 6px; background: none; color: var(--rp-muted); }
    .x:hover { background: var(--rp-surface-2); color: var(--rp-text); }
    .sum { margin: 0 0 12px; color: var(--rp-muted); font-size: 12px; }
    .field { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 8px; color: var(--rp-muted); font-size: 12px; }
    select { flex: 1; min-width: 0; max-width: 170px; height: 30px; padding: 0 8px; border: 1px solid var(--rp-border); border-radius: 7px; background: var(--rp-inset); color: var(--rp-text); font: inherit; }
    .auto { display: flex; gap: 6px; align-items: flex-start; margin: -2px 0 8px; color: var(--rp-accent); font-size: 11.5px; overflow-wrap: anywhere; }
    .auto span, .sum { min-width: 0; overflow-wrap: anywhere; }
    .auto svg { flex: none; margin-top: 2px; }
    .seg { display: grid; grid-template-columns: 1fr 1fr; gap: 3px; padding: 3px; margin-bottom: 10px; border: 1px solid var(--rp-border); border-radius: 9px; background: var(--rp-inset); }
    .seg button { appearance: none; height: 28px; margin: 0; border: 0; border-radius: 6px; background: none; color: var(--rp-muted); font-weight: 600; }
    .seg button[aria-pressed="true"] { background: var(--rp-accent); color: var(--rp-on-accent); }
    .btns { display: grid; gap: 6px; }
    .b {
        appearance: none; display: flex; align-items: center; gap: 8px; height: 32px; margin: 0; padding: 0 10px;
        border: 1px solid var(--rp-border); border-radius: 8px; background: var(--rp-surface-2); font-weight: 600;
    }
    .b svg { color: var(--rp-muted); }
    .b:hover:not(:disabled) { border-color: var(--rp-accent-line); }
    .b:disabled { opacity: .5; cursor: default; }
    .foot { display: flex; justify-content: space-between; margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--rp-border); }
    .link { appearance: none; margin: 0; padding: 0; border: 0; background: none; color: var(--rp-accent); font-size: 12px; font-weight: 600; }
    .link.dim { color: var(--rp-muted); font-weight: 500; }
    .link:hover { text-decoration: underline; }
    @media (prefers-reduced-motion: reduce) { .panel { animation: none; } .pill { transition: none; } }
    @media print { :host { display: none; } }
    `;

    // The slim bar left in place of a post or comment a filter hid.
    RP.BAR_CSS = `
    ${TOKENS}
    :host { display: block; margin: 4px 0; }
    .bar {
        display: flex; align-items: center; gap: 8px; min-height: 32px; padding: 5px 6px 5px 10px;
        border: 1px dashed color-mix(in srgb, var(--rp-filter) 45%, transparent); border-radius: 8px;
        background: var(--rp-filter-soft); color: var(--rp-muted); font: 500 12px/1.3 var(--rp-font);
    }
    svg { flex: none; color: var(--rp-filter); }
    .what { flex: none; color: var(--rp-text); font-weight: 600; }
    .why { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    button {
        appearance: none; flex: none; margin: 0; padding: 4px 10px; border-radius: 6px; cursor: pointer;
        border: 1px solid var(--rp-border); background: var(--rp-surface); color: var(--rp-text); font: 600 12px/1.2 var(--rp-font);
    }
    button:hover { border-color: var(--rp-filter); }
    button:focus-visible { outline: 2px solid var(--rp-accent); outline-offset: 1px; }
    @media (max-width: 520px) { .what { display: none; } }
    `;

    RP.CARD_CSS = `
    ${TOKENS}
    :host { all: initial; position: fixed; inset: 0 auto auto 0; z-index: 2147483000; }
    *, *::before, *::after { box-sizing: border-box; }
    [hidden] { display: none !important; }
    .card {
        position: fixed;
        top: 0;
        left: 0;
        width: 340px;
        max-width: calc(100vw - 20px);
        max-height: calc(100dvh - 20px);
        display: flex;
        flex-direction: column;
        overflow: hidden;
        border-radius: 12px;
        border: 1px solid var(--rp-border);
        background: var(--rp-surface);
        color: var(--rp-text);
        box-shadow: var(--rp-shadow);
        font: 400 13px/1.5 var(--rp-font);
        text-align: left;
        opacity: 0;
        transform: translateY(4px);
        transition: opacity .12s ease, transform .12s ease;
    }
    .card.visible { opacity: 1; transform: none; }
    .card:focus { outline: none; }
    .scroll { overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin; }

    /* Hero: the profile's banner, or a gradient in a hue unique to the username. */
    .hero {
        position: relative; height: 68px; flex: none; overflow: hidden;
        background:
            radial-gradient(120% 140% at 0% 0%, hsl(var(--hh) 55% 42% / .9), transparent 60%),
            radial-gradient(120% 160% at 100% 100%, hsl(calc(var(--hh) + 50) 50% 30% / .9), transparent 65%),
            hsl(calc(var(--hh) + 20) 30% 18%);
    }
    :host([data-theme="light"]) .hero {
        background:
            radial-gradient(120% 140% at 0% 0%, hsl(var(--hh) 70% 78%), transparent 60%),
            radial-gradient(120% 160% at 100% 100%, hsl(calc(var(--hh) + 50) 65% 82%), transparent 65%),
            hsl(calc(var(--hh) + 20) 45% 90%);
    }
    .hero.gone { filter: grayscale(.85); }
    .hero-img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
    .hero::after { content: ''; position: absolute; inset: auto 0 0 0; height: 34px; background: linear-gradient(transparent, var(--rp-surface)); }
    .head { position: relative; display: flex; gap: 12px; align-items: flex-start; margin-top: -30px; padding: 0 12px 10px 14px; }
    .avatar {
        flex: none; width: 60px; height: 60px; border-radius: 14px; object-fit: cover;
        background: var(--rp-surface-2); border: 3px solid var(--rp-surface); box-shadow: 0 0 0 1px var(--rp-border);
        display: grid; place-items: center; color: var(--rp-muted); font-size: 20px; font-weight: 700;
    }
    .ident { flex: 1; min-width: 0; padding-top: 33px; }
    .name-line { display: flex; align-items: center; gap: 6px; min-width: 0; }
    .name { font-size: 17px; font-weight: 700; line-height: 22px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .handle { color: var(--rp-muted); font-size: 13px; line-height: 18px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    /* Floats over the hero, readable on any banner. */
    .head-actions {
        position: absolute; top: 8px; right: 8px; z-index: 2; display: flex; gap: 2px; padding: 2px; border-radius: 10px;
        background: color-mix(in srgb, var(--rp-surface) 72%, transparent); backdrop-filter: blur(8px);
    }
    .icon-btn {
        appearance: none; display: grid; place-items: center; width: 30px; height: 30px; margin: 0; padding: 0;
        border: 1px solid transparent; border-radius: 7px; background: transparent; color: var(--rp-muted);
        cursor: pointer; text-decoration: none;
    }
    .icon-btn:hover { background: var(--rp-surface-2); border-color: var(--rp-border); color: var(--rp-text); }
    .icon-btn:focus-visible, .action:focus-visible, .copy-id:focus-visible, a.chip:focus-visible { outline: 2px solid var(--rp-accent); outline-offset: -2px; }

    .tags { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 6px; }
    /* One line, always: long labels ("Mod of r/SomeVeryLongName") end in "…" */
    .tag {
        display: inline-flex; align-items: center; gap: 4px; height: 19px; max-width: 100%; min-width: 0; padding: 0 7px; border-radius: 999px;
        font-size: 11px; font-weight: 600; line-height: 1; border: 1px solid var(--rp-border); color: var(--rp-muted); white-space: nowrap;
    }
    .tag-t { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
    /* Lighter than NSFW's red: worth noticing, not alarming. */
    .tag.danger-light { color: var(--rp-danger-light); border-color: color-mix(in srgb, var(--rp-danger-light) 35%, transparent); background: color-mix(in srgb, var(--rp-danger-light) 7%, transparent); }
    .tag svg { width: 11px; height: 11px; }
    .tag.premium { color: var(--rp-premium); border-color: color-mix(in srgb, var(--rp-premium) 40%, transparent); }
    .tag.admin { color: var(--rp-admin); border-color: color-mix(in srgb, var(--rp-admin) 45%, transparent); }
    .tag.alert { color: var(--rp-alert); border-color: color-mix(in srgb, var(--rp-alert) 45%, transparent); background: var(--rp-alert-soft); }
    .tag.danger { color: var(--rp-danger); border-color: color-mix(in srgb, var(--rp-danger) 40%, transparent); background: var(--rp-danger-soft); }
    .tag.accent { color: var(--rp-accent); border-color: var(--rp-accent-line); background: var(--rp-accent-soft); }

    ${TAG_CSS}
    .mytags { display: flex; flex-wrap: wrap; align-items: center; gap: 5px; margin: 0 14px 10px; }
    .mytags .ut { height: 22px; max-width: 100%; padding: 0 3px 0 8px; font-size: 12px; font-weight: 600; }
    .mytags .ut button {
        appearance: none; display: grid; place-items: center; width: 16px; height: 16px; margin: 0; padding: 0;
        border: 0; border-radius: 999px; background: transparent; color: inherit; cursor: pointer; opacity: .7;
    }
    .mytags .ut button:hover { opacity: 1; background: hsl(var(--h) 60% var(--ut-fg) / .18); }
    .mytags .ut button:focus-visible { outline: 2px solid currentColor; opacity: 1; }
    .tag-input {
        flex: 1 1 90px; min-width: 90px; height: 22px; margin: 0; padding: 0 8px;
        border: 1px dashed var(--rp-border); border-radius: 999px; background: transparent; color: var(--rp-text);
        font: 500 12px/1 var(--rp-font); outline: none;
    }
    .tag-input::placeholder { color: var(--rp-muted); }
    .tag-input:hover { border-color: var(--rp-accent-line); }
    .tag-input:focus { border-style: solid; border-color: var(--rp-accent); background: var(--rp-inset); }
    .tag-input:disabled { display: none; }
    .tag-suggest { display: flex; flex-wrap: wrap; gap: 5px; margin: -4px 14px 10px; }
    .tag-suggest:empty { display: none; }
    .tag-suggest .ut { height: 22px; padding: 0 8px; font-size: 12px; font-weight: 500; cursor: pointer; opacity: .8; }
    .tag-suggest .ut:hover, .tag-suggest .ut.active { opacity: 1; box-shadow: 0 0 0 1px hsl(var(--h) 55% var(--ut-fg) / .6); }

    .bio {
        margin: 0 14px 10px; color: var(--rp-muted); font-size: 12.5px; line-height: 1.45;
        display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere;
    }

    .body { padding: 0 14px 12px; }
    .box { border: 1px solid var(--rp-border); border-radius: 10px; background: var(--rp-inset); overflow: hidden; }
    .box .row { padding: 0 12px; min-height: 40px; }
    .box .row + .row { border-top: 1px solid var(--rp-border); }
    .row { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 30px; }
    .label { color: var(--rp-muted); font-size: 12.5px; flex: none; }
    .value { font-weight: 600; text-align: right; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .value a { color: inherit; text-decoration: none; }
    .value a:hover { text-decoration: underline; }
    .value .dim { color: var(--rp-muted); font-weight: 400; }
    .value .warn { color: var(--rp-alert); }
    .box .value { font-weight: 700; }

    .stats {
        display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); margin-top: 10px;
        border: 1px solid var(--rp-border); border-radius: 10px; background: var(--rp-inset);
    }
    .stat { padding: 9px 4px 8px; text-align: center; min-width: 0; }
    .stat + .stat { border-left: 1px solid var(--rp-border); }
    .stat b { display: block; font-size: 14.5px; font-weight: 700; line-height: 20px; font-variant-numeric: tabular-nums; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .stat span { display: block; color: var(--rp-muted); font-size: 11.5px; line-height: 16px; white-space: nowrap; }

    /* Timeline: sign-up to today, a dot per recent post/comment, silences hatched. */
    .timeline { margin-top: 12px; }
    .tl-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; margin-bottom: 8px; font-size: 13px; font-weight: 600; }
    .tl-head span { color: var(--rp-muted); font-size: 11.5px; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .tl-track { position: relative; height: 22px; border-radius: 6px; background: var(--rp-inset); border: 1px solid var(--rp-border); }
    .tl-track::before { content: ''; position: absolute; left: 8px; right: 8px; top: 50%; height: 2px; margin-top: -1px; border-radius: 2px; background: color-mix(in srgb, var(--rp-muted) 30%, transparent); }
    .tl-in { position: absolute; inset: 0 8px; }
    .tl-gap {
        position: absolute; top: 3px; bottom: 3px; border-radius: 4px;
        background: repeating-linear-gradient(135deg, color-mix(in srgb, var(--rp-alert) 30%, transparent) 0 3px, transparent 3px 7px);
        border: 1px solid color-mix(in srgb, var(--rp-alert) 45%, transparent);
    }
    .tl-dot { position: absolute; top: 50%; width: 6px; height: 6px; margin: -3px 0 0 -3px; border-radius: 50%; background: var(--rp-accent); opacity: .75; }
    .tl-mark { position: absolute; top: 2px; bottom: 2px; width: 2px; margin-left: -1px; border-radius: 2px; background: var(--rp-text); }
    .tl-mark.susp { background: var(--rp-danger); }
    .tl-axis { position: relative; height: 16px; margin: 4px 8px 0; color: var(--rp-muted); font-size: 10.5px; font-variant-numeric: tabular-nums; }
    .tl-axis span { position: absolute; top: 0; transform: translateX(-50%); white-space: nowrap; }
    .tl-axis span:first-child { transform: none; }
    .tl-axis span:last-child { transform: translateX(-100%); }

    .seen-line { margin: -2px 0 4px; color: var(--rp-muted); font-size: 11.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

    .section-title { margin: 14px 0 4px; font-size: 13px; font-weight: 600; }
    .divider { height: 1px; background: var(--rp-border); margin: 8px 0 6px; }
    .chips { display: flex; flex-wrap: wrap; gap: 5px; margin: 4px 0 2px; }
    .chip {
        display: inline-flex; align-items: center; gap: 5px; max-width: 100%; height: 24px; padding: 0 8px;
        border-radius: 7px; background: var(--rp-surface-2); border: 1px solid var(--rp-border);
        color: var(--rp-text); font-size: 12px; font-weight: 500; text-decoration: none; white-space: nowrap;
    }
    .chip:hover { border-color: var(--rp-accent-line); }
    .chip.here { border-color: var(--rp-accent-line); background: var(--rp-accent-soft); color: var(--rp-accent); font-weight: 600; }
    .chip.here em { color: inherit; opacity: .8; }
    .chip span { overflow: hidden; text-overflow: ellipsis; }
    .chip em { font-style: normal; color: var(--rp-muted); font-variant-numeric: tabular-nums; }
    /* Chips with a link and a button inside (Top communities). */
    .chip a { display: inline-flex; align-items: center; gap: 5px; min-width: 0; color: inherit; text-decoration: none; }
    .chip a:hover span { text-decoration: underline; }
    .chip a:focus-visible { outline: 2px solid var(--rp-accent); outline-offset: 2px; border-radius: 4px; }
    .chip button {
        appearance: none; display: grid; place-items: center; width: 16px; height: 16px; margin: 0 -4px 0 -1px; padding: 0;
        border: 0; border-radius: 999px; background: transparent; color: inherit; cursor: pointer; opacity: .7;
    }
    .chip button:hover { opacity: 1; background: color-mix(in srgb, currentColor 16%, transparent); }
    .chip button:focus-visible { outline: 2px solid currentColor; opacity: 1; }
    .chip .flag-btn { color: var(--rp-muted); opacity: 0; }
    .chip:hover .flag-btn, .chip:focus-within .flag-btn { opacity: .8; }
    @media (hover: none) { .chip .flag-btn { opacity: .6; } }
    .chip.flag { gap: 4px; padding-left: 7px; font-weight: 600; }
    .chip.flag > svg { flex: none; }
    .chip.flag.snark { color: var(--rp-filter); border-color: color-mix(in srgb, var(--rp-filter) 45%, transparent); background: var(--rp-filter-soft); }
    .chip.flag.you { color: var(--rp-accent); border-color: var(--rp-accent-line); background: var(--rp-accent-soft); }
    .chip.flag em { color: inherit; opacity: .8; }
    /* Two or more: drag to reorder. The first (main) one has a solid flag. */
    .chip.flag[draggable="true"] { cursor: grab; }
    .chip.flag[draggable="true"]:active { cursor: grabbing; }
    .chip.flag.dragging { opacity: .4; }
    .chip.flag[data-drop="before"] { box-shadow: -3px 0 0 var(--rp-accent); }
    .chip.flag[data-drop="after"] { box-shadow: 3px 0 0 var(--rp-accent); }
    .chip.flag.main > svg { fill: currentColor; }
    .flag-input {
        flex: 0 1 150px; min-width: 110px; height: 24px; margin: 0; padding: 0 8px; box-sizing: border-box;
        border: 1px dashed var(--rp-border); border-radius: 7px; background: transparent; color: var(--rp-text);
        font: 500 12px/1 var(--rp-font); outline: none;
    }
    .flag-input::placeholder { color: var(--rp-muted); }
    .flag-input:hover { border-color: var(--rp-accent-line); }
    .flag-input:focus { border-style: solid; border-color: var(--rp-accent); background: var(--rp-inset); }
    .flag-input.bad { border-style: solid; border-color: var(--rp-danger); }
    .hint { color: var(--rp-muted); font-size: 12px; margin: 2px 0; }

    .copy-id {
        appearance: none; display: inline-flex; align-items: center; gap: 6px; margin: 0 -4px 0 0; padding: 3px 4px;
        border: 0; border-radius: 6px; background: transparent; color: var(--rp-text);
        font: 600 12.5px/1 ui-monospace, 'Cascadia Mono', Consolas, monospace; cursor: pointer;
    }
    .copy-id svg { color: var(--rp-muted); }
    .copy-id:hover { background: var(--rp-surface-2); }
    .copy-id.done svg { color: var(--rp-accent); }

    /* Cached data shown with its age: dotted underline, hover says how old. */
    .value.stale { text-decoration: underline dotted color-mix(in srgb, var(--rp-muted) 70%, transparent); text-underline-offset: 3px; cursor: help; }
    .old-mark { display: inline-flex; vertical-align: -1px; color: var(--rp-muted); }
    .fresh { margin: 6px 0 0; color: var(--rp-muted); font-size: 11.5px; line-height: 1.4; }
    .fresh.old { color: color-mix(in srgb, var(--rp-alert) 80%, var(--rp-muted)); }
    .fresh .link { appearance: none; margin: 0; padding: 0; border: 0; background: none; color: var(--rp-accent); font: inherit; font-weight: 600; cursor: pointer; }
    .fresh .link:hover { text-decoration: underline; }
    .icon-btn[aria-busy="true"] { cursor: progress; color: var(--rp-accent); }

    .status { margin: 8px 14px 0; padding: 8px 10px; border-radius: 8px; font-size: 12px; line-height: 1.4; }
    .status.error { color: var(--rp-danger); background: var(--rp-danger-soft); }
    .status.info { color: var(--rp-muted); background: var(--rp-surface-2); }

    .skeleton { position: relative; overflow: hidden; background: var(--rp-surface-2); border-radius: 6px; }
    .skeleton::after {
        content: ''; position: absolute; inset: 0;
        background: linear-gradient(90deg, transparent, color-mix(in srgb, var(--rp-text) 7%, transparent), transparent);
        animation: shimmer 1.1s infinite;
    }
    @keyframes shimmer { from { transform: translateX(-100%); } to { transform: translateX(100%); } }
    .sk-line { display: inline-block; height: 12px; width: 90px; vertical-align: middle; }
    .spin { animation: spin .8s linear infinite; }
    @keyframes spin { to { transform: rotate(360deg); } }

    .actions { flex: none; padding: 12px 10px; border-top: 1px solid var(--rp-border); }
    .action-row { display: grid; position: relative; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
    .action-row::after { content: ''; position: absolute; left: 50%; top: 2px; bottom: 4px; border-left: 1px solid var(--rp-border); pointer-events: none; }
    .group-title { margin: 0 0 8px; font-size: 12px; font-weight: 600; line-height: 16px; text-align: center; }
    .controls { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px; }
    .action {
        appearance: none; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px;
        min-width: 0; height: 50px; padding: 6px 4px; margin: 0; border: 1px solid transparent; border-radius: 7px;
        background: transparent; color: var(--rp-muted); font: 500 12px/14px var(--rp-font); cursor: pointer;
    }
    .action span { color: var(--rp-text); white-space: nowrap; }
    .action:hover { border-color: var(--rp-border); background: var(--rp-surface-2); }
    .action[aria-pressed="true"], .action.ok { border-color: var(--rp-accent-line); color: var(--rp-accent); background: var(--rp-accent-soft); }
    .action[aria-pressed="true"] span, .action.ok span { color: inherit; }
    .action.danger:hover { color: var(--rp-danger); border-color: color-mix(in srgb, var(--rp-danger) 40%, transparent); background: var(--rp-danger-soft); }
    .action[aria-busy="true"] { cursor: progress; }
    .action:disabled { cursor: default; opacity: .7; }

    @media (prefers-reduced-motion: reduce) {
        .card { transition: none; }
        .skeleton::after, .spin { animation: none; }
    }
    `;
})();
