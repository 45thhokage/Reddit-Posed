// Defaults and filter definitions shared by the content scripts, the settings
// page and the popup. Loaded as a classic script everywhere, so it only adds
// two globals: RP_DEFAULTS and RP_FILTERS.
(() => {
    'use strict';
    const g = globalThis;

    const SETTINGS = {
        enabled: true, // master switch
        badges: true, // show the inline badge next to usernames
        badgesOnPosts: true,
        badgesOnComments: true,
        autoAge: true, // fetch account age for visible badges
        newDays: 30, // accounts younger than this are flagged
        badgeSize: 'medium', // small | medium | large
        badgeBg: true, // pill background and border
        badgeIcon: true, // cake / person icon before the age
        badgeKarma: false, // total karma after the age
        badgeTags: true, // your personal tags on badges
        badgeFlags: true, // a flag and count on badges for accounts with flagged communities
        hideEnabled: true, // apply the hidden-accounts list (Hide on the card)
        hoverOpen: false, // open the card on hover, not just on click
        quickBlock: false, // one-click Block pill next to each badge
        showLastActive: false, // "Last active" row on cards (it ages with the cache)
        snarkImport: true, // keep the SnarkScan userscript's community labels on cards (content/snark.js)
        threadCount: true, // "💬 3" on badges: comments by that account in this thread
        rememberSeen: true, // remember where you've come across each account (card: "Seen by you")
        dock: true, // the on-page filter dock (bottom-left)
        accent: 'teal', // see ACCENTS
        cacheDays: 30, // how long account details, activity and mod lists are kept and reused
        // Most the cache may use. 50 MB holds a heavy month: ~1,300 new accounts
        // a day at ~0.5 KB is ~20 MB, plus activity for the cards you open.
        storageMb: 50,
        whatsNew: true, // open the settings page's What's New after updates
        debug: false // verbose console logs
    };

    // How often data is reused. Profiles, activity and mod lists last
    // `cacheDays`; suspended and deleted accounts are re-checked sooner,
    // because suspensions end and deleted names stay deleted.
    const CACHE = {
        goneMs: 86400 * 1000, // suspended / deleted: re-check daily
        staleAfterMs: 86400 * 1000, // cards mark data older than this as "old"
        choices: [1, 7, 14, 30, 90],
        storageChoices: [25, 50, 100, 250], // MB
        // What lives where in chrome.storage.local (Settings → Data & Cache gauges).
        parts: [
            { prefix: 'c:', label: 'Account details', trim: true },
            { prefix: 'a:', label: 'Recent activity', trim: true },
            { prefix: 'm:', label: 'Mod lists', trim: true },
            { prefix: 's:', label: 'Where you’ve seen accounts', trim: true },
            { prefix: 'h:', label: 'Suspension history', trim: false }
        ]
    };

    // Accent colours for badges, cards, the dock, settings and popup. Each has
    // a shade for dark backgrounds and one for light, both checked for contrast
    // against the surfaces they sit on. `ink` is text on a filled accent button.
    const ACCENTS = {
        teal: { label: 'Teal', dark: '#91d2c2', light: '#236c5c', inkDark: '#102b25' },
        orange: { label: 'Reddit orange', dark: '#ff9a6b', light: '#c2410c', inkDark: '#3a1404' },
        violet: { label: 'Violet', dark: '#b9a4f6', light: '#6343b5', inkDark: '#1e1240' },
        blue: { label: 'Blue', dark: '#8fb8f7', light: '#2c5fb8', inkDark: '#0e2141' },
        rose: { label: 'Rose', dark: '#f4a0bd', light: '#ad3762', inkDark: '#3d0f20' },
        mono: { label: 'Graphite', dark: '#d6dbdf', light: '#363d42', inkDark: '#15181b' }
    };

    // Account signals shown on cards and used by filters.
    const SIGNALS = {
        reviveGapDays: 365, // a silence at least this long...
        reviveRecentDays: 180, // ...that ended this recently = "revived"
        hidesMinKarma: 20, // no public activity despite this much karma = "hides activity"
        oldYears: 2, // "old, low karma": at least this old...
        oldMaxKarma: 100 // ...with less karma than this
    };

    const BEHAVIOR = {
        placeholder: 'collapse', // hidden posts: 'collapse' (slim bar with Show) | 'remove'
        keepOpenedPost: true, // never hide the post whose comments you opened
        skipOnProfiles: true, // no filtering on a user's own profile page
        skipCommunityInside: true, // community filters don't apply inside that community
        markBadges: true // a small shield on badges of accounts that matched
    };

    const newId = () => Math.random().toString(36).slice(2, 10);

    function defaultBlocking() {
        return {
            v: 1,
            active: 'default',
            profiles: { default: { name: 'Default', mode: 'hide', filters: [], subs: [] } },
            alwaysShow: { users: [], subs: [] },
            behavior: { ...BEHAVIOR }
        };
    }

    // Fills in anything missing (older versions, partial imports, hand edits).
    function normalizeBlocking(raw) {
        const b = defaultBlocking();
        if (!raw || typeof raw !== 'object') return b;
        const profiles = {};
        for (const [id, p] of Object.entries(raw.profiles || {})) {
            if (!/^[\w-]{1,24}$/.test(id) || !p || typeof p !== 'object') continue;
            profiles[id] = {
                name: String(p.name || 'Profile').slice(0, 40),
                mode: p.mode === 'highlight' ? 'highlight' : 'hide',
                filters: Array.isArray(p.filters) ? p.filters.filter((f) => f && TYPES[f.type]).map(normalizeFilter) : [],
                // Communities where this profile applies on its own, whatever
                // the active profile is (lowercase, no "r/").
                subs: Array.isArray(p.subs)
                    ? [...new Set(p.subs.map((s) => String(s).trim().replace(/^\/?r\//i, '').toLowerCase()).filter((s) => /^[a-z0-9_]{2,21}$/.test(s)))]
                    : []
            };
        }
        if (!Object.keys(profiles).length) profiles.default = b.profiles.default;
        b.profiles = profiles;
        b.active = profiles[raw.active] ? raw.active : Object.keys(profiles)[0];
        const list = (v) => (Array.isArray(v) ? [...new Set(v.map((x) => String(x).trim().toLowerCase()).filter(Boolean))] : []);
        b.alwaysShow = { users: list(raw.alwaysShow?.users), subs: list(raw.alwaysShow?.subs) };
        b.behavior = { ...BEHAVIOR, ...(raw.behavior || {}) };
        return b;
    }

    function normalizeFilter(f) {
        return {
            ...f,
            id: typeof f.id === 'string' && f.id ? f.id : newId(),
            enabled: f.enabled !== false,
            scope: ['both', 'posts', 'comments'].includes(f.scope) ? f.scope : 'both'
        };
    }

    // "word", "two words", "/regex/" -> readable list for summaries.
    const listText = (items, max = 4) => {
        const shown = items.slice(0, max).join(', ');
        return items.length > max ? `${shown} +${items.length - max} more` : shown;
    };
    const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
    const ageText = (days) => {
        if (days % 365 === 0) return plural(days / 365, 'year');
        if (days % 30 === 0) return plural(days / 30, 'month');
        return plural(days, 'day');
    };

    // Flagged communities filter: the colour of the badge's flag and the
    // highlight when it matches. Mid tones that read on light and dark Reddit.
    const FLAG_COLORS = {
        amber: { label: 'Amber', hex: '#c3a06c' },
        red: { label: 'Red', hex: '#e5484d' },
        orange: { label: 'Orange', hex: '#ef7d32' },
        yellow: { label: 'Yellow', hex: '#d9b310' },
        green: { label: 'Green', hex: '#3fa55d' },
        teal: { label: 'Teal', hex: '#22a699' },
        blue: { label: 'Blue', hex: '#3d8ee0' },
        purple: { label: 'Purple', hex: '#9466e0' },
        pink: { label: 'Pink', hex: '#e0509f' }
    };
    const flagColor = (key) => (Object.hasOwn(FLAG_COLORS, key) ? FLAG_COLORS[key] : FLAG_COLORS.amber).hex;

    const POST_KINDS = {
        image: 'Images',
        gallery: 'Galleries',
        video: 'Videos',
        link: 'Links',
        text: 'Text posts',
        poll: 'Polls',
        crosspost: 'Crossposts',
        nsfw: 'NSFW',
        spoiler: 'Spoilers',
        promoted: 'Promoted (ads)'
    };

    const LABELS = {
        nsfw: 'NSFW profile',
        premium: 'Reddit Premium',
        mod: 'Moderator',
        employee: 'Reddit admin',
        unverified: 'No verified email',
        defaultAvatar: 'Default avatar',
        noFollowers: 'Not accepting followers'
    };

    const KARMA = { total: 'Total karma', post: 'Post karma', comment: 'Comment karma' };

    // Every filter type. `account` means it needs the author's profile
    // (about.json), so it applies once that has loaded.
    const TYPES = {
        communities: {
            title: 'Communities',
            blurb: 'Posts and comments in specific subreddits.',
            icon: 'hash',
            describe: (f) => `In ${listText((f.subs || []).map((s) => `r/${s}`))}`
        },
        accounts: {
            title: 'Accounts',
            blurb: 'Specific usernames. Reddit names never change.',
            icon: 'users',
            describe: (f) => `By ${listText((f.users || []).map((u) => `u/${u}`))}`
        },
        age: {
            title: 'Account age',
            blurb: 'Accounts younger than a set age.',
            icon: 'cake',
            account: true,
            describe: (f) => `Accounts younger than ${ageText(f.days || 30)}`
        },
        karma: {
            title: 'Karma',
            blurb: 'Total, post or comment karma below a number.',
            icon: 'trendingDown',
            account: true,
            describe: (f) => `${KARMA[f.metric] || KARMA.total} below ${Number(f.below ?? 0).toLocaleString()}`
        },
        status: {
            title: 'Account status',
            blurb: 'Suspended, deleted or shadowbanned authors.',
            icon: 'alert',
            account: true,
            describe: (f) => {
                const parts = [f.suspended && 'suspended', f.missing && 'deleted or shadowbanned'].filter(Boolean);
                return parts.length ? `Authors who are ${parts.join(' or ')}` : 'No status picked';
            }
        },
        labels: {
            title: 'Account labels',
            blurb: 'NSFW profile, Premium, moderator, admin, unverified email.',
            icon: 'badgeCheck',
            account: true,
            describe: (f) => {
                const on = Object.keys(LABELS).filter((k) => f.labels?.[k]);
                return on.length ? listText(on.map((k) => LABELS[k]), 3) : 'No label picked';
            }
        },
        profile: {
            title: 'Display name & bio',
            blurb: 'Words or emoji in profile names and bios.',
            icon: 'contact',
            account: true,
            describe: (f) => {
                const where = [f.inName !== false && 'name', f.inBio !== false && 'bio'].filter(Boolean).join(' or ');
                return `${listText(f.words || [])} in ${where || 'nothing'}`;
            }
        },
        username: {
            title: 'Username patterns',
            blurb: 'Reddit’s auto-generated names, trailing digits, your own patterns.',
            icon: 'atSign',
            describe: (f) => {
                const parts = [];
                if (f.generated) parts.push('auto-generated names');
                if (f.digits) parts.push(`${f.digits}+ trailing digits`);
                if (f.words?.length) parts.push(listText(f.words, 3));
                return parts.length ? `Usernames with ${parts.join(', ')}` : 'No pattern set';
            }
        },
        keywords: {
            title: 'Keywords',
            blurb: 'Words or phrases in post titles, post text and comments.',
            icon: 'text',
            describe: (f) => `Mentions ${listText(f.words || [])}`
        },
        domains: {
            title: 'Domains & URLs',
            blurb: 'Link posts to whole websites or exact URLs.',
            icon: 'link',
            describe: (f) => `Links to ${listText(f.domains || [])}`
        },
        flair: {
            title: 'Post flair',
            blurb: 'Words in the flair a post is tagged with.',
            icon: 'bookmark',
            describe: (f) => `Flair with ${listText(f.words || [])}`
        },
        tags: {
            title: 'Your tags',
            blurb: 'Accounts you tagged, like “bot” or “troll”.',
            icon: 'tag',
            describe: (f) => `Tagged ${listText(f.tags || [], 4)}`
        },
        flagged: {
            title: 'Flagged communities',
            blurb: 'Accounts flagged in communities you pick, by you or SnarkScan.',
            icon: 'flag',
            describe: (f) => (f.any ? 'Any account with a flagged community' : `Flagged in ${listText((f.subs || []).map((x) => `r/${x}`), 4)}`)
        },
        activity: {
            title: 'Activity patterns',
            blurb: 'Revived old accounts, hidden activity, old accounts with little karma.',
            icon: 'history',
            account: true,
            describe: (f) => {
                const parts = [];
                if (f.revived) parts.push('revived after a long silence');
                if (f.hides) parts.push('hides activity');
                if (f.oldLow) parts.push(`${plural(f.oldYears || SIGNALS.oldYears, 'year')}+ old with under ${Number(f.oldMaxKarma ?? SIGNALS.oldMaxKarma).toLocaleString()} karma`);
                return parts.length ? `Accounts that are ${parts.join(', or ')}` : 'No pattern picked';
            }
        },
        postTypes: {
            title: 'Post types',
            blurb: 'Images, videos, links, polls, NSFW, spoilers, ads.',
            icon: 'image',
            describe: (f) => {
                const on = Object.keys(POST_KINDS).filter((k) => f.kinds?.[k]);
                return on.length ? listText(on.map((k) => POST_KINDS[k]), 4) : 'No type picked';
            }
        }
    };

    // The profile that applies in a community: one that claims it, else the active one.
    function profileFor(blocking, sub) {
        const s = String(sub || '').toLowerCase();
        if (s) {
            for (const [id, p] of Object.entries(blocking.profiles)) if (p.subs?.includes(s)) return id;
        }
        return blocking.active;
    }

    g.RP_DEFAULTS = { SETTINGS, BEHAVIOR, CACHE, SIGNALS, ACCENTS, defaultBlocking, normalizeBlocking, profileFor, newId };
    g.RP_FILTERS = { TYPES, POST_KINDS, LABELS, KARMA, FLAG_COLORS, flagColor, ageText };
})();
