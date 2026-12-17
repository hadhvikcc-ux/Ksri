# ksri-share-target — Ksri in the Android share sheet

Share a photo, video, document or text from any app → **Ksri** appears
in the Android share sheet → the content lands in Ksri, ready to send
to a chat. This local Capacitor plugin is the native half: it
registers the share target, captures the share intent, copies the
shared files into the app cache, and hands the result to the page.
The page (www/app.js) owns the chat picker and the actual sending.

## How it works, end to end

1. The plugin's `AndroidManifest.xml` declares an **activity-alias**
   (`com.hadhvik.ksri.sharetarget.KsriShareTargetAlias`, label
   "Ksri", exported) targeting the Capacitor `MainActivity`
   (`singleTask`) for `ACTION_SEND` / `ACTION_SEND_MULTIPLE`. The
   manifest merger folds it into the app manifest — no workflow
   change is needed (the workflow already triggers on `plugins/**`),
   and the app template's MainActivity declaration is not edited.
2. **MIME types are an explicit list, not `*/*`:** `text/plain`
   (+ CSV, vCard), `image/*`, `video/*`, `audio/*`,
   `application/pdf`, Word/Excel/PowerPoint and OpenDocument
   documents, common archives (zip/rar/7z/gzip/tar), APKs, and
   `application/octet-stream` (the generic type file managers fall
   back to for unrecognised documents — without it many real
   document shares would never offer Ksri). A blanket `*/*` would
   put Ksri in the sheet for every exotic type any app invents.
3. **Capture = copy, immediately.** The read grant on a shared
   content Uri is temporary, so every `EXTRA_STREAM` Uri (plus any
   ClipData Uris) is copied on a background thread straight away
   into `cacheDir/shared/<shareId>/` under a sanitised name
   (path separators/control characters stripped, duplicates
   uniquified, length-capped). `EXTRA_TEXT` / `EXTRA_SUBJECT`,
   the intent MIME type, and per-file name/type/size are captured
   with it.
4. **Cold start** (Ksri closed): `load()` captures the launch
   intent; the page reads it with `getPendingShare()` on startup.
   **Warm** (Ksri already open): `singleTask` delivers
   `onNewIntent`; the plugin captures it and emits `shareReceived`
   once the copy finishes.
5. The pending share's metadata lives in **SharedPreferences** and
   the files in the cache, so the process dying after capture but
   before the page reads still leaves the share waiting. A share
   nobody consumes (picker cancelled, Ksri never opened) leaves
   only that cache copy — deleted by `clearShare()`, replaced by
   the next share, or pruned once over **24h** old. The original
   file is never touched and nothing is written outside the cache.

## JS API

```js
const shareTarget = getCapacitorPlugin('KsriShareTarget');

// On startup (cold share):
const { share } = await shareTarget.getPendingShare(); // Share | null
//   Waits for an in-progress copy to finish. Does NOT consume.

// Warm shares:
await shareTarget.addListener('shareReceived', ({ share }) => { ... });
//   Retained until the first listener attaches, so dedupe by
//   share.id if the page both listens and polls getPendingShare()
//   — the same share can arrive through both.

// After sending, or when the user cancels:
await shareTarget.clearShare({ id: share.id }); // { cleared: boolean }
//   Only clears if id is still the pending share; a stale id
//   clears nothing and resolves { cleared: false }.
```

```ts
type Share = {
  id: string;              // UUID, for clearShare + dedupe
  receivedAt: number;      // epoch milliseconds
  text: string | null;     // EXTRA_TEXT
  subject: string | null;  // EXTRA_SUBJECT (or EXTRA_TITLE)
  mimeType: string | null; // intent type, e.g. "image/*"
  files: Array<{
    name: string;          // sanitised display name
    type: string;          // per-file MIME (resolver → intent → octet-stream)
    size: number;          // bytes actually copied
    path: string;          // absolute path of the cache copy
  }>;
};
```

## Duplicate delivery (the trap, handled)

Capacitor's `BridgeActivity` calls `onNewIntent(getIntent())` right
after creating the bridge, so a cold share arrives **twice**
(`load()` + `handleOnNewIntent`); activity recreation (rotation,
process-death restore) replays the original launch intent even
after the share was consumed and cleared; and a warm intent can be
re-delivered. A SHA-256 fingerprint of the intent (action, type,
text, subject, stream Uris) with timestamps dedupes all three:
an already-pending identical share is kept as-is, the first
`handleOnNewIntent` after `load()` follows cold-start rules and
never emits, a cleared share's fingerprint tombstones cold
re-delivery for 24h, and a warm re-delivery inside 5s is ignored.

**Honest trade-off:** re-sharing byte-identical content as a *cold*
start within 24h of clearing the first copy looks exactly like a
recreation replay and is ignored. A *warm* identical re-share
(Ksri already open) works normally seconds later.

## Limits (honest — do not claim otherwise)

- At most **100 files** per share are copied; extras are dropped
  (and logged). There is no total-size cap — a huge video copies
  in full, so a nearly-full phone can fail the copy; a file whose
  read fails is skipped and the rest of the share still arrives.
- If the process dies **during** the copy, that share is lost: the
  Uri grant cannot be re-acquired. The half-copied pending entry
  is discarded on next load rather than handed to the page with
  broken paths (and if the same launch intent is replayed, it is
  recaptured as a recovery).
- `getPendingShare()` waits for a running copy (30-minute backstop
  against a provider stream that never returns).
- **No app shortcuts / direct-share targets.** Static shortcuts
  need an `android.app.shortcuts` meta-data resource on the
  launcher activity, and per-chat direct-share targets additionally
  need the page to publish dynamic shortcuts with matching
  categories — neither is a manifest-only add-on, so they are
  deliberately skipped. The alias already puts Ksri in the sheet.
- Unproven until it runs on the phone (CI is the end-to-end build
  proof). The plugin is Android-only and inert on web/preview.

## How to test on the phone

1. Install the APK with this build, sign in, then swipe Ksri away.
2. In Gallery/Photos, share a photo → **Ksri** must appear in the
   share sheet; tapping it must open Ksri with the photo ready to
   send to a chat. Send it — the photo must arrive intact.
3. With Ksri open in the background, share text from a browser and
   a PDF from a file manager — each must surface in Ksri without a
   restart, exactly once.
4. Share several photos at once (`SEND_MULTIPLE`) — all must arrive.
5. Share something, cancel the chat picker — reopening Ksri must
   not resurrect the cancelled share.
6. Rotate the phone / kill and reopen Ksri after consuming a share
   — the share must not reappear.
