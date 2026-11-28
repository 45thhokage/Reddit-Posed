// Comments pages: how many comments each account has in the thread ("💬 3"
// beside its badges; click to jump between them). Counts what's on the page,
// no requests to Reddit.
(() => {
    'use strict';
    const RP = globalThis.RP;
    const COMMENTS = '[data-rp-kind="comment"][data-rp-user]:not(.rp-badge-host)';

    let counts = new Map(); // key -> comments by that account on this page
    let timer = 0;

    const isThread = () => /\/comments\/[a-z0-9]+/i.test(location.pathname);

    function recount() {
        const next = new Map();
        if (RP.store.on && isThread()) {
            for (const el of document.querySelectorAll(COMMENTS)) next.set(el.dataset.rpUser, (next.get(el.dataset.rpUser) || 0) + 1);
        }
        const changed = new Set();
        for (const [k, n] of next) if (counts.get(k) !== n) changed.add(k);
        for (const k of counts.keys()) if (!next.has(k)) changed.add(k);
        counts = next;
        for (const k of changed) RP.inject?.paintKey(k);
    }

    // Scrolls to a comment and tints it briefly (styles/page.css: data-rp-flash).
    function flash(el) {
        const target = el.__rpBadge?.isConnected ? el.__rpBadge : el;
        target.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
        el.setAttribute('data-rp-flash', '');
        clearTimeout(el.__rpFlashTimer);
        el.__rpFlashTimer = setTimeout(() => el.removeAttribute('data-rp-flash'), 1600);
    }

    // The first of `list` after `ref` in the page, wrapping to the top.
    function nextAfter(list, ref) {
        if (!list.length) return null;
        if (ref?.isConnected) {
            for (const el of list) {
                if (el !== ref && ref.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) return el;
            }
        }
        return list[0];
    }

    function jump(key, fromNode) {
        const list = [...document.querySelectorAll(`[data-rp-kind="comment"][data-rp-user="${CSS.escape(key)}"]:not(.rp-badge-host)`)];
        const el = nextAfter(list, fromNode);
        if (el) flash(el);
    }

    RP.thread = {
        isThread,
        countFor: (key) => counts.get(key) || 0,
        jump,
        flash,
        // Batches the many triggers (scans, new comments loading) into one pass.
        schedule(delay = 400) {
            if (timer) return;
            timer = setTimeout(() => {
                timer = 0;
                try {
                    recount();
                } catch (err) {
                    console.error('[Reddit-Posed] thread count failed', err);
                }
            }, delay);
        }
    };
})();
