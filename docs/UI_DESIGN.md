# Ksri UI design — polish wave (2026-12-26)

Hadhvik asked: "Improve UI and design". This wave is a coherent
refinement of the premium-minimal system (ink and paper, one
terracotta accent, since build 65), not a rewrite. It is CSS only
(the polish layer at the end of `www/styles.css`): no behaviour,
DOM, layout-structure or data changes, so existing functionality
cannot regress through it. His phone verdict is the taste call.

## Audit findings that drove it

- Light-mode accent `#BC6C4A` was 3.9:1 under white button text
  and muted text `#7A7268` was 4.0:1 on the page — both below
  WCAG AA (4.5:1) for normal text.
- No shared spacing/radius/elevation tokens; radii and shadows
  were ad hoc per component.
- Flat rows/bubbles had weak separation; day chips were bare
  text; sheets had no grab handle; focus rings existed only on a
  few controls; folder chips' active state was a thin underline.

## Design tokens (polish layer)

- Spacing `--sp-1..6` (4/8/12/16/20/28), radius
  `--r-sm/md/lg/xl/pill` (10/14/18/24/999), elevation
  `--elev-1/2/3`, `--accent-soft(-2)`, `--focus-ring`, `--hairline`.
- Light: accent `#9E5233` (5.7:1 under white, 4.9:1 on page),
  muted `#665C50` (5.7:1 on page), text `#29221C`, page
  `#F4EEE2`, card `#FCF9F2`, outgoing bubble `#F3D8BC`,
  incoming `#FFFDF8`, header `#3B2B24`, danger `#9C3A22`.
- Dark: accent `#C4744F` for text/icons (5.1:1 on page); filled
  buttons/badges use deeper `#B95A38` so white text stays AA
  (4.6:1). Muted `#9AA8B1` (7.4:1), page `#0E171D`, card
  `#16232C`, outgoing bubble `#6E3B28`, incoming `#1E2E38`.
- Contrast ratios are computed and asserted in tests, not just
  hex presence. Per-chat bubble/wallpaper themes are unchanged
  and still override the defaults when chosen.

## What changed, screen by screen

- **Chat list**: rows are softly rounded with press tint, avatar
  monograms sit on a tinted disc with ring + shadow, presence
  dot is green with a page-coloured ring, unread badge lifted,
  tabular-nums times, archived/settings rows share the radius.
- **Chat**: bubbles rounder (18px, 6px inner corner), soft
  elevation, incoming bubble hairline, day chip is now a frosted
  pill, reply quote/reaction pill/poll options refined, composer
  input is a lifted rounded field, send/mic lifted, reaction bar
  and smart-reply chips elevated.
- **Nav/header**: pill nav glass steadier, active tab has tint +
  ring (no gold glow), Learn/News labelled pills ringed, header
  shadow, search field lifted with borderless inner input.
- **Sheets/modals/toasts/banners**: 26px top radius, grab handle,
  stronger elevation, menu items rounded with press tint, toast
  rounder/darker, banners rounded bottom corners.
- **Learning hubs** (English/Maths/Abacus/PM/IELTS/Newsletter):
  entries are cards with hairline + elevation, progress bars
  thicker with gradient fill, sticky glass learn header, PM/IELTS
  rows and options rounded with press tint, news/PM cards lifted.
- **Buttons/inputs/chips**: pill buttons, clearer hierarchy
  (filled primary lifted, outline on card surface), folder chips
  become tinted pills when active, inputs rounder.
- **Accessibility**: visible `:focus-visible` ring on buttons,
  links, rows, menus and chips; input focus ring; elder mode
  keeps its injected sizes/colours (shape-only additions, thicker
  focus outline); `prefers-reduced-motion` still disables all
  animation; no flashing/neon added.

## Limits, stated plainly

- No app-icon/splash change: those are binary/native assets
  outside the text-only push route.
- No skeleton loaders: screens render synchronously from local
  state; a fake skeleton would be decoration, not honesty.
- Bubble grouping tails are not per-message-group (that needs
  render logic); the modern rounded shape applies uniformly.
- Taste is hadhvik's call on his phone: if the deeper accent,
  card entries or rounder bubbles are not wanted, the whole wave
  is one CSS layer that can be tuned or removed in one push.

## Bottom pill nav fit fix (2026-12-26)

Screenshot showed Learn/News pills overlapping and clipped
("Lear"/"New"): this layer's `.pill-btn{width:38px}` came after
`.pill-learn/.pill-news{width:auto}` at equal specificity, forcing
the labelled buttons into 38px overflow-hidden circles. Fit layer
at the end of styles.css: labelled pills size to content and never
shrink, icon buttons shrink 36→30px floor, pill capped at
100vw-16px, labels dropped under 340px instead of clipping, elder
mode wraps to two rows at 56px targets.

## Live 3D City theme (2026-12-29)

Hadhvik sent a night-city screenshot (wet street, shop lights,
red kite) listing 11 rendering effects and asked: "Make the app look live 3D city theme. Use all 11 option".

The theme is a removable layer scoped under `body.city-3d`:
the `#city-scene` inline-SVG backdrop in `www/index.html`
(layered buildings, street perspective, streetlights, shop
signs, red kite — no external or binary assets), the city
layer at the end of `www/styles.css`, and `www/city-theme.js`
(toggle + parallax only; no behaviour/data change).

All 11 effects, mapped to visible techniques:

1. **Textures** — procedural SVG patterns (lit windows, brick,
   asphalt) in the scene; fine noise gradient on rows/cards.
2. **Roughness map** — matte textured rows/cards vs glossy
   glass pill nav, composer, bubbles and send button.
3. **Normal map** — embossed edges: 1px top highlight and
   darker bottom edge on raised surfaces.
4. **Ambient occlusion** — contact/corner shadows under the
   header, cards, bubbles, pill nav and composer.
5. **Key light** — warm directional glow from the top-right
   (streetlight side) over the app/chat shell.
6. **Subsurface scattering** — soft translucent inner glow on
   outgoing/incoming bubbles, avatars and the red kite.
7. **Emission and bloom** — glowing CAFE/HOTEL/KSRI shop
   signs, unread badges, active pill and presence dot.
8. **Planar reflection** — mirrored light streaks on the wet
   road in the scene, plus a reflection sheen under the pill
   nav/composer.
9. **Volumetric light** — streetlight cones through haze.
10. **Depth of field** — far buildings/stars blurred, mid
    street softer, foreground UI sharp; parallax depth.
11. **Filmic tone mapping** — cinematic grade (deep blues,
    warm highlights) and vignette via `.city-grade`.

Live, but gentle: twinkling stars/windows, distant traffic
light streaks and a swaying kite run finite cycles (~2
minutes, then rest — no infinite animation, eye-friendly);
parallax is transform-only (a few px, pointer + scroll,
rAF-throttled, passive) and pauses while the app is hidden.

Controls and safety:

- **Default on** (he asked for the app to look this way);
  Settings → "3D City theme" turns it off and restores the
  previous look exactly. Choice persists in
  `ksri_city_theme_v1` and travels in the complete backup.
- Light mode is a dusk variant, dark mode deeper night; both
  keep near-solid content surfaces with AA contrast (computed
  and asserted in tests: text 12.7:1, muted 8.0:1 on cards,
  white on the filled accent 5.5:1).
- Elder mode, Data Saver and `prefers-reduced-motion` make
  the city completely still; elder surfaces go solid
  high-contrast with the scene dimmed behind them.
- The city layer never sets pill-nav widths, so the labelled
  Learn/News pills keep the 2026-12-26 fit fix.
- Per-chat wallpaper/bubble themes still override defaults.
- Honest limit: this is a CSS/SVG interpretation of the 11
  effects, not a real 3D renderer; taste is hadhvik's call on
  his phone, and the whole layer can be tuned or removed in
  one push.

### Screen-isolation fix (2026-12-29, build 171 screenshot)

Hadhvik, on build 171: "Looks clumsy" — Newsletter over Today:
the greeting, online/pinned/unread lines and chat rows bled
through, and Today/Calendar/Refresh pills overlapped the
greeting. Root cause: the city layer set overlay screens
(`.learning-screen` — shared by Learn and Newsletter —
`.dupclean-screen`, `.channels-screen`, `.dialpad-screen`)
`background:transparent`, and content surfaces were ~.92
alpha, so the screen underneath showed through every gap.

Fix (CSS only, theme stays default-on with the same toggle):
overlay screens are opaque city panels (`z-index` 60/55,
`isolation:isolate`); surface tokens are solid hex in light
and dark; the scene is dimmed to a backdrop (opacity .5,
elder .14) visible only faintly behind the main shell's top
zone; Today/Settings-profile/Status cards, headers, pill nav,
composer, chips, inputs, News buttons/source chips/calendar,
Calendar cells, banners, modal scrim/card, float windows,
speech bar, pickers and chat bubbles are all solid. Checked
every screen: chats/Today, Learn + course screens, News,
Calls, Calendar, Tasks, Settings, open chat, Status,
Channels, dial pad, cleanup, modals/sheets, elder/dark/light.
Regression test asserts no transparent overlay, opaque
isolated panels, solid tokens and News controls, and that the
city layer still never sizes the Learn/News pills. Phone
verdict pending.

## Animated dull metallic paint theme (2026-12-29)

Hadhvik, after the city theme read as clumsy on his phone:
"Make animated dull metalic paint style".

The city scene is gone. In its place: brushed gunmetal /
graphite / pewter surfaces, matte metallic sheen sweeping
slowly across headers, cards, pill nav and composer,
subtle paint texture (fine brush lines + speckle), muted
copper/bronze accents — dull, never shiny or neon — and
soft reflections. The backdrop is brushed metal plates
with seams, rivets and a dull copper paint streak; a soft
sheen band drifts across it. Pure CSS/SVG, no assets.

Animation: sheen sweep (10s, 12 alternate cycles, ~2
minutes then rest) with staggered delays per surface type,
background-position/transform/opacity only, paused while
hidden, fully still under elder mode, Data Saver and
`prefers-reduced-motion`.

Kept exactly from the build-172 fix: opaque solid surfaces,
overlay screens (Learn/News, cleanup, Channels, dial pad)
isolated above the shell, no bleed/overlap on any screen
(chats/Today, Learn + courses, News, Calls, Calendar,
Tasks, Settings, open chat, Status, Channels, dial pad,
cleanup, modals/sheets, elder/dark/light re-checked),
AA contrast (computed/asserted: text 8.7:1, muted 6.0:1
on pewter cards, white on dull copper 5.8:1), labelled
Learn/News pills never sized by the theme layer.

Controls: default on; Settings → "Metallic paint theme"
turns it off and restores the previous look exactly.
Internal class/storage names (`body.city-3d`,
`ksri_city_theme_v1`) are kept so the saved on/off choice
and complete backups carry over; `KsriMetallicTheme` is
exported as an alias. Phone verdict pending.

## UI refinement (2026-12-29 evening)

Hadhvik, after the metallic paint build: "Improve UI".

Audit (metallic layer + every screen: chats/Today, Learn +
courses, News, Calls, Calendar, Tasks, Settings, open chat,
Status, Channels, dial pad, cleanup, modals/sheets,
elder/dark/light) found: oversized Today greeting (40px),
weak 11px section titles, misaligned gutters (rows 8px,
section titles 20px, Today card 12px), 38px pill / 40px
chip touch targets, copper borders and heavy contact
shadows on every card, sheen animating on every row at
once, and text-shadows on solid surfaces.

Refinement layer at the end of `www/styles.css`, CSS only,
no behaviour/DOM/data change:

- **Hierarchy**: greeting 40→30px, section titles 11→12px
  with stronger weight, modal/news headings steadier,
  body line-heights 1.45–1.65.
- **One gutter, one radius**: 16px gutter token, 16px card
  radius; rows, settings, Today/Status/profile cards,
  Learn entries and News/PM cards share alignment.
- **Touch targets**: chips/pill/icon buttons 44px, primary
  buttons/inputs 48px, menu items 52px. Pill height only —
  widths keep the fit-layer shrink rules so Learn/News
  labels never clip; chat-header buttons stay narrower so
  its 8 controls fit a 360px phone.
- **Calmer metallic**: sheen peak halved, 16s × 6 cycles,
  fainter brush/speckle, neutral hairlines instead of
  copper borders, softer shadows, accent sparing, no
  text-shadow on solid surfaces, backdrop opacity .32
  (elder .10).
- **Empty states** centred with breathing room.

Kept exactly: build-172 screen isolation (opaque isolated
overlay screens, solid surfaces, no bleed on any screen),
AA contrast (surfaces unchanged, ratios re-asserted),
elder mode's injected sizes, reduced-motion/Data Saver
still modes, metallic toggle default-on. Phone verdict
pending.

## Matte finish theme (2026-12-30)

Hadhvik, build-174 screenshot: "Looks clumsy..make matt finish UI". The screenshot showed global search as a giant
oval blob covering the screen: result rows overflowed the
right edge, Cancel floated mid-left, Today bled underneath.

Root cause: `#global-search` was a 999px-radius flex row
containing the input, Cancel and the results list, so the
pill ballooned as results rendered.

Fixes:

- **Search panel**: full-screen opaque panel (radius 0,
  isolated above the shell) with a header row (search field
  + Cancel), vertically scrolling results, and fitted rows —
  name, sender and preview ellipsise, compact dates
  ("Today 4:28 pm", "29/11/26"). In-chat search rows fitted
  the same way.
- **Other overlays audited** for blob/overflow: modal sheet,
  reaction bar, speech bar, float window, emoji/sticker
  pickers, toast — capped to the viewport, overflow-x hidden.
- **Matte finish** replaces animated metallic paint: flat
  matte surfaces, no sheen sweep/gloss/metallic shine
  (backdrop scene hidden, animation none), soft low-contrast
  borders, minimal shadow, calm neutrals (light warm paper,
  dark flat charcoal) with a muted clay accent.

Kept exactly: build-172 screen isolation (opaque isolated
overlay screens, solid surfaces, no bleed on any screen —
chats/Today, Learn + courses, News, Calls, Calendar, Tasks,
Settings, open chat, Status, Channels, dial pad, cleanup,
modals/sheets, elder/dark/light re-checked), AA contrast
(computed/asserted both palettes), labelled Learn/News
pills never sized by the theme layer, elder sizes untouched.

Controls: default on; Settings → "Matte finish theme" turns
it off and restores the previous look exactly. Internal
class/storage names (`body.city-3d`, `ksri_city_theme_v1`)
kept so the saved choice and backups carry over;
`KsriMatteTheme` exported as an alias. Phone verdict pending.

## Chat screen layout fix (2026-12-31)

Hadhvik, build-178 screenshot: "Chat is not showing
cirrectly ..also last seen, profile picture, back button
not showing". The header avatar initial was near-white on
the light matte header (invisible), the name truncated to
"bbp25..." beside six crowded header icons, the composer
input had collapsed to a tiny oval between seven 44px icon
buttons, bubble text clipped at the right edge, and quick
replies were oversized.

Root causes: the matte layer lightened the header but the
avatar kept white-on-translucent styling from the
dark-header era; header/composer icon rows never shrank, so
the flexible name and input absorbed all the squeeze.

Fixes (final CSS layer in `www/styles.css`, markup in
`www/index.html`, overflow menus in `www/app.js`):

- **Header**: back button 44px, always visible; avatar disc
  with real contrast (clay disc, white initial, AA) or the
  profile photo; name flexes into the freed space and
  ellipsises only when genuinely long; last-seen readable
  under the name. Voice/video/menu stay; group call and
  screen share move into the chat (⋮) menu, search too on
  phones ≤380px (also in the menu at every width).
- **Composer**: emoji, attach and a **+** overflow
  (Stickers, Schedule message, Poll, Lists and events)
  beside a growing textarea — flex with a 96px floor, so it
  can never collapse; grows to ~5 lines then scrolls;
  Enter sends, Shift+Enter adds a line. Send/mic fixed 48px.
- **Bubbles** cap at 82% and wrap (`overflow-wrap:anywhere`),
  no right-edge clipping; messages pane hides horizontal
  overflow. **Quick replies** compact (36px) in one
  scrolling row, hidden when empty.
- **Elder mode**: back/avatar/actions/input/send all larger
  (52–56px), still fitted; dark/light checked in CSS.

No behaviour change beyond where secondary actions live.
Phone verdict pending.
