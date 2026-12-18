# Document scanner

Scan paper pages with the camera or import gallery photos, drag the
corners, straighten, enhance (colour / grayscale / B&W), reorder
pages, and produce one multi-page PDF. **Pure code written for Ksri:
no AI/ML model, no OCR, no vendored library, no new permission, no
Firestore rules change.** The PDF holds a photo of each page, so its
text is **not searchable or copyable** — the UI says this plainly.

## Files

| File | What |
| --- | --- |
| `www/doc-scanner.js` | Everything: pure core (edge detection, homography warp, enhance, hand-written PDF 1.4 writer) + full-screen overlay UI. Publishes `openDocScanner` and `docScanner*` handlers on `window`; `window.KsriDocScanner` for tests/coordinator |
| `docs/DOC_SCANNER.md` | This file |

The module loads **before** `app.js` (like `qr-add.js` /
`group-lists.js`) and reads app globals (`esc`, `ic`, `toast`,
`toastError`, `mediaDeniedMessage`) at call time via `window.*`, with
local fallbacks so a missing bridge degrades instead of throwing. It
injects its own `ds-` prefixed styles (`#ksri-doc-scanner-styles`), so
no `styles.css` change is required. It uses existing icons only
(`file-text`, `camera`, `image`, `x`, `check`, `back`, `target`,
`screen`, `flip`, `zap`, `plus`, `send`, `download`, `edit`).

## How it works

1. **Capture** — rear camera via `getUserMedia`
   (`facingMode: ideal environment`, ideal 1920×1440, plain
   `video: true` fallback on `OverconstrainedError`/`NotFoundError`),
   torch button only when the track reports torch capability. Or
   **gallery import** (`accept="image/*"`; `createImageBitmap` with
   `imageOrientation: 'from-image'` for EXIF rotation where the
   WebView supports it, `Image` fallback otherwise). Picking several
   photos at once auto-corners each and adds them straight to the page
   list (each stays editable). Source photos are capped at 2048 px on
   the long edge.
2. **Edge detection** (`detectCorners`) — deterministic heuristic on a
   ≤360 px grayscale frame: 3×3 blur → Sobel magnitude; Otsu split,
   largest bright **and** largest dark connected component → convex
   hull → largest-area inscribed quadrilateral; plus a strong-edge
   hull candidate. Candidates are scored by perimeter edge support
   (fraction of the quad outline sitting on a real gradient) and area,
   and accepted only when convincing (support ≥ 0.35, score ≥ 0.45).
   Otherwise it returns full-frame corners with `found: false` and the
   UI says *"Couldn't find the page edges — drag the four corners…"*.
   Works best with the page flat on a plain background that contrasts
   with the paper; busy backgrounds, same-colour surfaces, shadows and
   glare can fool it — which is why corners are always draggable.
3. **Corners** — four 44 px draggable handles (Pointer Events, touch +
   mouse, pointer capture) over the photo with a live quad outline.
   **Auto-detect** re-runs detection, **Full frame** resets to the
   frame inset, **Rotate** turns the photo 90° (re-detects on the crop
   screen; rotates corners with the photo on the enhance screen).
   Concave/sliver quads are refused with a plain message.
4. **Straighten** (`warpPerspective`) — inverse homography (8×8 solve
   with partial pivoting) + bilinear sampling; samples outside the
   source become white. Output long edge capped at **1600 px**, never
   upscaled past the quad's own size.
5. **Enhance** (`enhanceImageData`) — Colour (contrast + mild
   saturation), Grayscale, or B&W (adaptive local-mean threshold via
   integral image, so uneven lighting still separates ink from paper;
   output is exactly 0/255). Contrast slider −60…80 (pure API accepts
   −100…100). Mode/contrast changes re-enhance cached warped pixels.
6. **Pages** — up to **20 pages**: thumbnails with move ←/→ reorder,
   Edit (corners + enhance), Retake, Delete, editable file name
   (default `Ksri-scan-YYYYMMDD-HHmmss.pdf`). The pages screen
   pre-builds the PDF and shows page count + size, with an honest
   hint when it is over the ~675 KB inline limit (sending then needs
   both phones online for direct transfer).
7. **PDF** (`buildPdf`) — minimal PDF 1.4 written by hand: Catalog,
   Pages, and per page a Page + content stream + JPEG XObject
   (`/DCTDecode`, `/DeviceRGB`/`/DeviceGray`/`/DeviceCMYK` by JPEG
   component count read from the frame header), full-bleed image,
   page box keeping the image aspect with the long edge at A4 length
   (841.89 pt), correct xref table/trailer/`startxref`. Pages are
   JPEG-encoded by canvas at quality 0.82.

Camera tracks stop on capture, cancel, finish, switching to
gallery/crop, page hide (with a Start-camera state on return), and if
the overlay leaves the DOM (600 ms watchdog). Permission denial shows
the existing `mediaDeniedMessage` guidance and keeps gallery import
available in the same screen. Closing with unsent pages asks
Keep scanning / Discard first (own in-overlay confirm, since the app
modal would render under the full-screen overlay).

## Coordinator integration contract

The module never sends or saves anything itself.

```js
// 1. Script tag in www/index.html, before app.js:
<script src="doc-scanner.js"></script>

// 2. Attach-menu entry (app.js) — promise API:
openDocScanner({ chatId: currentChatId }).then(function (result) {
  if (!result) return;                    // user cancelled
  // result = { fileName, mimeType: 'application/pdf',
  //            bytes: Uint8Array, base64, dataUrl,
  //            pageCount, sizeBytes, chatId }
  var chat = getChat(result.chatId);
  var meta = { fileName: result.fileName, fileSize: result.sizeBytes,
               fileType: 'application/pdf', fileKind: 'pdf' };
  if (fitsInline(result.sizeBytes)) {
    sendFileMessage(chat, meta, result.dataUrl, null);
  } else {
    sendBigFile(chat, meta,
      new File([result.bytes], result.fileName,
               { type: 'application/pdf' }));
  }
});
```

- `openDocScanner(options)` / `KsriDocScanner.open(options)` returns a
  promise resolving to the result above on **Send PDF** (label is
  **Done** when no `chatId` is passed), or `null` on cancel/discard.
  It never rejects; build failures toast and keep the scanner open.
  Options: `{ chatId, fileName, onResult }`. Calling it while already
  open returns the same promise. `options.onResult(result)` and, if
  set, `window.KsriDocScannerResult(result)` are also called on
  Send/Done (after the overlay closes, so coordinator UI is visible).
- **Save PDF** button (pages screen): calls
  `window.saveScannedPdf(result)` when the coordinator provides it —
  expected to write `result.base64` to `Documents/Ksri/<fileName>`
  (e.g. via the existing `saveAttachmentBytes` path adapted to a
  `{dataUrl}` message shape) and return/resolve truthy, or `false` on
  failure. Without it, the module falls back to a browser download
  (blob anchor) and says so. Saving does not close the scanner or
  resolve the promise, so the user can still send afterwards.
- Result memory: `bytes` + `base64` + `dataUrl` are three copies of
  the PDF; drop the ones the send path does not need.
- Optional belt-and-braces in `closeModal()` (like `qrStopCamera`):
  `if (window.docScannerStopCamera) docScannerStopCamera();`
  Android Back: if the coordinator routes Back, check
  `KsriDocScanner.isOpen()` and call `docScannerCancel()` (it runs the
  discard confirm when pages exist).
- **Manifest / permissions: none.** `CAMERA` is already declared for
  calls; no plugin, no `package.json` change, no workflow change, no
  rules change. Gallery import uses a file input, not a media
  permission.

## Pure API (Node-testable, no DOM)

```js
const DS = require('./doc-scanner.js');   // or window.KsriDocScanner
DS.detectCorners(gray, w, h)   // gray: w*h bytes, w*h*4 RGBA, or {data,width,height}
                               // -> {corners:[TL,TR,BR,BL], found, confidence,
                               //     method:'segment'|'edges'|'full-frame',
                               //     edgeSupport, areaFraction}
DS.orderCorners(points)        // 4 {x,y}/[x,y] -> [TL,TR,BR,BL] or null
DS.fullFrameCorners(w, h, inset?)
DS.isValidQuad(corners, w, h)
DS.toGrayscale({data,width,height})
DS.computeHomography(src4, dst4) / DS.applyHomography(H, x, y)
DS.outputSizeForCorners(corners, maxEdge=1600)
DS.warpPerspective({data,width,height}, corners, outW, outH)
                               // -> {data:Uint8ClampedArray,width,height}
DS.rotateImageData(img, quarterTurnsCW)
DS.enhanceImageData(img, 'colour'|'gray'|'bw', contrast=-100..100)
                               // new image, input never mutated
DS.jpegSize(bytes)             // -> {width,height,components} or null
DS.buildPdf(pages, pageDims?)  // pages: JPEG bytes/base64/dataUrl or
                               // {jpeg|bytes|dataUrl|base64,width,height,
                               //  pageWidthPt,pageHeightPt};
                               // pageDims: parallel [{width,height,...}]
                               // -> Uint8Array; throws on empty/unknown dims
DS.validatePdf(bytes)          // -> {ok,pageCount,objectCount,errors[]}
DS.pdfPageCount(bytes)
DS.bytesToBase64 / DS.base64ToBytes
DS.makeScanFileName(date?) / DS.sanitizePdfFileName(name)
DS.MAX_PAGES (20) / DS.MAX_OUTPUT_EDGE (1600)
```

## Verified in Node (this build)

80-check script (synthetic data, no DOM): corner ordering
(axis-aligned, rotated, pair form, degenerate rejection); detection
of a rotated white page on a dark textured table with text lines
(found, corners ≤2.8 px off at 240×180), dark-page polarity, RGBA and
object input forms, uniform-frame full-frame fallback, determinism;
warp identity exact, sub-rectangle and trapezoid corner mapping,
out-of-source white, bad-corner throw, output-size cap/no-upscale;
rotate round-trip; enhance colour-0 copy, neutral gray, B&W exactly
0/255 with ink black and paper white on both sides of a lighting
gradient, no input mutation, contrast stretch; base64 round-trip;
PDF with synthetic JPEG bytes (header/EOF, `validatePdf` ok,
3 pages/11 objects, every xref offset independently re-checked to
land on its `N 0 obj`, DeviceGray for 1-component, portrait/landscape
A4-long-edge page boxes, `pageDims` path, base64 page objects,
rejection of zero/empty/unknown-dims, corrupted-xref detection).
Additionally, a 2-page PDF built from **real JPEGs** (PIL-encoded,
portrait + landscape) passes poppler `pdfinfo` (PDF 1.4, 2 pages) and
renders both pages via `pdftoppm`.

## Honest limitations

- **No OCR.** PDF pages are photos; text cannot be searched, copied,
  or read by screen readers. File size is photo-sized (a 1600 px
  colour page is typically a few hundred KB), so multi-page colour
  scans will usually exceed the inline limit and need direct
  transfer (both phones online) — B&W pages are much smaller.
- Edge detection is a heuristic, not a model: busy/patterned
  backgrounds, paper the same colour as the surface, strong shadows,
  glare, curled pages, and pages filling the whole frame (no visible
  outline) can produce wrong corners or the full-frame fallback.
  Dragging corners is the intended fix; the copy says so.
- Straightening is a flat homography: it cannot un-curl a bent page
  or remove shadows/fingers. B&W thresholding can eat faint pencil,
  light stamps, and photos/halftones — Colour/Grayscale keep them.
- EXIF rotation on gallery import depends on WebView
  `createImageBitmap` support; the fallback may show a sideways photo
  (Rotate fixes it). Camera capture resolution is whatever
  `getUserMedia` negotiates (ideal 1920×1440 requested).
- The 20-page cap and 1600 px output cap are deliberate memory/size
  guards for mid-range phones; very small print may be soft at
  1600 px. Pages live in memory only — closing/discarding loses them;
  nothing is persisted or uploaded by this module.
- WebView behaviour still needs on-phone proof (checklist below):
  rear-camera choice, torch, pointer-drag feel, canvas JPEG encode of
  a 1600 px page, and the coordinator's send/save paths.

## Phone test checklist

1. Attach menu → Scan document: source screen shows the no-AI/no-OCR
   limits copy; Take photo prompts for camera permission (first time)
   and shows the rear camera with the guide frame.
2. Scan a printed page on a dark table: corners land on the paper
   (or the honest couldn't-find-edges note appears); drag each corner;
   Auto-detect / Full frame / Rotate behave; Use page shows a
   straightened preview.
3. Switch Colour → Grayscale → B&W and move Contrast: preview updates,
   B&W text stays readable under a shadow across the page.
4. Add page (camera and gallery, incl. picking 3 photos at once);
   reorder with ←/→, Edit one, Retake one, Delete one; file name
   editable; size line appears, with the direct-transfer hint when
   over the inline limit.
5. Send PDF in a 1:1 chat: small scan arrives inline and opens as a
   PDF on the other phone; large multi-page scan goes direct with
   both phones online. Save PDF lands in `Documents/Ksri` and opens
   in the phone's PDF viewer; pages in order, none rotated wrongly.
6. Deny camera permission: guidance + gallery import still works.
   Cancel with pages scanned: Keep/Discard confirm. Background the
   app mid-camera: camera light off; return shows Start camera.
7. Scan on a busy bedsheet and white paper on a white table: wrong or
   fallback corners are recoverable by dragging; no crash, no stuck
   camera afterwards.
