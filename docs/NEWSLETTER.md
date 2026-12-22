# Ksri Newsletter

Added 2026-12-23 at hadhvik's request: "Add news letter a separate
button. Take updates from these TLDR Ai, AI secret, the rundown tech.
A daily refresh and keep calendar to go through daily details. News
must be short and concise summary for one paragraph."

## What it is

- A separate **News** button in the floating pill (next to Learn),
  visible in elder mode too. It opens its own screen; the module
  `www/newsletter.js` lazy-loads on first open, so cold start is
  unaffected.
- Three sources, exactly the ones named:
  - **TLDR AI** — public feed `https://tldr.tech/api/rss/ai`
  - **AI Secret** — public feed `https://aisecret.us/rss/`
  - **The Rundown Tech** — public feed
    `https://rss.beehiiv.com/feeds/ctnE3y0pqX.xml`
- Every item: headline, **one short paragraph**, source name and
  time, a **Listen** button (shared Pause/Resume/Stop speech bar),
  and **Read original** opening the source in the system browser.
  Unread items carry a dot; Listen/Read marks them read.

## Daily refresh and the fetch route

Opening the screen renders the saved archive instantly, then fetches
today's issues in the background; **Refresh** fetches on demand.
The last-updated time is always shown.

Only the publishers' public RSS feeds are used — no login, no
paywall bypass. The app first requests each feed directly. Some
sites refuse cross-origin reads from an app WebView, so the same
public feed is then retried through public feed proxies
(`api.allorigins.win`, then `api.rss2json.com`); only the feed
address is sent to them. If every route fails, that source is
labelled unavailable, the saved archive is shown, and the screen
says so plainly. News is never invented or filled in.

The feeds also carry recent past issues, so each refresh backfills
the calendar archive with the last few weeks.

## Calendar archive and search

- **Calendar** shows a month grid: today is ringed, days with a
  saved newsletter carry a dot, tapping a date opens that day.
  Previous/next month buttons browse further.
- Items are cached on the phone by date under
  `ksri_newsletter_v1`, capped at 90 days, so past days read
  offline. Weekends/holidays may be empty — these newsletters
  publish on weekdays — and the empty day says so.
- The search box searches headlines and summaries across every
  saved day.
- The archive is deliberately **not** in the complete backup: it
  can be re-fetched, and it would bloat every backup file. Read
  marks live in the same on-phone store.

## How summaries are made (no AI)

Summaries are **extractive, made by code** from the feed text
itself — no on-device AI, nothing AI-written. The screen labels
them "condensed automatically from each source's public feed".

- The Rundown Tech: each story's "The Rundown:" paragraph,
  condensed to a short paragraph. Sponsor sections ("Together
  with…", "Presented by…") are skipped.
- AI Secret: the post's opening meaningful paragraphs (greetings
  and sign-up lines skipped), condensed.
- TLDR AI: its feed carries only each issue's headline list, no
  summaries, so the card names the issue's topics in one paragraph
  and links to the full issue. The card states this limit.

Condensing keeps whole sentences up to about 320 characters; the
words remain the source's own, shortened, with attribution and a
link on every card.

## Honest limits

- A source can be unreachable (site down, feed changed, proxy
  down); the screen shows that source as unavailable instead of
  guessing. First-open proof on hadhvik's phone is still needed to
  confirm which fetch route his network/WebView allows.
- The Rundown Tech pauses for holidays sometimes (its 18 Dec 2026
  issue announced a break until 29 Dec), so "today" may show the
  latest saved day until it resumes.
- Feed layouts can change; if The Rundown's story markup changes,
  the module falls back to one honest issue card per day rather
  than blank or invented items.
- Summaries are shortened source text, so a nuance can be lost;
  Read original is the full story.

## Phone test

Update in-app, tap **News** in the pill: today's (or latest)
TLDR AI, AI Secret and The Rundown Tech items appear with one
paragraph each; tap Listen (Pause/Resume/Stop bar), Read original,
Calendar and open a past dotted day, search a keyword, then
aeroplane-mode reopen to confirm saved days still read offline.
Confirm chats/calls/Learn are unchanged.
