# ksri-media-cleaner — photo-cleanup tools for Ksri

Native half of Settings → **Clean up photos**, a hub of
review-first cleanup tools over **all media on the phone**
(MediaStore): duplicate images, KsriDelete review, blurry
photos, screenshots, biggest files, and video duplicates.
Every tool except KsriDelete review only **moves** items into a
`Pictures/KsriDelete` folder for review — the best copy of a
duplicate stays exactly where it is. **Permanent delete exists
only inside KsriDelete review**, fenced natively to items
verified to actually be inside `Pictures/KsriDelete`, behind an
explicit in-app confirmation (see below).

## How the user gets there

Settings → **Clean up photos** opens the hub: one card per tool
(with cheap metadata counts where available), the partial-access
banner when relevant, and the current move mode (automatic with
All-files access on, or one Android approval dialog with it off).
Each tool shows items with thumbnails and acts only on the user's
tap/selection. Grouping, best-pick (highest resolution, then
largest file, then oldest), filtering and all UI live in
`www/app.js` (`openPhotoCleanup` and friends); this plugin is
only the native half.

## JS API

- `checkPhotoAccess()` → `{ state, sdk }` where state is
  `granted` / `partial` / `prompt` / `denied`.
- `requestPhotoAccess()` → same shape, after the system dialog.
  Android 13+ asks `READ_MEDIA_IMAGES` (Android 14+ also offers
  partial "Select photos" access because
  `READ_MEDIA_VISUAL_USER_SELECTED` is declared); Android 12 and
  below asks `READ_EXTERNAL_STORAGE`. Re-requesting while access
  is partial is the Android 14+ upgrade path ("Allow all" /
  "Select more").
- `openAppSettings()` → `{ opened }` — deep-links to Ksri's page
  in Android Settings, where photo access can be upgraded even
  when the runtime dialog no longer appears.
- `checkAllFilesAccess()` → `{ granted, supported, sdk }` —
  optional All-files access state (`Environment
  .isExternalStorageManager()` on Android 11+; `supported: false`
  below that).
- `openAllFilesAccessSettings()` →
  `{ opened, granted, supported, sdk }` — deep-links to Android's
  per-app All-files-access page for Ksri
  (`ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION` with the package
  URI), falling back to the general All-files-access list if the
  per-app page fails.
- `scanImages()` → streams `scanBatch` events
  (`{ items, scanned, total }`, item = id, path, size, width,
  height, dateTaken, dateAdded, hash) and resolves
  `{ total, scanned, skipped, cached, cancelled }`. Images
  already in `Pictures/KsriDelete` are excluded, so re-scanning
  never re-groups copies that were already moved. Images Android
  cannot decode (after thumbnail, sampled-decode and
  file-descriptor attempts) get no hash and are counted as
  skipped; `cached` counts hashes reused from the previous scan.
- `checkVideoAccess()` / `requestVideoAccess()` → same state
  shape for videos (`READ_MEDIA_VIDEO` on Android 13+). Without
  it, video/biggest/delete-folder tools degrade to images-only
  and the UI says so.
- `cancelScan()` → stops the running scan (any tool).
- `getThumbnails({ items: [{ id, kind }] })` (legacy `{ ids }`
  also accepted) → `{ thumbnails: { "kind:id": dataUri } }`,
  small JPEGs for just the items a screen shows.
- `moveToDeleteFolder({ items })` (legacy `{ ids }` = images) →
  `{ moved, movedItems, failed: [{ id, kind, reason }],
  cancelled, mode }` where mode is `automatic` or `approval`.
- `cleanupSummary()` → `{ deleteCount, deleteBytes,
  screenshotCount, screenshotBytes, biggestBytes }` — metadata
  queries only, for the hub cards.
- `listDeleteFolder()` → items already inside
  `Pictures/KsriDelete` (images + videos) with `totalBytes`.
- `restoreFromDeleteFolder({ items })` → moves KsriDelete items
  back to `Pictures` (photos) / `Movies` (videos) through the
  same two move modes. The original folder is not tracked, so
  restore cannot return items exactly where they came from.
  Fenced: items not in KsriDelete are refused.
- `deleteFromDeleteFolder({ items })` → the ONLY permanent
  delete. Every item is re-verified against its live row to be
  inside `Pictures/KsriDelete` before deleting (both modes, and
  again after the approval dialog). All-files access on: direct
  file delete + row removal, no dialog. Off: owned items delete
  silently, the rest go through exactly one batch
  `MediaStore.createDeleteRequest` dialog on Android 11+
  (per-item consent on Android 10, honest failure below).
  Returns `{ deleted, deletedItems, failed, cancelled, mode }`.
- `scanBlur()` → streams `cleanupBatch` events
  (`{ tool: 'blur', items, scanned, total }`, item adds `blur`)
  and resolves like `scanImages`. Blur score is Laplacian
  variance (edge energy) over a 256px grayscale decode: sharp
  detailed photos score in the hundreds+, blurry ones low. A
  heuristic — dark/foggy/intentionally soft photos also score
  low — so the UI is review-first, blurriest first, with a
  conservative default threshold (levels 25/60/120). Scores are
  cached (`ksri-blur-cache.tsv`) like hashes.
- `listScreenshots()` → screenshot metadata (folder/name
  detection mirrored in JS `isScreenshotItem`; JS re-checks and
  age-filters). Covers `Pictures/Screenshots`,
  `DCIM/Screenshots`, ScreenCapture folders and
  `Screenshot_*`/`Screen_Shot_*` names.
- `listBiggest({ limit })` → largest images + videos by size
  (default top 100), with duration for videos.
- `scanVideos()` → streams `cleanupBatch` events
  (`{ tool: 'videos', … }`, item adds frame `hash` + `duration`).
  Frame hash is the same dHash over a representative frame
  (system thumbnail; mid-video retriever frame as fallback),
  cached in `ksri-video-hash-cache.tsv`. JS groups only when
  duration (±1s), aspect ratio and frame hash all agree.

## Partial photo access

Android 14+ "Select photos" access means only the selected photos
are visible — duplicates among the rest cannot be found, which
looks exactly like "duplicates still present". The UI treats
partial access as a first-class state: a prominent banner on the
intro/results/done screens, an **Allow all photos** button
(re-request), an **Open Android Settings** deep link, and an
access re-check whenever the app returns to the foreground.
Android cannot silently grant ownership of other apps' media.
All-files access is separate and optional (next section).

## The move: automatic vs approval

The cleaner is fully usable in both modes; the screen states the
active mode plainly and never promises automatic moves before the
grant exists.

### Automatic — All-files access on

`MANAGE_EXTERNAL_STORAGE` is declared, but declaring it does not
grant it: the user deliberately enables **Allow access to manage
all files** for Ksri once in Android Settings (the UI deep-links
there and re-checks on return to the foreground). It is a broad
permission — full file access, not just photos — and can be turned
off anytime; moves then return to the approval flow.

With it on, duplicates move by direct file operations with **no
system dialog**:

- Only the duplicate ids JS sends are touched; the keeper is never
  moved. The source file is located from `VOLUME_NAME` +
  `RELATIVE_PATH` + `DISPLAY_NAME` (DATA alone can be redacted),
  with DATA as fallback.
- The destination is `Pictures/KsriDelete` on the **same volume**
  where that volume can be identified, so SD-card photos stay on
  the SD card and a rename normally suffices.
- Existing destination files are never overwritten: collisions
  auto-rename (`photo.jpg` → `photo (1).jpg` → …), also skipping
  names a stale MediaStore row still claims.
- If rename is impossible (cross-volume, filesystem refusal), the
  photo is copied to a temporary file in the destination folder,
  its size is verified against the source exactly, it is renamed
  into place, and only then is the source file removed — the
  verified copy in KsriDelete is the surviving file. An incomplete
  copy leaves the source untouched and removes only the temporary
  file. If the source cannot be removed after a verified copy,
  both copies are left and the item is reported failed with that
  reason.
- Inaccessible paths (odd volumes, missing files, uncreatable
  folder) fail per item with a plain reason.

**MediaStore sync.** A raw file move must not leave the gallery
pointing at the old location. After moving, the plugin first
updates the existing row's `RELATIVE_PATH` / `DISPLAY_NAME` (the
supported columns for a move; DATA is not used for updates),
preserving the media id and metadata. If the provider does not
accept or reflect that after a raw move, it falls back to
`MediaScannerConnection.scanFile` on both the new and old paths —
the file-manager reconciliation path: the new path is indexed
under KsriDelete and the missing old path's ghost entry is
removed. Every item is then verified by re-querying (row points
at KsriDelete with the moved/renamed file present, or the old row
is gone and the destination file is indexed). An unverified sync
is a per-item failure stating the file's actual location, never a
silent claim of success.

### Approval — All-files access off

Moving = updating the image's MediaStore `RELATIVE_PATH` to
`Pictures/KsriDelete`. Media Ksri owns moves silently. Media other
apps own needs the user's approval in a system dialog: on
Android 11+ the whole batch goes through **exactly one**
`MediaStore.createWriteRequest` dialog — items that cannot join
the batch come back as per-item failures with reasons, never as
extra prompts. Android 10 only offers per-item consent
(`RecoverableSecurityException`). Android 9 and below cannot move
this way, so those ids come back as honest per-item failures.
Every outcome is reported per id.

## Hashing, sensitivity, cache

64-bit dHash: decode small (system thumbnail on Android 10+,
sampled decode below), scale to 9×8 grayscale, one bit per
adjacent-pixel comparison, returned as 16 hex chars. EXIF
orientation is applied on every decode path (the sampled-decode
fallback rotates via `ExifInterface`), so a rotated copy hashes
like the original. JS groups hashes within a sensitivity
threshold — Strict ≤4, Balanced ≤8 (default), Loose ≤12 of 64
bits — and switching sensitivity regroups instantly from the
hashes already scanned, no rescan.

Decoding is the slow part of a scan, so hashes persist in
app-private storage (`ksri-dup-hash-cache.tsv`, versioned header)
keyed by media id + modified time + size. A repeat scan of an
unchanged gallery is mostly a MediaStore query plus cache
lookups; only new/changed photos are decoded. The cache is
capped (60,000 entries, least-recently-seen eviction) and merged
across scans, so a partial-access scan does not throw away
hashes for photos it could not see.

## Honest limits

- Unproven until it runs on the phone: permission dialog
  (including the partial-access upgrade), a real gallery scan,
  cache behaviour across scans, the All-files-access Settings
  grant flow and foreground re-check, dialog-free moves landing in
  KsriDelete with the gallery in sync (including collision
  renaming), SD-card/OTG behaviour, the write-approval dialog,
  actual approval-mode moves. CI is the end-to-end build proof;
  the Kotlin is compile-checked standalone.
- Cropped or heavily edited copies hash differently and may not
  group even at Loose; burst shots that gradually change can
  chain into one group. Results are always review-first.
- Partial photo/video access scans only the selected media (the
  UI says so prominently, with upgrade actions); without video
  access the video tools cannot see videos at all.
- Blur scores and video frame hashes are heuristics needing
  phone proof: the blur threshold on real photos (dark/soft
  shots may be flagged), screenshot detection on the phone's
  actual folders, frame-hash agreement for re-encoded video
  copies, permanent delete in both modes, and gallery sync
  after moves/deletes/restores.

## Video compressor list + Downloads cleanup

- `listBiggestVideos({ limit })` → largest videos first
  (KsriDelete excluded), same item shape as `listBiggest`. This
  feeds the Video compressor tool; compression itself lives in
  ksri-video-export (it already carries Media3 Transformer, and
  this plugin stays androidx-free). After a verified compressed
  copy exists, the UI moves originals through the existing
  `moveToDeleteFolder` modes on the user's explicit tap.
- `cleanupSummary()` also returns `biggestVideoBytes`,
  `downloadsAvailable`, `downloadsCount`, `downloadsBytes` for
  the hub cards. Downloads are only countable with All-files
  access; without it `downloadsAvailable` is false and the card
  says so instead of showing a misleading zero.
- `listDownloads()` → files directly inside the primary shared
  storage **Download** folder only (top level; subdirectories
  skipped and counted, hidden dotfiles skipped, symlinks leaving
  the folder skipped). Android's standard folder is `Download`;
  a `Downloads` folder is used only if `Download` does not exist,
  and the folder actually used is named in the result. Items are
  `{ id (list index), kind: 'download', name, path, size,
  dateAdded (modified ms), ext }`, largest first, capped at 5000
  across the bridge with `totalCount`/`totalBytes` covering
  everything and a `truncated` flag. Without All-files access it
  resolves `{ available: false, supported, items: [] }` — never a
  misleading empty list — because the MediaStore approval dialog
  only covers media and non-media files (APKs, PDFs, ZIPs…)
  cannot be listed reliably without the grant.
- `moveDownloadsToDeleteFolder({ names })` → `{ movedNames,
  failed: [{ name, reason }], cancelled, mode }`. Requires
  All-files access; without it every item fails with that reason
  (mode `unavailable`) rather than pretending the approval dialog
  can move non-media files. Each name is re-validated (plain file
  name, real file directly inside Download), destination
  collisions in `Pictures/KsriDelete` auto-rename, the move is
  the same verified rename/copy as automatic media moves, and
  MediaStore is scanned afterwards so media files leave no
  ghosts. Nothing is permanently deleted. Note: KsriDelete
  review lists photos/videos only, so non-media files moved
  there are reviewed/deleted in the Files app at
  `Pictures/KsriDelete` — the UI states this plainly.
