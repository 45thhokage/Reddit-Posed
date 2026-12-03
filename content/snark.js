// Works alongside the SnarkScan userscript (snarkscan.yunidev.com). When you
// switch SnarkScan on for a page, it puts "r/sub · ≥N" labels next to
// usernames. This reads those labels off the page and keeps them as flagged
// communities on the account's card (Top communities), so they stay after
// SnarkScan is switched off and even when the profile hides its activity.
// Nothing is requested from SnarkScan or Reddit here: it only reads the page.
//
// It also keeps the labels from crowding out the author line: page.css lets
// them shrink, a fade marks where they were cut, and the mouse wheel scrolls
// them sideways while hovered (the card has them all).
(() => {
    'use strict';
    const RP = globalThis.RP;

    const read = new WeakMap(); // label box -> the signature already imported
    const LABEL = /^r\/([A-Za-z0-9_]{2,21})\s*·\s*≥?\s*([\d,.\s]+)$/;

    // SnarkScan stores every pair (not just the five it shows) as JSON in
    // data-signature. The labels and the "…" tooltip are the fallback.
    function pairsOf(box) {
        try {
            const sig = JSON.parse(box.dataset.signature || '');
            if (Array.isArray(sig)) {
                const out = sig
                    .filter((p) => Array.isArray(p) && RP.cleanSub(p[0]) && Number.isSafeInteger(p[1]) && p[1] > 0)
                    .map(([sub, n]) => [RP.cleanSub(sub), n]);
                if (out.length) return out;
            }
        } catch {
            // fall through to the visible text
        }
        const lines = [...box.querySelectorAll('.rcal-label:not(.rcal-more)')].map((a) => a.textContent);
        lines.push(...(box.querySelector('.rcal-more')?.title || '').split('\n'));
        const out = [];
        for (const line of lines) {
            const m = line.trim().match(LABEL);
            const n = m && Number(m[2].replace(/\D/g, ''));
            if (m && n > 0) out.push([m[1], n]);
        }
        return out;
    }

    const LINE_BOX = '.snark-scan-badge.rcal-labels:not(.rcal-profile-labels)';

    // Mark which side still has labels out of view, so the fade only shows
    // where something is cut: "start", "end", "both", or nothing.
    function markClip(box) {
        const max = box.scrollWidth - box.clientWidth;
        const left = box.scrollLeft > 1;
        const right = max > 1 && box.scrollLeft < max - 1;
        const v = left && right ? 'both' : left ? 'start' : right ? 'end' : null;
        if (box.getAttribute('data-rp-clip') !== v) {
            if (v) box.setAttribute('data-rp-clip', v);
            else box.removeAttribute('data-rp-clip');
        }
    }

    // Hovering cut-off labels and turning the mouse wheel scrolls them sideways.
    // At either end the wheel scrolls the page as usual. Trackpads and
    // Shift+wheel already scroll sideways on their own. The listener sits on
    // each label row, not the page, so page scrolling stays on the fast path.
    function onWheel(e) {
        if (e.ctrlKey || e.shiftKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
        const box = e.currentTarget;
        const max = box.scrollWidth - box.clientWidth;
        if (max <= 1) return;
        const step = e.deltaMode === 1 ? e.deltaY * 20 : e.deltaMode === 2 ? e.deltaY * box.clientWidth : e.deltaY;
        // Already at that end (within a pixel: zoom can leave scrollLeft a fraction
        // short of the end forever): let the page scroll instead.
        if (step > 0 ? box.scrollLeft >= max - 1 : box.scrollLeft <= 1) return;
        box.scrollLeft = Math.max(0, Math.min(max, box.scrollLeft + step));
        e.preventDefault();
    }
    // Every SnarkScan label row: beside usernames, and the wider one on profile pages.
    const ANY_BOX = '.snark-scan-badge.rcal-labels';
    const wired = new WeakSet();
    function wire(box) {
        if (wired.has(box)) return;
        wired.add(box);
        box.addEventListener('wheel', onWheel, { passive: false });
        box.addEventListener('scroll', () => markClip(box), { passive: true });
    }
    // Rows are wired the moment SnarkScan adds them, and again the moment the
    // pointer enters one, so the wheel works straight away instead of after
    // the next page scan.
    new MutationObserver((records) => {
        for (const rec of records) {
            for (const node of rec.addedNodes) {
                if (node.nodeType !== 1) continue;
                if (node.matches(ANY_BOX)) wire(node);
                else if (node.firstElementChild) for (const box of node.querySelectorAll(ANY_BOX)) wire(box);
            }
        }
    }).observe(document.documentElement, { childList: true, subtree: true });
    document.addEventListener(
        'mouseover',
        (e) => {
            const box = e.target instanceof Element ? e.target.closest(ANY_BOX) : null;
            if (box && !wired.has(box)) {
                wire(box);
                markClip(box);
            }
        },
        { passive: true, capture: true }
    );

    function scan() {
        const boxes = document.querySelectorAll('.snark-scan-badge[data-snark-user]');
        if (!boxes.length) return;
        const importing = RP.store.on && RP.store.settings.snarkImport !== false;
        const found = [];
        for (const box of boxes) {
            if (box.matches(ANY_BOX)) wire(box);
            if (box.matches(LINE_BOX)) markClip(box);
            if (!importing) continue;
            const sig = box.dataset.signature || box.textContent;
            if (read.get(box) === sig) continue;
            read.set(box, sig);
            const user = box.dataset.snarkUser;
            if (!RP.isRealUser(user)) continue;
            const pairs = pairsOf(box);
            if (pairs.length) found.push([user, pairs]);
        }
        // One write for the whole page, not one per account.
        if (found.length) RP.store.importSnark(found);
    }

    RP.snark = { scan };
})();
