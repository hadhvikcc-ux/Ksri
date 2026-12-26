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
