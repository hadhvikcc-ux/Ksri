# Data Saver & per-chat themes

`www/data-saver.js` (loaded before `app.js`, published as
`window.KsriDataSaver`, Node-exported for tests) is a pure module:
no dependencies, no persisted state of its own, no app globals read
at load time. The coordinator owns the settings UI, the message
rendering placeholder wiring, auto-save gating, and applying the
chat wallpaper/bubble CSS. This doc is the contract between the two.

## Data Saver — settings model

```js
{ dataSaver: false,
  autoDownload: { photos: 'always',   // defaults
                  videos: 'always',
                  files:  'always',
                  voice:  'always' } }
```

Each `autoDownload` value is one of:

| Value | Meaning |
| --- | --- |
| `'always'` | Download/show automatically on Wi-Fi **and** mobile data |
| `'wifi'` | Automatically on Wi-Fi only; placeholder otherwise |
| `'never'` | Never automatically — always a tap-to-reveal placeholder |

`defaultDataSaverSettings()` returns a fresh copy of the defaults.
`sanitizeDataSaverSettings(raw)` accepts the model itself, a whole
`state.settings` object carrying flat `dataSaver` + `autoDownload`
fields, or the model nested under `dataSaverSettings` / an
object-valued `dataSaver`. Unknown values fall back to the per-kind
default; the master switch is on only for a literal boolean `true`.
Persist the sanitised object; never persist raw backup/settings JSON
without passing it through the sanitiser.

### Master switch = a cap, never a loosening

While `dataSaver` is on, the effective policy per kind is the
**stricter** of the user's choice and the cap:

| Kind | User choice | Effective with Data Saver on |
| --- | --- | --- |
| Photos | always / wifi / never | wifi / wifi / never |
| Videos | always / wifi / never | never / never / never |
| Files | always / wifi / never | never / never / never |
| Voice | always / wifi / never | wifi / wifi / never |

A user's own `'never'` is never loosened by the master switch, and
turning the master off restores the user's choices untouched (the
cap is computed, not written back). `effectivePolicy(settings,
kind)` and `effectiveAutoDownload(settings)` expose the capped
values for UI copy such as "Data Saver is holding videos to Never".

### Auto-download matrix

`shouldAutoDownload(settings, kind, network)` with
`kind ∈ photo|video|file|voice` (plural settings keys also accepted)
and `network ∈ wifi|mobile|unknown|offline`:

| Effective policy | Wi-Fi | Mobile | Unknown | Offline |
| --- | --- | --- | --- | --- |
| always | ✅ | ✅ | ✅ | ❌ |
| wifi | ✅ | ❌ | ❌ | ❌ |
| never | ❌ | ❌ | ❌ | ❌ |

**Unknown is treated as mobile data** (conservative: a Wi-Fi-only
rule placeholders rather than spend data it cannot prove is Wi-Fi).
Offline is always ❌ — nothing can *download* offline. Inline media
already on the phone is a rendering question, not a download; see
the decision rules below.

## The honesty model — what a placeholder can actually save

This is the part the UI must not overclaim. Ksri media arrives
three different ways, and only two of them can still save data at
render time:

| Source | How it arrives | Placeholder saves download data? |
| --- | --- | --- |
| **Inline** (`m.dataUrl` — photos, voice notes, stickers, small videos/files) | Inside the Firestore message document; the listener has **already downloaded and persisted** those bytes before anything renders | **No.** It only defers image decode / player setup. Decision: `source:'inline'`, `canSaveData:false`, note *"Already on this phone — tap to show. Hiding it saves no download data."* |
| **Remote** (`m.fileUrl`, Firebase Storage) | Not fetched until rendered (embedded `<video>`/`<audio preload="metadata">`) or auto-saved | **Yes**, if the coordinator also gates auto-save (below). `source:'remote'`, `canSaveData:true` |
| **Direct transfer** (`m.p2pTransferId`/`m.p2pGroupId`, no dataUrl/fileUrl) | Fetched only when the receiver taps **Accept** on the transfer prompt | **Yes, via the accept prompt** — a chat placeholder alone accepts/declines nothing. `source:'p2p'`, `canSaveData:true` until delivered |

Consequences the coordinator must honour:

1. **Auto-save gate (required for remote honesty).**
   `autoSaveNewAttachments` / `maybeAutoSaveFile` fetch `fileUrl`
   bytes on receipt. If that path is not gated by the same
   `downloadDecision`, a remote file downloads anyway behind its
   placeholder and the feature is lying. Gate it: placeholder
   decision ⇒ do not auto-save until revealed.
2. **P2P accept prompt** is the real download gate for direct
   transfers. The placeholder decision can drive a warning line in
   that prompt ("Data Saver is on — this 48 MB file will use mobile
   data"), but hiding the chat bubble does not stop a transfer the
   user already accepted. A transfer already in flight
   (`pendingUpload`) or already delivered/on-phone always shows —
   hiding it cannot unspend the bytes.
3. **Settings copy** must say inline media (most photos and all
   voice notes) has already arrived with the message, so Data
   Saver mainly defers showing it; the real data saving is on
   large remote/direct-transfer files and videos. Do not label the
   whole feature "stops photos downloading".

### `downloadDecision(settings, m, network, opts)`

`mediaKindForMessage(m)` maps app.js shapes: `image`→photo
(stickers included), `video`→video, `voice`→voice, `file`→
photo/video by `fileKind`, everything else file (an audio *file*
is not a voice note); deleted/non-media → `null`.

Decision order (first match wins):

1. Not gated media / deleted → `show` (`not-media` / `deleted`)
2. Own message (`opts.own`, default `m.from==='me'`) → `show`
   (`own-message`) — you already have your own media
3. View-once (`opts.viewOnce` / `m.viewOnce`) → `show`
   (`view-once`) — it has its own tap-to-view placeholder and a
   second gate would fight it
4. Sticker (`opts.sticker` / `m.sticker`) → `show` (`sticker`) —
   tiny and inline
5. Already revealed this session (`opts.revealed`) → `show`
6. No media source at all → `show` (`no-media-source`, renders the
   existing "unavailable" body)
7. Transfer in flight (`opts.pending`, default `m.pendingUpload`)
   → `show` (`already-transferring`, progress UI stays visible)
8. Bytes already on this phone (`opts.alreadyLocal` — P2P blob
   present, saved copy exists) → `show` (`already-on-phone`)
9. Matrix allows it → `show` (`auto-download`)
10. Otherwise → `placeholder` with reason `never`,
    `wifi-only-on-mobile`, `wifi-only-unknown-network`, or
    `offline`

Returns `{ action, reason, canSaveData, note, kind, source,
policy, userPolicy, dataSaverApplied, network }`. `reason` is a
stable machine code, `note` is short UI-ready copy (it already
contains the honesty wording and appends "Data Saver is on." when
the master cap is what caused the placeholder), `canSaveData` is
true **only** for a placeholder over a not-yet-fetched
remote/P2P source.

### Network detection limits

There is **no Capacitor network plugin** in `package.json`, and
this feature adds no dependency. `networkFromNavigator(nav)` /
`networkInfoFromNavigator(nav)` read `navigator.onLine` and
`navigator.connection` (`type` / `effectiveType` / `saveData`)
best-effort:

- `onLine === false` or `type:'none'` → `offline`
- `type:'wifi'|'ethernet'|'wimax'` → `wifi` (unmetered for this)
- `type:'cellular'` → `mobile`
- `saveData === true` → `mobile` (browser/OS data-saver flag)
- `effectiveType:'slow-2g'|'2g'|'3g'` → `mobile` (constrained link)
- everything else → `unknown`, **including `effectiveType:'4g'`
  with no `type`** — `effectiveType` is a speed estimate, not the
  bearer, and fast Wi-Fi also reports `4g`

Android WebView frequently exposes no `connection.type` at all, so
`unknown` (→ treated as mobile) will be common on the phone: a
Wi-Fi-only rule may placeholder media even on home Wi-Fi. That is
the honest conservative trade-off of having no network plugin; the
tap-to-reveal is always there, and the settings screen should say
Ksri cannot always tell Wi-Fi from mobile data on this phone
(`networkInfoFromNavigator` gives the raw fields for that copy).
Re-evaluate the network at render/open time, not once at boot.

### Placeholder contract

`downloadPlaceholderHtml(chat, m, decision)` returns a
`<button class="ds-placeholder">` (chat may be an object or bare
id) with kind icon, title/file name, size (declared `fileSize`, or
estimated from the inline base64 length), voice duration, the
decision `note`, and the caption if there is a real one (default
send-path labels like "Photo" are suppressed). All message text is
escaped. Ids are validated against `/^[A-Za-z0-9_-]{1,128}$/`;
a tappable placeholder carries `data-chat-id` / `data-msg-id` and

```html
onclick="event.stopPropagation();revealMediaDownload('<chatId>','<msgId>')"
```

An id outside the safe pattern renders the button `disabled` with
no handler rather than risk attribute break-out.

The coordinator must publish `revealMediaDownload(chatId, msgId)`:
mark that message revealed for the session (in-memory set keyed
`chatId:msgId` — do not persist it into the message), re-render,
and let the normal body (player/image/Save button, auto-save if
applicable) take over. Revealing a remote file while offline
should toast honestly instead of spinning. Coordinator CSS owns
`.ds-placeholder`, `.ds-ph-icon`, `.ds-ph-body`, `.ds-ph-title`,
`.ds-ph-meta`, `.ds-ph-note`, `.ds-ph-caption`.

## Per-chat themes

Persisted by the coordinator on the chat object:

```js
chat.theme = { wallpaperId: 'forest', bubbleId: 'sage', wallpaperPhoto: false }
chat.theme = null   // reset to default
```

An own-photo wallpaper's dataUrl is stored **separately** by the
coordinator (not inside `chat.theme`); `wallpaperPhoto:true` is
just the flag saying "use the photo". Keep the photo compressed
like other in-app images, and decide explicitly whether backups
include it (theme ids are tiny and safe to back up — sanitise on
restore; a photo dataUrl is media-sized). Note the existing backup
prefs currently carry only `wallpaper`; adding `theme` there is a
coordinator change.

### Presets (allowlisted constants)

`CHAT_WALLPAPERS` (13): `default`, `none`, `forest`, `ocean`,
`sunset`, `lavender`, `sand`, `rose`, `slate`, `dark` (Midnight),
`dots`, `grid`, `diagonal`. The pre-existing app.js wallpaper ids
(`default/forest/ocean/sunset/lavender/dark`) keep their ids and
colours, so legacy values migrate losslessly. Patterns are pure
CSS gradients — no assets. Each entry: `{ id, label, kind:
solid|gradient|pattern|none, dark, css }` where `css` is a
`background` shorthand value.

`BUBBLE_THEMES` (8): `default` (current palette), `terracotta`,
`sage`, `slate`, `plum`, `sand`, `ocean`, `rose`. Each entry:
`{ id, label, outBg, outText, inBg, inText, accent }` — both
bubble backgrounds **and** their text colours are always set
together, so text stays readable on any wallpaper and in dark mode.

### Sanitising & CSS emission (injection-proof by construction)

`sanitizeChatTheme(raw)` keeps only known preset ids:
`null`/invalid → default theme; a bare legacy string (`'forest'`)
→ that wallpaper with default bubbles; `{ wallpaper, bubble }`
aliases accepted; `wallpaperId:'photo'` → `wallpaperPhoto:true`.
Any `css`/`style` fields on the raw object are **ignored**.
`chatThemeForChat(chat)` resolves `chat.theme` first, then a
legacy `chat.wallpaper` id, then default. (The seed's global
`settings.wallpaper:'none'` is read nowhere today and is
deliberately not consulted.) `isDefaultChatTheme(theme)` lets the
coordinator store `null` instead of a default object.

- `wallpaperCss(theme, photoDataUrl)` → inline style string built
  **only** from an allowlisted preset, or — when
  `wallpaperPhoto` is true — a strictly validated photo:
  `data:image/(jpeg|jpg|png|webp|gif);base64,…` (same allowlist
  as app.js `safeMediaSrc`; no SVG), ≤ 2,000,000 chars
  (`isValidWallpaperPhoto`). An invalid/missing photo falls back
  to the preset. Emits `background:…;` or
  `background-image:url("…");background-size:cover;…`.
- `bubbleCssVars(theme)` → `--bubble-out`, `--bubble-in` (the
  variables styles.css already uses) plus new
  `--ksri-bubble-out-text`, `--ksri-bubble-in-text`,
  `--ksri-chat-accent`, all from the allowlisted preset.
- `chatThemeCss(theme, photoDataUrl)` → both in one string.

Coordinator application notes:

- Apply the combined string to the **chat screen element only**
  (scoped vars must not leak into the chat list or the next chat),
  and clear/reset it when leaving the chat or resetting the theme
  (`chat.theme = null` ⇒ default preset CSS, not stale vars).
- Add the small CSS that consumes the new text vars, e.g.
  `.msg.out{color:var(--ksri-bubble-out-text)}` /
  `.msg.in{color:var(--ksri-bubble-in-text)}` scoped under the
  chat screen, and check meta/ticks/reply-box contrast per theme.
- The existing wallpaper picker (`openWallpaperPicker` /
  `setWallpaper`, `chat.wallpaper`) is superseded by the theme
  picker writing `chat.theme`; keep reading legacy
  `chat.wallpaper` via `chatThemeForChat` so old chats keep their
  wallpaper. The "Wallpaper: …" note line should follow the
  resolved theme, including the photo case.

## Phone proof (still needed after integration)

1. Defaults on a fresh install: photos/voice show immediately,
   videos/files placeholder on mobile data, show on Wi-Fi.
2. Master Data Saver on: videos/files always placeholder, photos
   placeholder off Wi-Fi, a per-kind `never` stays never; master
   off restores the exact previous choices.
3. Inline photo/voice placeholder copy says "Already on this
   phone" — and nobody claims it saved data. Tap reveals; reveal
   does not persist across app restart (session-only) unless the
   coordinator deliberately changes that.
4. Remote (`fileUrl`) video/file: placeholder **and** no auto-save
   fetch behind it (check Documents/Ksri and data usage); tap
   downloads/shows once.
5. Direct transfer: accept prompt warns under Data Saver/mobile;
   declining spends nothing; an accepted in-flight transfer shows
   progress, never a placeholder over it.
6. Network honesty on the OnePlus: what
   `networkInfoFromNavigator(navigator)` actually returns on Wi-Fi
   vs mobile data in the WebView, and that `unknown` placeholders
   (rather than silently spending) when it cannot tell.
7. Offline: remote media placeholders with the offline note;
   inline media follows the policy; reveal of a remote file
   offline toasts honestly.
8. Own messages, view-once, and stickers never placeholder.
9. Themes: every wallpaper/bubble preset renders legibly in light
   and dark mode; own-photo wallpaper covers without distortion;
   reset returns the chat to default with no leftover colours;
   a legacy-wallpaper chat keeps its wallpaper; theme survives
   restart and does not leak into other chats.
