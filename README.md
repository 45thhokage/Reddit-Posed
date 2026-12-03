<p align="center">
  <img src="icons/icon128.png" width="64" height="64" alt="Reddit-Posed logo">
</p>

<h1 align="center">Reddit-Posed</h1>

<p align="center">
  <strong>Context for every account on Reddit.</strong><br>
  See how old an account is right next to its username, suspended ones too.<br>
  Open a badge for the full account card, or hide whole kinds of posts from your feed.
</p>

<p align="center">
  <a href="https://github.com/45thhokage/Reddit-Posed/releases/latest"><img src="https://img.shields.io/github/v/release/45thhokage/Reddit-Posed?style=for-the-badge&label=Download&color=ff4500" alt="Download the latest release"></a>
  <img src="https://img.shields.io/badge/Chromium-111%2B-1a73e8?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Works in Chromium 111 or newer">
  <img src="https://img.shields.io/badge/Manifest-V3-555?style=for-the-badge" alt="Manifest V3">
</p>

<p align="center">
  <a href="#install">Install</a> ·
  <a href="#what-the-badge-shows">Badges</a> ·
  <a href="#account-cards">Account cards</a> ·
  <a href="#filters">Filters</a> ·
  <a href="#statistics">Statistics</a> ·
  <a href="#your-data">Your data</a> ·
  <a href="#shared-cache">Shared cache</a> ·
  <a href="#privacy">Privacy</a>
</p>

<p align="center">
  <img src="screenshots/account-card.png" width="400" alt="The Reddit-Posed account card open beside a post: account age, karma, timeline, top communities and Hide, Block, Copy and Save buttons">
</p>

<p align="center"><em>An account card, opened from the badge beside a post author.</em></p>

Reddit-Posed is a free browser extension. It puts an account's age beside every username on Reddit, opens a card with karma, communities, moderator status and recent activity, and lets you hide, highlight, block and tag accounts. No account to create, no ads, no tracking.

**It only shows what Reddit shares.** Missing data stays unknown, and nothing is guessed.

## Install

1. Download `Reddit-Posed.zip` from the [latest release](https://github.com/45thhokage/Reddit-Posed/releases/latest) and unzip it somewhere permanent.
2. Open `chrome://extensions` (or `vivaldi://extensions`, `edge://extensions`) and turn on **Developer mode**.
3. Choose **Load unpacked** and select the unzipped folder.
4. Reload Reddit and **stay signed in**. Reddit refuses these lookups when you're signed out.

Works on Chrome, Edge, Brave, Vivaldi and other Chromium browsers, version 111 or newer, on `www`, `old`, `new` and `sh.reddit.com`.

> [!TIP]
> To update, copy the new files over the same folder and press **Reload** on the extensions page. Loading from a different folder starts with no tags, so keep the folder where it is.

## What the badge shows

<p align="center">
  <img src="screenshots/badge.png" width="200" alt="A Reddit-Posed badge, enlarged: a cake icon and an account age of 2 months">
</p>

A small pill after each username. Click it for the account card.

| Part | What it means |
| --- | --- |
| Age | How long the account has existed, including suspended accounts |
| Karma | Total karma, if you turn it on |
| Amber | A new account, younger than the age you pick (7 days to 1 year) |
| Warning icon | The account is suspended or deleted |
| Your tags | Your own labels, first three then `+n` |
| Flag | How many communities the account is flagged in. Hover to see which |
| Speech bubble | How many comments that account has in the thread. Click to jump to the next one |

Badges appear on posts and comments. You can turn either off, change the size, drop the background, or recolor them with an accent. Right-click any username for **Open Reddit-Posed card**, even where there's no badge.

## Account cards

Click a badge, or rest the pointer on it, to open the card. On a profile page, the badge sits beside the name in the header.

- Karma, followers, bio and profile labels such as Premium or NSFW
- Communities they moderate
- Recent activity, and how many threads you've seen them in
- **Hide**, **Block**, **Copy** and **Save** (as an image)
- Your own tags, which you type in under the name
- **Top communities**, with communities you flag yourself. Flags stay even when the profile hides its activity, and the × removes one

Cards show how old their data is and have an **Update** button for a fresh look.

## Filters

Hide or highlight posts and comments by what they are, not just who wrote them. Use the filter dock in the bottom-left corner to switch profile, flip between Hide and Highlight, or pause filters in a tab.

![The Blocking settings page adding an account labels filter, with a profile picker, Hide and Highlight switch, and options such as Moderator, No verified email and Default avatar](screenshots/filters.png)

*Building a filter on the Blocking page. Filters live in profiles, so you can keep a strict set and a relaxed one.*

| Filter | Matches |
| --- | --- |
| Communities | Specific subreddits |
| Accounts | Specific usernames |
| Account age | Accounts younger than a set age |
| Karma | Total, post or comment karma below a number |
| Account status | Suspended, deleted or shadowbanned authors |
| Account labels | NSFW profile, Premium, moderator, admin, unverified email |
| Display name and bio | Words or emoji in profile names and bios |
| Username patterns | Auto-generated names, trailing digits, your own patterns |
| Keywords | Words in titles, post text and comments |
| Domains and URLs | Link posts to a site or an exact URL |
| Post flair | Words in a post's flair |
| Your tags | Accounts you tagged, like "bot" or "troll" |
| Flagged communities | Accounts flagged in communities you pick, or in any community. Pick a colour and matching accounts get a solid flag in that colour instead of the filter shield. In highlight mode that is all it does: the post or comment itself is not highlighted |
| Activity patterns | Revived old accounts, hidden activity, old accounts with little karma |
| Post types | Images, videos, links, polls, NSFW, spoilers, ads |

Keep several profiles, and have a profile apply automatically in chosen communities.

## Statistics

See what Reddit-Posed has done for you and who you've come across. The page has an overview, your filters, and the accounts you've seen: how old they are, and how many are suspended, moderators or on Premium. It comes from your local cache, so it covers what you scrolled past.

![The Statistics page on Accounts seen: 313 accounts in the last 30 days, grouped by account age, with counts of suspended accounts, moderators and Reddit Premium](screenshots/statistics.png)

## Your tags

Add personal labels to any account from its card. They never expire and stay until you remove them. They live only in your browser profile, so **export a backup** from the Your Tags page now and then. Importing adds tags and never removes any.

The Your Tags page lists each account's tags and **flagged communities** together, and lets you manage them all in one place:

- **Show** All, only Tags, only Communities, or accounts with Both. Narrow communities to the ones SnarkScan found or the ones you flagged, and sort by newest, oldest, name or most labels.
- Click a tag or a community above the list to show only those accounts. From there, turn it into a filter, rename a tag on every account, or remove it from everyone.
- Add tags or communities to anyone, from the **Add** row at the top or the **+** at the end of a row. Type `r/name` for a community; anything else is a tag.
- Search names, tags and communities. Long lists load 100 accounts at a time.
- Drag an account's communities into order, here or on its card (or press Alt+Left/Right on one). The first is its main community, shown with a solid flag: it is listed first everywhere, and when several Flagged communities filters match, its filter picks the colour of the badge's flag.
- Removing everything for an account, or a tag or community from everyone, takes two clicks, so nothing goes by accident.

Flagged communities never expire either, and the tags export carries them.

## Works with SnarkScan

If you also use the SnarkScan userscript, the communities it labels next to a username are kept on that account's card under Top communities, with SnarkScan's counts, and listed on the Your Tags page. They stay after you turn SnarkScan off and never expire. Remove one with its × and later scans won't add it back. Reddit-Posed only reads the labels already on the page and never contacts SnarkScan. Long label rows give way to the name, the badge and the time instead of pushing them out. Hover the labels and turn the mouse wheel to scroll through the ones that are cut off. Turn this off under Settings → Display → Keep SnarkScan Communities.

## Your data

Everything is stored in your browser. The **Data & Cache** page shows how much space it uses and lets you choose how long account details are kept and how large the cache can grow. Your settings, filters and tags are never removed and never count against the limit. You can clear the cache, or export and import a backup.

## Shared cache

Lookups are paced to stay under Reddit's rate limit, and results are reused for 30 days by default, so an account is looked up once rather than every time you see it.

![The cache page showing 317 accounts cached for 30 days, using 246 KB of a 50 MB limit, split into account details, recent activity, mod lists and where you've seen accounts](screenshots/shared-cache.png)

*The local cache: 317 accounts kept for 30 days in under 1% of the limit.*

An optional **invite-only** shared cache lets a small group share those results. It needs an invite code from whoever runs it. Without one, everything else works the same, just with direct lookups.

## Privacy

Reddit-Posed reads Reddit with your own signed-in session: public profile data, recent activity and moderator lists. Settings, tags and the cache stay in your browser. Turning on the shared cache shares public profile facts, keyed by username, plus your invite code. It never sends your browsing history, what you looked at, or whom you blocked. Full details are on the extension's Shared Cloud Cache page.

## Contribute

[Report a bug or suggest a feature](https://github.com/45thhokage/Reddit-Posed/issues). Include your browser and extension version and the steps to reproduce.

There's no build step. Clone the repo, load the folder as an unpacked extension, and reload it after each change.

---

Inspired by [X-Posed](https://github.com/xaitax/x-account-location-device). Icons by [Lucide](https://lucide.dev).
