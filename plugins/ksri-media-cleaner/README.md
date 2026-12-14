# ksri-media-cleaner — duplicate-image cleaner for Ksri

Scans **all photos on the phone** (MediaStore), perceptual-hashes
each one, and moves duplicate copies into a `Pictures/KsriDelete`
folder for review. The best copy of each photo stays exactly where
it is. **Nothing is ever permanently deleted** — there is
deliberately no delete/trash call anywhere in this plugin; the user
reviews the KsriDelete folder in their gallery app and deletes from
there if they want the space back.

## How the user gets there

Settings → **Clean duplicate images**. The screen explains what will
happen, scans with live progress, then lists duplicate groups with
thumbnails — the keeper marked **Keep**, the copies marked
**Move** — and one button: *Move N duplicates to Delete folder*.
Grouping, best-pick (highest resolution, then largest file, then
oldest) and all UI live in `www/app.js` (`openDupCleaner`); this
plugin is only the native half.

## JS API

- `checkPhotoAccess()` → `{ state, sdk }` where state is
  `granted` / `partial` / `prompt` / `denied`.
- `requestPhotoAccess()` → same shape, after the system dialog.
  Android 13+ asks `READ_MEDIA_IMAGES` (Android 14+ also offers
  partial "Select photos" access because
  `READ_MEDIA_VISUAL_USER_SELECTED` is declared); Android 12 and
  below asks `READ_EXTERNAL_STORAGE`.
- `scanImages()` → streams `scanBatch` events
  (`{ items, scanned, total }`, item = id, name, path, size, width,
  height, dateTaken, dateAdded, hash) and resolves
  `{ total, scanned, skipped, cancelled }`. Images already in
  `Pictures/KsriDelete` are excluded, so re-scanning never
  re-groups copies that were already moved. Images Android cannot
  decode get no hash and are counted as skipped.
- `cancelScan()` → stops the running scan.
- `getThumbnails({ ids })` → `{ thumbnails: { id: dataUri } }`,
  small JPEGs for just the images the results screen shows.
- `moveToDeleteFolder({ ids })` →
  `{ moved: [id], failed: [{ id, reason }], cancelled }`.

## The move and the system dialog

Moving = updating the image's MediaStore `RELATIVE_PATH` to
`Pictures/KsriDelete`. Media Ksri owns moves silently. Media other
apps own needs the user's approval in a system dialog: one batch
dialog on Android 11+ (`MediaStore.createWriteRequest`), per-item
consent on Android 10 (`RecoverableSecurityException`). Android 9
and below cannot move this way, so those ids come back as honest
per-item failures. Every outcome is reported per id.

## Hashing

64-bit dHash: decode small (system thumbnail on Android 10+,
sampled decode below), scale to 9×8 grayscale, one bit per
adjacent-pixel comparison, returned as 16 hex chars. JS groups
hashes within a small Hamming distance (≤6 of 64 bits — resized /
recompressed / re-saved copies land within a few bits; different
photos land far apart).

## Honest limits

- Unproven until it runs on the phone: permission dialog, a real
  gallery scan, the write-approval dialog, actual moves. CI is the
  end-to-end build proof; the Kotlin is compile-checked standalone.
- Cropped or heavily edited copies hash differently and will not
  group. Neither will a copy whose EXIF rotation was baked in
  differently from the original.
- Partial photo access scans only the selected photos (the UI
  says so).
- Images only — videos are never scanned or touched.
