// The filter dock: a small pill in the bottom-left corner of Reddit, shown
// when you have filters. It says what's hidden on this page and, opened,
// switches profile, flips Hide/Highlight, shows everything hidden here or
// pauses filters in this tab. Off with Settings → Display → "Filter dock".
(() => {
    'use strict';
    const RP = globalThis.RP;
    const { esc, icon } = RP;

    let host = null;
    let root = null;
    let open = false;
    let timer = 0;

    function ensure() {
        if (host?.isConnected) return;
        host = document.createElement('div');
        host.id = 'reddit-posed-dock';
        root = host.attachShadow({ mode: 'open' });
        root.innerHTML = `<style>${RP.DOCK_CSS}</style><div class="dock"><div class="panel" role="dialog" aria-label="Reddit-Posed filters" hidden></div><button type="button" class="pill" aria-expanded="false"></button></div>`;
        root.addEventListener('click', onClick);
        root.addEventListener('change', onChange);
        // Keep Reddit's shortcuts and click handlers out.
        for (const type of ['click', 'mousedown', 'pointerdown', 'keydown', 'keyup', 'keypress']) {
            root.addEventListener(type, (e) => {
                if (type === 'keydown' && e.key === 'Escape' && open) {
                    setOpen(false);
                    root.querySelector('.pill').focus();
                }
                e.stopPropagation();
            });
        }
        document.documentElement.appendChild(host);
    }

    const wanted = () => RP.store.on && RP.store.settings.dock !== false && (RP.filters.hasRules() || RP.filters.tab.paused);

    function setOpen(v) {
        open = v;
        render();
        if (v) root.querySelector('.panel select, .panel button')?.focus({ preventScroll: true });
    }

    async function patchBlocking(fn) {
        const { rpBlocking } = await chrome.storage.local.get('rpBlocking');
        const b = globalThis.RP_DEFAULTS.normalizeBlocking(rpBlocking);
        fn(b);
        await chrome.storage.local.set({ rpBlocking: b });
    }

    async function onClick(e) {
        const btn = e.target.closest('button');
        if (!btn) return;
        e.preventDefault();
        const act = btn.dataset.act;
        if (btn.classList.contains('pill')) return setOpen(!open);
        if (act === 'close') return setOpen(false);
        if (act === 'mode') {
            const id = RP.filters.profileHere()?.id;
            await patchBlocking((b) => b.profiles[id] && (b.profiles[id].mode = btn.dataset.mode));
            return;
        }
        if (act === 'reveal') return RP.filters.tab.set({ revealAll: !RP.filters.tab.revealAll });
        if (act === 'pause') return RP.filters.tab.set({ paused: !RP.filters.tab.paused });
        if (act === 'settings') return RP.sendMessage({ type: 'rp:openOptions', hash: '#blocking' });
        if (act === 'hide-dock') {
            const { rpSettings } = await chrome.storage.local.get('rpSettings');
            await chrome.storage.local.set({ rpSettings: { ...(rpSettings || {}), dock: false } });
        }
    }

    async function onChange(e) {
        if (e.target.dataset.act !== 'profile') return;
        const id = e.target.value;
        await patchBlocking((b) => b.profiles[id] && (b.active = id));
    }

    function render() {
        if (!wanted()) {
            host?.remove();
            host = null;
            open = false;
            return;
        }
        ensure();
        host.setAttribute('data-theme', RP.theme());
        const c = RP.filters.counts();
        const tab = RP.filters.tab;
        const prof = RP.filters.profileHere();
        const b = RP.store.blocking;
        const auto = prof && prof.id !== b.active;

        const pill = root.querySelector('.pill');
        const hiddenTotal = c.hidden + c.shown;
        let text;
        if (tab.paused) text = 'Filters paused';
        else if (hiddenTotal) text = tab.revealAll ? `${hiddenTotal} shown` : `${hiddenTotal} hidden`;
        else if (c.highlighted) text = `${c.highlighted} highlighted`;
        else text = 'Nothing filtered';
        pill.dataset.state = tab.paused ? 'paused' : hiddenTotal || c.highlighted ? 'active' : 'idle';
        pill.innerHTML = `${icon('shield', 14)}<span>${esc(text)}</span>${hiddenTotal && c.highlighted && !tab.paused ? `<em>+${c.highlighted}</em>` : ''}`;
        pill.title = `Reddit-Posed filters: ${prof ? `“${prof.name}”` : ''}. Click for controls.`;
        pill.setAttribute('aria-expanded', String(open));
        pill.setAttribute('aria-label', `${text}. Reddit-Posed filter controls`);

        const panel = root.querySelector('.panel');
        panel.hidden = !open;
        if (!open) return;
        const parts = [];
        if (c.posts) parts.push(RP.plural(c.posts, 'post'));
        if (c.comments) parts.push(RP.plural(c.comments, 'comment'));
        const summary = tab.paused
            ? 'Filters are paused in this tab. Nothing is hidden or highlighted until you resume or reload.'
            : parts.length || c.highlighted
              ? `${parts.length ? `${parts.join(' and ')} ${tab.revealAll ? 'shown (normally hidden)' : 'hidden'}` : ''}${parts.length && c.highlighted ? ', ' : ''}${
                    c.highlighted ? `${c.highlighted} highlighted` : ''
                } on this page.`
              : 'Nothing on this page matches your filters yet.';
        const profiles = Object.entries(b.profiles)
            .map(([id, p]) => `<option value="${esc(id)}"${id === b.active ? ' selected' : ''}>${esc(p.name)}</option>`)
            .join('');
        const html = `
            <div class="p-head"><b>Filters</b><button type="button" class="x" data-act="close" aria-label="Close">${icon('x', 14)}</button></div>
            <p class="sum"></p>
            <label class="field"><span>Profile</span><select data-act="profile" aria-label="Active filter profile">${profiles}</select></label>
            ${auto ? `<p class="auto">${icon('hash', 12)}<span>“${esc(prof.name)}” applies here automatically, in r/${esc(location.pathname.split('/')[2] || '')}.</span></p>` : ''}
            <div class="seg" role="group" aria-label="Matching posts">
                <button type="button" data-act="mode" data-mode="hide" aria-pressed="${prof?.mode === 'hide'}">Hide</button>
                <button type="button" data-act="mode" data-mode="highlight" aria-pressed="${prof?.mode === 'highlight'}">Highlight</button>
            </div>
            <div class="btns">
                <button type="button" class="b" data-act="reveal" ${!hiddenTotal || tab.paused ? 'disabled' : ''}>${icon(tab.revealAll ? 'eyeOff' : 'eye', 14)}${tab.revealAll ? 'Hide again' : 'Show all here'}</button>
                <button type="button" class="b" data-act="pause">${icon(tab.paused ? 'check' : 'ban', 14)}${tab.paused ? 'Resume' : 'Pause in this tab'}</button>
            </div>
            <div class="foot"><button type="button" class="link" data-act="settings">Edit filters</button><button type="button" class="link dim" data-act="hide-dock">Hide this dock</button></div>`;
        // The counts change as the page scrolls: only the summary line follows
        // them. Rebuilding the controls each time would drop keyboard focus
        // (and close an open profile menu).
        if (panel.__html !== html) {
            const f = root.activeElement;
            const was = f && panel.contains(f) ? { act: f.dataset.act, mode: f.dataset.mode } : null;
            panel.__html = html;
            panel.innerHTML = html;
            if (was) {
                const sel = `[data-act="${CSS.escape(was.act || '')}"]${was.mode ? `[data-mode="${CSS.escape(was.mode)}"]` : ''}`;
                (panel.querySelector(sel) || panel.querySelector('select, button'))?.focus({ preventScroll: true });
            }
        }
        panel.querySelector('.sum').textContent = summary;
    }

    function schedule() {
        if (!timer) timer = setTimeout(() => ((timer = 0), render()), 150);
    }

    RP.filters.onChange(schedule);
    RP.store.onChange(schedule);
    RP.store.ready.then(schedule);
    document.addEventListener(
        'pointerdown',
        (e) => {
            if (open && host && !e.composedPath().includes(host)) setOpen(false);
        },
        true
    );
    RP.dock = { render: schedule };
})();
