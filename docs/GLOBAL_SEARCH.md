# Global search (www/global-search.js)

One query across every chat and channel whose messages are
**loaded on this phone**, newest first, with filters and a
snippet around the match. Pure engine + HTML-string render
helpers; it reads no app state, no Firestore and no DOM at
search time, and performs no network reads.

## Why / what existed before (audit, 2026-12-20)

- The chat-list search (`toggleGlobalSearch` / `chatMatches`
  in `app.js`, `#global-search-input` in `index.html`) only
  narrows the chat list by chat name or any loaded message
  text. It never shows the matching messages.
- In-chat search (`onInChatSearchInput`) searches one open
  chat: loaded messages first, then a bounded server scan
  (`KsriFirebase.searchChatMessages`, limit 50 / scan 1000)
  with an honest "older matches may exist" note.
- `jumpToMessage(chatId, messageId)` already opens the chat,
  loads history context when the message is not loaded, and
  highlights it (`data-mid` + `msg-highlight`). Global search
  reuses it; it does not reimplement jumping.
- Channels (`www/channels.js`) keep only the open channel's
  posts in memory (`ui.posts`); there is no cross-channel
  post store. So channel results can only cover posts the
  coordinator actually passes in — see Limits.

## Honest scope

Shown in the UI (`COPY.scope`, rendered by `resultsHtml` /
`panelHtml`):

> Searches messages loaded on this phone. Very old history
> that has not been loaded yet may not appear — open a chat
> and search inside it to look further back.

That is literally true: the engine searches only the arrays
it is handed. It never claims to have searched the server.

## API — `window.KsriGlobalSearch` (Node: `require`)

```js
var detailed = KsriGlobalSearch.searchAllDetailed(data, query, filterOrOptions);
var results  = KsriGlobalSearch.searchAll(data, query, filter); // array only
```

`data`:

```js
{
  chats: state.chats,              // [{id, name, isGroup, archived, locked, messages?}]
  messagesByChat: { chatId: [msg] }, // optional; merged with chat.messages, de-duplicated by id
  channels: [{ _id, name }],       // sanitizeChannel shape (id also accepted)
  channelPosts: { channelId: [post] } // or flat [post] each with channelId
}
```

Message shape is the app's own (`mapRealMessage` / `msg()`):
`{id, from: 'me'|name, text, time (ms), type, fileName,
fileKind, deleted, _hiddenForMe, viewOnce, sticker, poll}`.
Post shape is `sanitizePost`'s: `{_id, authorName, type:
'text'|'photo'|'voice'|'poll', text, poll, createdAtMs}`
(raw Firestore `createdAt` timestamps are also understood).

`filterOrOptions`: `'all' | 'text' | 'media' | 'links'`, or
`{filter, limit, includeLocked}`. Default limit 100, hard
cap 500.

Result object:

```js
{
  kind: 'message' | 'channel-post',
  chatId, chatName, chatArchived, isGroup,   // messages
  channelId, channelName, postId,            // channel posts
  containerName,          // chatName or channelName, for display
  messageId,              // post id too, for channel posts
  snippet,                // plain text, match context, …-trimmed
  matchStart, matchLength,// match position inside snippet (-1 = browse mode)
  matchField,             // 'text' | 'fileName' | 'poll' | 'media'
  timestamp,              // ms
  senderName,             // 'You' for own messages
  mediaKind,              // null | 'image' | 'video' | 'voice' | 'file'
  hasLink, type
}
```

`searchAllDetailed` returns `{results, total, truncated,
limit, query, filter, scope}` so the UI can say "Showing the
newest 100 of N matches" (`COPY.truncated`) instead of
silently capping.

### Matching and filters

- Case-insensitive substring match over message text, file
  name, and poll question/options. No stemming or fuzzy
  matching. Ranked by recency only (newest first, id
  tie-break for determinism).
- `all`: any matching message/post.
- `text`: matching non-media messages (media captions are
  found under `all`/`media`, not here).
- `media`: image/video/voice/file (channel photo/voice).
  Stickers are not media, matching `localChatMedia`. Empty
  query browses recent media; a query must also match the
  caption or file name.
- `links`: text containing `http(s)://` or `www.` (same
  detection as `localChatMedia`). Empty query browses recent
  links.
- Empty query with `all`/`text` returns `[]` (nothing to
  match); render helpers show the empty-state copy.
- Chat/channel **names** do not produce results. The existing
  chat-list filter already covers finding a chat by name;
  this engine finds messages. Keep both in the UI.

### Privacy / exclusions

- **Locked chats are excluded by default.** Pass
  `includeLocked: true` only when `state.unlocked` is true,
  or locked message text would leak into results.
- Deleted, deleted-for-me (`_hiddenForMe`), view-once, and
  the synthetic `preview` message are always excluded.
- Archived chats are searched and marked (`chatArchived`,
  "Archived" label in the row).
- `messagesByChat` entries for chats not in `chats`, and
  posts for channels not in `channels`, are ignored: without
  the container there is no name, no lock state, and nowhere
  to jump to.

## Render helpers (HTML strings, existing CSS classes)

```js
KsriGlobalSearch.panelHtml(detailed)        // filter chips + scope + results
KsriGlobalSearch.filterChipsHtml(active)    // All/Text/Media/Links chips
KsriGlobalSearch.resultsHtml(detailedOrArray, {query, filter})
KsriGlobalSearch.resultRowHtml(result)
KsriGlobalSearch.scopeHtml()
KsriGlobalSearch.snippetHtml(result)        // escaped, <mark> around match
```

No inline `onclick`; wiring is via `data-action`:

```html
<button data-action="global-search-open" data-kind="message"
        data-chat-id="…" data-message-id="…">
<button data-action="global-search-open" data-kind="channel-post"
        data-channel-id="…" data-post-id="…" data-message-id="…">
<button data-action="global-search-filter" data-filter="media">
```

All user text is escaped before interpolation, including the
highlighted snippet (segments escaped separately, then
`<mark>` wrapped), so a message cannot inject markup.
Classes reused: `menu-item`, `search-result`, `chip` (+
`active`), `muted`, `small`, `tiny`. No new CSS is required;
`global-search-*` classes are hooks if styling is wanted.

Helpers also exported for tests/coordinator use:
`normalizeFilter`, `mediaKindOf`, `isMediaMessage`,
`hasLink`, `extractLinks`, `makeSnippet`, `COPY`, `FILTERS`,
`DEFAULT_LIMIT`, `MAX_LIMIT`.

## Integration hooks needed (coordinator)

1. **Script tag** in `index.html` before `app.js` (like
   `connection.js`); the file is ~22 KB, eager is fine.
2. **UI placement**: e.g. extend the existing
   `#global-search` block — keep the input (focus/caret
   behaviour unchanged), add a results container under it,
   render `panelHtml(...)` on input (debounce ~150–250 ms;
   the engine is a linear scan of loaded messages) and on
   filter-chip taps. Decide how results coexist with the
   filtered chat list (results above the list, or replace it
   while a query/filter is active). Empty query + `all`
   should show the normal chat list, not an empty panel.
3. **Data assembly** per search:
   `searchAllDetailed({chats: state.chats, channels, channelPosts}, q, {filter, includeLocked: state.unlocked})`.
   `state.chats[].messages` already carries loaded messages,
   so `messagesByChat` is usually unnecessary. For channels,
   pass what is actually loaded — e.g. the open channel's
   posts keyed by its id, if the coordinator exposes them
   from `channels.js` (`KsriChannels._ui` exists but is
   internal; a small accessor would be cleaner). Until then,
   channel results are simply absent and the scope copy
   stays truthful.
4. **Open-result wiring** (one delegated click listener):
   - `data-kind="message"` → close search UI, then
     `jumpToMessage(data-chat-id, data-message-id)` (existing
     function; handles unloaded context + highlight + honest
     toasts). Respect the locked-chat guard the same way
     `openChat` does if `includeLocked` was used.
   - `data-kind="channel-post"` → `openChannel(data-channel-id)`
     (existing global from `channels.js`). There is no
     jump-to-post/highlight in channels today; opening the
     channel is the honest behaviour until one exists.
   - `data-action="global-search-filter"` → set filter,
     re-run, re-render panel.
5. **Tests** to add (coordinator): filter semantics,
   locked exclusion, snippet/`matchStart`, XSS escaping in
   rows, limit/`truncated`, channel-post shape, empty-query
   browse for media/links. The module is Node-requireable
   with no app globals.

## Limits (state these, do not paper over them)

- Loaded messages only. A chat opened once typically holds
  its recent window; older history needs `loadOlderMessages`
  or the in-chat server scan, neither of which this module
  triggers. Very old matches will be missed — the scope copy
  says so.
- Channel posts only as passed in; channels never opened in
  this session contribute nothing.
- Substring match only: no word-boundary, stemming, typo
  tolerance, or relevance ranking beyond recency.
- Linear scan per query over loaded messages. Fine at
  phone scale (thousands of loaded messages); debounce input
  anyway.
- No jump-to-post inside a channel yet (open-channel only).

## Phone proof needed

Search a word known to be in a loaded chat → result row with
highlighted snippet → tap → chat opens at the message,
highlighted. Media filter with empty query → recent
photos/voice/files. Links filter → only link messages.
Locked chat content absent while locked, present after
unlock (if `includeLocked` wired). A word only in very old
unloaded history → no result, scope note visible.
