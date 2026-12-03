// Messages from the popup and the right-click menu (via background.js):
//   rp:openCard  open the card for any username: at the link you right-clicked,
//                or in the top-right corner when it comes from the popup
//   rp:lookup    an account summary for the popup's lookup box (cache first)
//   rp:pageInfo  numbers for the popup's "This page" section
(() => {
    'use strict';
    const RP = globalThis.RP;

    // The link under the last right-click, to anchor a card from the context menu.
    let lastContext = null;
    document.addEventListener(
        'contextmenu',
        (e) => {
            lastContext = e.composedPath().find((n) => n instanceof Element && n.matches?.('a[href]')) || null;
        },
        true
    );

    // A 1×1 px marker in the top-right corner for cards opened from the popup.
    let corner = null;
    function cornerAnchor() {
        if (!corner?.isConnected) {
            corner = document.createElement('span');
            corner.className = 'rp-corner-anchor';
            corner.style.cssText = 'position:fixed;top:72px;right:24px;width:1px;height:1px;pointer-events:none;';
            document.documentElement.appendChild(corner);
        }
        return corner;
    }

    function openCard(name, at) {
        if (!RP.isRealUser(name) || !RP.store.on) return false;
        const link = at === 'context' && lastContext?.isConnected ? lastContext : null;
        RP.card.open(link || cornerAnchor(), RP.cleanName(name));
        return true;
    }

    async function lookup(name) {
        if (!RP.isRealUser(name)) return { ok: false, error: 'That isn’t a Reddit username.' };
        await RP.store.ready;
        try {
            // Switched off: answer from the cache only, never ask Reddit.
            const about = RP.store.on ? await RP.api.getAbout(name, { priority: true }) : RP.api.peekStale(name) || (await RP.api.cachedStale(name));
            if (!about && !RP.store.on) return { ok: false, error: 'Reddit-Posed is off, and this account isn’t in your cache.' };
            if (!about) return { ok: false, error: 'Reddit didn’t answer. Try again in a moment.' };
            const activity = RP.api.peekActivity(name) || (await RP.api.cachedActivity(name));
            const seen = await RP.seen.get(name);
            const sig = RP.signals(about, activity);
            return { ok: true, about, seen, tags: RP.store.tagsOf(name), flags: RP.store.flagsOf(name), hidden: RP.store.hidden.has(RP.key(name)), signals: { ...sig, revived: !!sig.revived } };
        } catch (err) {
            return { ok: false, error: err.message || 'Lookup failed.' };
        }
    }

    function pageInfo() {
        const keys = new Set();
        let posts = 0;
        let comments = 0;
        for (const el of document.querySelectorAll('[data-rp-kind][data-rp-user]:not(.rp-badge-host)')) {
            keys.add(el.dataset.rpUser);
            if (el.dataset.rpKind === 'post') posts++;
            else comments++;
        }
        let checked = 0;
        let fresh = 0;
        let suspended = 0;
        let gone = 0;
        for (const k of keys) {
            const a = RP.api.peekStale(k);
            if (!a) continue;
            checked++;
            if (a.created && (a.status === 'ok' || a.status === 'suspended') && RP.ageDays(a.created) < RP.store.settings.newDays) fresh++;
            if (a.status === 'suspended') suspended++;
            if (a.status === 'missing') gone++;
        }
        const prof = RP.filters.profileHere();
        return {
            ok: true,
            on: RP.store.on,
            accounts: keys.size,
            posts,
            comments,
            checked,
            newAccounts: fresh,
            suspended,
            gone,
            newDays: RP.store.settings.newDays,
            filtered: RP.filters.counts(),
            profile: prof ? { id: prof.id, name: prof.name, mode: prof.mode, auto: prof.id !== RP.store.blocking.active } : null,
            paused: RP.filters.tab.paused
        };
    }

    chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
        switch (msg?.type) {
            case 'rp:openCard':
                sendResponse({ ok: openCard(msg.name, msg.at) });
                return false;
            case 'rp:lookup':
                lookup(msg.name).then(sendResponse);
                return true;
            case 'rp:pageInfo':
                RP.store.ready.then(() => sendResponse(pageInfo()));
                return true;
            case 'rp:tabFilters':
                RP.store.ready.then(() => {
                    RP.filters.tab.set({ paused: !!msg.paused });
                    sendResponse(pageInfo());
                });
                return true;
            default:
                return false;
        }
    });
})();
