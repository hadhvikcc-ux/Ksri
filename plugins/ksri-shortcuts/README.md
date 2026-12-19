# ksri-shortcuts — app shortcuts & direct-share targets

Long-press launcher shortcuts (**Learn**, **Family call** /
honest group label, **Scan document**) and per-chat
**direct-share targets** (up to 4 recent/family chats) in the
Android share sheet, routing into the existing Share-to-Ksri
picker preselected. Design, privacy handling, limits and the
phone-proof checklist: `docs/SHORTCUTS.md`.

## Why a new plugin (not an extension of ksri-share-target)

`ksri-share-target` owns one proven job — the `ACTION_SEND`
alias, the immediate cache copy, its duplicate-delivery
tombstones — and this feature must not put that at risk.
Shortcuts own a different surface: the `android.app.shortcuts`
meta-data merged onto `MainActivity` (static shortcuts +
share-target declaration) and the dynamic shortcuts published
through `ShortcutManager`. The two plugins meet only in the
page: a direct-share tap delivers one intent that
share-target captures as a share and this plugin captures as a
preselected chat, and `www/app.js` joins them in the picker.
Neither plugin imports or edits the other.

## How it works, briefly

1. The library manifest merges one `android.app.shortcuts`
   meta-data child onto `MainActivity` (ksri-pip's merge shape;
   no attribute re-declared, no new component, no permission).
   `res/xml/ksri_shortcuts.xml` declares static **Learn** /
   **Scan document** shortcuts (own intent actions) and the
   `share-target` declaration (category
   `com.hadhvik.ksri.category.SHARE_TARGET`, MIME list mirroring
   the share alias).
2. The page publishes the dynamic set — group-call shortcut +
   up to 4 sharing shortcuts (initials-disc icons generated in
   code, no binaries) — via `publishShortcuts(...)` on app
   open / foreground / chat activity. Atomic
   `setDynamicShortcuts` replace; if the per-activity cap
   (static + dynamic, often 4–5) refuses the full set, share
   targets are shed least-recent-first and the landed count is
   reported honestly. Sharing shortcuts are excluded from the
   launcher surface on Android 12+ and are deliberately not
   long-lived, so the privacy switch and sign-out really
   withdraw them (pinned copies are disabled).
3. Taps are captured in `load()` (cold) /
   `handleOnNewIntent` (warm), persisted, and handed to the
   page via `consumePendingShortcutAction()` /
   `consumePendingDirectShare()` plus retained
   `shortcutAction` / `directShareTarget` events. The page
   stashes taps behind the app lock and replays after unlock.
   Shortcut ids are hash prefixes — never chat ids; the
   id→chat map is private storage.

JS API, dedupe rules and honest limits are documented in the
`KsriShortcutsPlugin` class doc and `docs/SHORTCUTS.md`.
