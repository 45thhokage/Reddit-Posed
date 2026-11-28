// Draws the account card as a PNG with Canvas 2D (no DOM screenshotting, so
// nothing from the page can leak in and cross-origin images can't taint it:
// the avatar is fetched by the service worker and handed back as a data URL).
(() => {
    'use strict';
    const RP = globalThis.RP;

    const PALETTES = {
        dark: { bg: '#1c1f22', inset: '#16181b', chip: '#25292d', border: '#353b40', text: '#ecf0f1', muted: '#a5afb6', accent: '#91d2c2', alert: '#e7b36a', danger: '#f38585', 'danger-light': '#f6b2b2', premium: '#f0b35b', admin: '#ff6a3d' },
        light: { bg: '#ffffff', inset: '#f7f8f8', chip: '#f0f2f2', border: '#d6dcdc', text: '#20272a', muted: '#59656b', accent: '#236c5c', alert: '#895314', danger: '#ad3535', 'danger-light': '#c25b5b', premium: '#9a6512', admin: '#c2410c' }
    };
    const FONT = "'Segoe UI', system-ui, -apple-system, sans-serif";
    const W = 440;
    const PAD = 24;
    const SCALE = 2;

    function loadImage(src) {
        return new Promise((resolve) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = () => resolve(null);
            img.src = src;
        });
    }

    async function avatarImage(url) {
        if (!url) return null;
        const res = await RP.sendMessage({ type: 'rp:image', url });
        return res?.ok ? loadImage(res.dataUrl) : null;
    }

    function ellipsize(ctx, text, max) {
        if (ctx.measureText(text).width <= max) return text;
        let lo = 0;
        let hi = text.length;
        while (lo < hi) {
            const mid = (lo + hi + 1) >> 1;
            if (ctx.measureText(text.slice(0, mid) + '…').width <= max) lo = mid;
            else hi = mid - 1;
        }
        return text.slice(0, lo) + '…';
    }

    function wrap(ctx, raw, max, maxLines) {
        // Normalize first so the "was anything cut off?" check below compares like with like.
        const text = raw.replace(/\s+/g, ' ').trim();
        const words = text.split(' ');
        const lines = [];
        let line = '';
        for (const word of words) {
            const next = line ? `${line} ${word}` : word;
            if (ctx.measureText(next).width <= max || !line) {
                line = next;
            } else {
                lines.push(line);
                line = word;
                if (lines.length === maxLines) break;
            }
        }
        if (lines.length < maxLines && line) lines.push(line);
        if (lines.length === maxLines && lines.join(' ').length < text.length) {
            lines[maxLines - 1] = ellipsize(ctx, lines[maxLines - 1] + '…', max);
        }
        return lines.map((l) => ellipsize(ctx, l, max));
    }

    /**
     * Runs the layout. With draw=false it only measures and returns the height,
     * so the canvas can be sized before the real pass.
     */
    function layout(ctx, s, imgs, c, draw) {
        const font = (w, px) => `${w} ${px}px ${FONT}`;
        const text = (str, x, y, { f, color, align = 'left' }) => {
            ctx.font = f;
            if (!draw) return;
            ctx.fillStyle = color;
            ctx.textAlign = align;
            ctx.fillText(str, x, y);
        };
        const rect = (x, y, w, h, r, fill, stroke) => {
            if (!draw) return;
            ctx.beginPath();
            ctx.roundRect(x, y, w, h, r);
            if (fill) {
                ctx.fillStyle = fill;
                ctx.fill();
            }
            if (stroke) {
                ctx.strokeStyle = stroke;
                ctx.lineWidth = 1;
                ctx.stroke();
            }
        };
        const line = (x1, y1, x2, y2) => {
            if (!draw) return;
            ctx.strokeStyle = c.border;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
            ctx.stroke();
        };

        const a = s.about;
        const inner = W - PAD * 2;
        if (draw) rect(0.5, 0.5, W - 1, ctx.canvas.height / SCALE - 1, 16, c.bg, c.border);

        // Hero: the profile banner, or the per-user gradient the card uses.
        const HERO = 104;
        if (draw) {
            ctx.save();
            ctx.beginPath();
            ctx.roundRect(1, 1, W - 2, HERO, [15, 15, 0, 0]);
            ctx.clip();
            if (a.status !== 'ok') ctx.filter = 'grayscale(85%)';
            const h = RP.tagHue(a.name);
            const light = c.bg === PALETTES.light.bg;
            if (imgs.banner) {
                const k = Math.max(W / imgs.banner.width, HERO / imgs.banner.height);
                const dw = imgs.banner.width * k;
                const dh = imgs.banner.height * k;
                ctx.drawImage(imgs.banner, (W - dw) / 2, (HERO - dh) / 2, dw, dh);
            } else {
                ctx.fillStyle = light ? `hsl(${h + 20}, 45%, 90%)` : `hsl(${h + 20}, 30%, 18%)`;
                ctx.fillRect(0, 0, W, HERO);
                const blob = (x, y, r, color) => {
                    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
                    g.addColorStop(0, color);
                    g.addColorStop(1, 'rgba(0,0,0,0)');
                    ctx.fillStyle = g;
                    ctx.fillRect(0, 0, W, HERO);
                };
                blob(0, 0, W * 0.75, light ? `hsla(${h}, 70%, 78%, 1)` : `hsla(${h}, 55%, 42%, .9)`);
                blob(W, HERO, W * 0.8, light ? `hsla(${h + 50}, 65%, 82%, 1)` : `hsla(${h + 50}, 50%, 30%, .9)`);
            }
            ctx.filter = 'none';
            const fade = ctx.createLinearGradient(0, HERO - 46, 0, HERO);
            fade.addColorStop(0, 'rgba(0,0,0,0)');
            fade.addColorStop(1, c.bg);
            ctx.fillStyle = fade;
            ctx.fillRect(0, HERO - 46, W, 46);
            ctx.restore();
        }

        // Avatar overlapping the hero, name beside it below the hero line.
        const AV = 72;
        let y = HERO - 40;
        if (draw) {
            ctx.save();
            ctx.beginPath();
            ctx.roundRect(PAD - 4, y - 4, AV + 8, AV + 8, 20);
            ctx.fillStyle = c.bg;
            ctx.fill();
            ctx.beginPath();
            ctx.roundRect(PAD, y, AV, AV, 16);
            ctx.clip();
            ctx.fillStyle = c.chip;
            ctx.fillRect(PAD, y, AV, AV);
            if (imgs.avatar) ctx.drawImage(imgs.avatar, PAD, y, AV, AV);
            else {
                ctx.fillStyle = c.muted;
                ctx.font = font(700, 28);
                ctx.textAlign = 'center';
                ctx.fillText((a.name || '?')[0].toUpperCase(), PAD + AV / 2, y + AV / 2 + 10);
            }
            ctx.restore();
        }
        const tx = PAD + AV + 16;
        const tw = W - PAD - tx;
        const title = a.title && a.title.toLowerCase() !== a.name.toLowerCase() ? a.title : a.name;
        ctx.font = font(700, 21);
        text(ellipsize(ctx, title, tw), tx, HERO + 18, { f: font(700, 21), color: c.text });
        ctx.font = font(400, 14);
        text(ellipsize(ctx, `u/${a.name}`, tw), tx, HERO + 38, { f: font(400, 14), color: c.muted });
        y += AV + 12;

        // Signals as pills across the full width; a long one ends in "…"
        // (the same overflow the card had with "Mod of r/SomeLongName").
        const tags = RP.card.tagsFor(s).filter((t) => t.label !== 'Blocked');
        if (tags.length) {
            let tagX = PAD;
            ctx.font = font(600, 11.5);
            for (const t of tags) {
                const room = W - PAD - tagX;
                if (room < 40) break;
                const label = ellipsize(ctx, t.label, Math.min(room, 220) - 18);
                const w = ctx.measureText(label).width + 18;
                const color = c[t.tone] || c.muted;
                rect(tagX, y, w, 21, 10.5, null, color);
                text(label, tagX + w / 2, y + 15, { f: font(600, 11.5), color, align: 'center' });
                tagX += w + 6;
            }
            y += 33;
        }

        // Bio
        if (a.bio) {
            ctx.font = font(400, 13);
            const lines = wrap(ctx, a.bio, inner, 3);
            for (const l of lines) {
                y += 18;
                text(l, PAD, y, { f: font(400, 13), color: c.muted });
            }
            y += 12;
        }

        // Stats
        const stats = [
            ['Karma', a.karma],
            ['Post karma', a.postKarma],
            ['Comment karma', a.commentKarma],
            ['Followers', a.followers]
        ];
        const SH = 62;
        rect(PAD, y, inner, SH, 12, c.inset, c.border);
        const cw = inner / 4;
        stats.forEach(([label, v], i) => {
            const cx = PAD + cw * i + cw / 2;
            if (i) line(PAD + cw * i, y + 10, PAD + cw * i, y + SH - 10);
            ctx.font = font(700, 17);
            text(ellipsize(ctx, RP.fmtNum(v), cw - 8), cx, y + 29, { f: font(700, 17), color: c.text, align: 'center' });
            ctx.font = font(400, 11.5);
            text(ellipsize(ctx, label, cw - 6), cx, y + 47, { f: font(400, 11.5), color: c.muted, align: 'center' });
        });
        y += SH + 8;

        // Timeline: sign-up to today, a dot per recent post or comment, the
        // longest silence hatched (same rules as the card).
        if (a.created && Date.now() / 1000 - a.created > 86400) {
            const start = a.created;
            const span = Date.now() / 1000 - start;
            const tx0 = PAD + 10;
            const tw0 = inner - 20;
            const px = (t) => tx0 + Math.min(1, Math.max(0, (t - start) / span)) * tw0;
            const act0 = s.activity?.status === 'ok' ? s.activity : null;
            let gap = RP.signals(a, s.activity).revived;
            if (!gap && act0?.gap?.days >= 90) gap = act0.gap;
            text('Timeline', PAD, y + 13, { f: font(600, 13), color: c.text });
            y += 22;
            rect(PAD, y, inner, 24, 7, c.inset, c.border);
            if (draw) {
                ctx.fillStyle = c.border;
                ctx.fillRect(tx0, y + 11, tw0, 2);
                if (gap) {
                    const g0 = px(gap.end - gap.days * 86400);
                    const g1 = px(gap.end);
                    ctx.save();
                    ctx.beginPath();
                    ctx.roundRect(g0, y + 4, Math.max(3, g1 - g0), 16, 4);
                    ctx.clip();
                    ctx.strokeStyle = c.alert;
                    ctx.globalAlpha = 0.5;
                    for (let x = g0 - 20; x < g1 + 20; x += 6) {
                        ctx.beginPath();
                        ctx.moveTo(x, y + 20);
                        ctx.lineTo(x + 16, y + 4);
                        ctx.stroke();
                    }
                    ctx.restore();
                }
                ctx.fillStyle = c.accent;
                ctx.globalAlpha = 0.8;
                for (const t of act0?.times || []) {
                    ctx.beginPath();
                    ctx.arc(px(t), y + 12, 3, 0, Math.PI * 2);
                    ctx.fill();
                }
                ctx.globalAlpha = 1;
                ctx.fillStyle = c.text;
                ctx.fillRect(px(start) - 1, y + 3, 2, 18);
            }
            y += 24;
            const y0 = new Date(start * 1000).getFullYear();
            text(String(y0), PAD + 10, y + 15, { f: font(400, 11), color: c.muted });
            if (gap) text(`Silent ${RP.spanText(gap.days)}`, W / 2, y + 15, { f: font(600, 11), color: c.alert, align: 'center' });
            text('Today', W - PAD - 10, y + 15, { f: font(400, 11), color: c.muted, align: 'right' });
            y += 24;
        }

        // Detail rows
        // Same order as the card: activity, then age, then the details.
        const rows = [];
        const act = s.activity;
        if (act?.status === 'ok') {
            if (act.top[0]) rows.push(['Most active in', act.top[0].name]);
            if (RP.store.settings.showLastActive) rows.push(['Last active', RP.relTime(act.newest)]);
        }
        if (a.status === 'suspended') rows.push(['Status', 'Suspended by Reddit']);
        rows.push(['Account age', RP.ageLong(a.created)]);
        rows.push(['Created', a.created ? `${RP.fmtDate(a.created)} · ${RP.ageShort(a.created)}` : '—']);
        if (act?.status === 'ok') rows.push(['Recent activity', `${RP.plural(act.posts, 'post')} · ${RP.plural(act.comments, 'comment')}`]);
        if (a.mod && s.mods?.status === 'ok' && s.mods.list.length) {
            const list = [...s.mods.list].sort((x, y) => (y.sub === s.sub) - (x.sub === s.sub));
            const more = list.length - 1;
            rows.push(['Moderates', `${list[0].name}${more ? ` + ${more} more` : ''}`]);
        }
        if (a.id) rows.push(['User ID', a.id]);
        for (let i = 0; i < rows.length; i++) {
            const [label, value] = rows[i];
            if (i) line(PAD, y, W - PAD, y);
            y += 32;
            ctx.font = font(400, 13);
            const lw = ctx.measureText(label).width;
            text(label, PAD, y - 11, { f: font(400, 13), color: c.muted });
            ctx.font = font(600, 13.5);
            text(ellipsize(ctx, value, inner - lw - 16), W - PAD, y - 11, { f: font(600, 13.5), color: c.text, align: 'right' });
        }

        // Top communities
        if (act?.status === 'ok' && act.top.length > 1) {
            y += 10;
            text('Top communities', PAD, y + 12, { f: font(600, 13), color: c.text });
            y += 22;
            let cx = PAD;
            ctx.font = font(500, 12);
            for (const t of act.top) {
                const label = `${t.name}  ${t.count}`;
                const w = Math.min(ctx.measureText(label).width + 18, inner);
                if (cx + w > W - PAD) {
                    cx = PAD;
                    y += 30;
                }
                rect(cx, y, w, 24, 7, c.chip, c.border);
                ctx.font = font(500, 12);
                text(ellipsize(ctx, label, w - 16), cx + 9, y + 16, { f: font(500, 12), color: c.text });
                cx += w + 6;
            }
            y += 24;
        }

        // Footer
        y += 20;
        line(PAD, y, W - PAD, y);
        y += 22;
        text(`Reddit-Posed · ${RP.fmtDate(Date.now() / 1000)}`, PAD, y, { f: font(400, 11.5), color: c.muted });
        text(`reddit.com/u/${a.name}`, W - PAD, y, { f: font(400, 11.5), color: c.muted, align: 'right' });
        if (draw) {
            // The hero painted over the top of the frame: trace it again.
            ctx.beginPath();
            ctx.roundRect(0.5, 0.5, W - 1, ctx.canvas.height / SCALE - 1, 16);
            ctx.strokeStyle = c.border;
            ctx.lineWidth = 1;
            ctx.stroke();
        }
        return y + PAD - 4;
    }

    /** @returns {Promise<Blob>} PNG of the card for the given card state. */
    RP.renderCardPng = async function (state) {
        // The accent you picked (Settings → Display) colours the image too.
        const base = PALETTES[state.theme] || PALETTES.dark;
        const A = globalThis.RP_DEFAULTS.ACCENTS[RP.store.settings.accent] || globalThis.RP_DEFAULTS.ACCENTS.teal;
        const c = { ...base, accent: base === PALETTES.light ? A.light : A.dark };
        const [avatar, banner] = await Promise.all([avatarImage(state.about.icon), avatarImage(state.about.status === 'ok' ? state.about.banner : null)]);
        const imgs = { avatar, banner };
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        canvas.width = W * SCALE;
        canvas.height = 2000;
        ctx.scale(SCALE, SCALE);
        const height = layout(ctx, state, imgs, c, false);
        canvas.height = Math.ceil(height * SCALE);
        ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
        ctx.textBaseline = 'alphabetic';
        layout(ctx, state, imgs, c, true);
        return new Promise((resolve, reject) =>
            canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not render image'))), 'image/png')
        );
    };
})();
