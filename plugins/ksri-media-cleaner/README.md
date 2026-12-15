# ksri-media-cleaner — duplicate-image cleaner for Ksri

Scans **all photos on the phone** (MediaStore), perceptual-hashes
each one, and moves duplicate copies into a `Pictures/KsriDelete`
folder for review. The best copy of each photo stays exactly where
it is. **Nothing is ever permanently deleted** — there is
deliberately no MediaStore delete/trash call anywhere in this
plugin (the only file removal is the source half of a verified
copy-then-remove move, where the copy in KsriDelete survives);
the user reviews the KsriDelete folder in their gallery app and
deletes from there if they want the space back.

## How the user gets there

Settings → **Clean duplicate images**. The screen explains what will
happen, shows the current move mode (automatic with All-files
access on, or one Android approval dialog with it off), scans with
live progress, then lists duplicate groups with thumbnails — the
keeper marked **Keep**, the copies marked **Move** — and one
button: *Move N duplicates to Delete folder*. Grouping, best-pick
(highest resolution, then largest file, then oldest) and all UI
live in `www/app.js` (`openDupCleaner`); this plugin is only the
native half.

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
- `cancelScan()` → stops the running scan.
- `getThumbnails({ ids })` → `{ thumbnails: { id: dataUri } }`,
  small JPEGs for just the images the results screen shows.
- `moveToDeleteFolder({ ids })` →
  `{ moved: [id], failed: [{ id, reason }], cancelled, mode }`
  where mode is `automatic` or `approval`.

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
- Partial photo access scans only the selected photos (the UI
  says so prominently, with upgrade actions).
- Images only — videos are never scanned or touched.
