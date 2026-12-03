// Works alongside the SnarkScan userscript (snarkscan.yunidev.com). When you
// switch SnarkScan on for a page, it puts "r/sub · ≥N" labels next to
// usernames. This reads those labels off the page and keeps them as flagged
// communities on the account's card (Top communities), so they stay after
// SnarkScan is switched off and even when the profile hides its activity.
// Nothing is requested from SnarkScan or Reddit here: it only reads the page.
//
// It also keeps the labels from crowding out the author line: page.css lets
// them shrink, and a fade marks where they were cut (the card has them all).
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

    function scan() {
        const boxes = document.querySelectorAll('.snark-scan-badge[data-snark-user]');
        if (!boxes.length) return;
        const importing = RP.store.on && RP.store.settings.snarkImport !== false;
        for (const box of boxes) {
            // Mark labels that ran out of room, so the fade only shows when something is cut.
            const clipped = box.scrollWidth > box.clientWidth + 1;
            if (box.hasAttribute('data-rp-clip') !== clipped) box.toggleAttribute('data-rp-clip', clipped);
            if (!importing) continue;
            const sig = box.dataset.signature || box.textContent;
            if (read.get(box) === sig) continue;
            read.set(box, sig);
            const user = box.dataset.snarkUser;
            if (!RP.isRealUser(user)) continue;
            const pairs = pairsOf(box);
            if (pairs.length) RP.store.importSnark(user, pairs);
        }
    }

    RP.snark = { scan };
})();
