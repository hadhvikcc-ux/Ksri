# Stickers from your photos + photo markup

## Stickers

- **Make**: sticker button in the composer → *From photo* / *Camera*, or
  *Make sticker* on a photo preview / message menu. Square (rounded
  corners) or circle crop with transparent corners, optional white
  border, zoom + drag to position.
- **Erase plain background** is a simple flood fill from the edges —
  not AI background removal (on-device AI stays removed). It works
  best on a plain, even background, is previewed live on a chequered
  (transparent) backdrop, warns when it removes almost everything or
  almost nothing, and *Undo erase* restores the photo untouched.
- **Size**: stickers are 256px, WebP where the canvas supports it
  else PNG, hard-capped at 100,000 characters (about 98 KB); the
  encoder steps quality/size down (192/160/128px) rather than ever
  sending a big sticker. That is far inside the ~900k inline photo
  budget, so stickers always travel inline in Firestore — no P2P,
  no Storage, no rules change (message creation has no field list).
- **Message shape**: `type: 'image'`, `dataUrl`, plus `sticker: true`,
  text `Sticker`. New builds render it bare (transparent, no caption
  box, no Save row); old builds ignore the flag and render a photo
  captioned "Sticker" — graceful, never broken. Stickers are not
  auto-saved to Documents/Ksri and do not appear in the chat Photos
  gallery. The flag survives chat backup/restore.
- **Packs**: stored only on this phone (`ksri_stickers_v1`
  localStorage). Limits, stated in the UI: 10 packs, 30 stickers a
  pack, about 1.5M characters (~1.5 MB) total; the picker shows the
  current count and approximate KB. Recent tab, pack tabs, Manage
  mode (or long-press) to delete, pack manager to create/rename/
  delete packs.
- **Export/import**: a pack exports as one JSON file (data URLs)
  through the share sheet (native) or a download (web); importing
  validates every sticker (image data URL, size cap, caps, dedupe)
  and reports added/skipped. Anyone with the file can import it —
  treat it like a photo.
- **Sending** goes through the central send guard: blocked DM,
  only-admins group (non-admin) and restored read-only chats refuse
  with the usual honest message. Drafts and reply state behave as
  for other sends (reply is carried, draft text is left alone).

## Photo markup

- Offered on a staged photo: *Markup* in the photo preview
  (gallery/camera attach) and per-photo *Markup* buttons in the
  share-to-Ksri staged bar. Cancel keeps the original staged image
  (and caption/draft) untouched; Done replaces it.
- Tools: draw (8 colours, 4 brush sizes), text overlay (typed text,
  tap to place, 4 sizes, same colours), crop (Original/Square/4:3/
  3:4/16:9/9:16 presets plus free drag crop with Apply), Undo (30
  steps, including after Reset), Reset.
- Markup works on a copy up to 1280px — the same size the photo
  path sends. A larger original (e.g. shared from another app) is
  downscaled for markup and the UI says the sent copy will be
  smaller than the original. Output is JPEG stepped down in
  quality/scale to fit the existing ~900k inline budget; if it
  still cannot fit, markup refuses and the original stays staged.
  Transparency flattens to white. Photos have no P2P route in Ksri
  (they are compressed inline), so markup does not change routing.

## Phone proof still needed

- Make a sticker from a real photo (square + circle + border),
  erase a plain background and undo it; check the preview matches
  what the other phone receives (size, transparency, appearance).
- Send a sticker in a DM, a group, an only-admins group as a
  member (must refuse), and to a blocked person (must refuse).
- Markup a gallery photo and a share-to-Ksri photo: draw, text,
  preset + free crop, undo, reset, cancel (original unchanged).
- Export a pack, import it back (and on the second phone).
