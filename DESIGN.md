---
name: Yessie's Bodywork
description: Dark, high-end recovery-studio presence for a solo bodywork practice — booking, AI text line, and owner console in one.
colors:
  spruce-night: "rgb(14 27 20)"
  porcelain-mint: "rgb(238 246 241)"
  spring-mint: "rgb(74 222 168)"
  ink-forest: "rgb(7 20 13)"
  moss-panel: "rgb(21 38 29 / 0.66)"
  popover-moss: "rgb(24 42 32)"
  terracotta: "rgb(202 82 60)"
  veil-border: "rgb(255 255 255 / 0.12)"
  veil-muted-text: "rgb(255 255 255 / 0.68)"
  spruce-deep: "rgb(13 24 18)"
  frost-charcoal: "rgb(22 21 19)"
  glow-sienna: "rgb(120 78 44)"
  glow-olive: "rgb(96 84 52)"
  glow-ember: "rgb(150 94 54)"
  selection-amber: "rgb(196 129 79)"
  wash-emerald: "rgb(38 122 84)"
  wash-pine: "rgb(30 104 72)"
  wash-jade: "rgb(44 130 92)"
typography:
  display:
    fontFamily: "'Cormorant Garamond', serif"
    fontWeight: 500
    lineHeight: 1.1
  display-hero:
    fontFamily: "'Cormorant Garamond', serif"
    fontSize: "44px"
    fontWeight: 500
    lineHeight: 1.05
  lead:
    fontFamily: "'Helvetica Neue', Helvetica, Arial, ui-sans-serif, system-ui, sans-serif"
    fontSize: "17px"
    fontWeight: 400
    lineHeight: 1.55
  body:
    fontFamily: "'Helvetica Neue', Helvetica, Arial, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
  body-relaxed:
    fontFamily: "'Helvetica Neue', Helvetica, Arial, ui-sans-serif, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.6
  body-sm:
    fontFamily: "'Helvetica Neue', Helvetica, Arial, ui-sans-serif, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.5
  caption:
    fontFamily: "'Helvetica Neue', Helvetica, Arial, ui-sans-serif, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: 1.4
  eyebrow:
    fontFamily: "'Helvetica Neue', Helvetica, Arial, ui-sans-serif, system-ui, sans-serif"
    fontSize: "11px"
    fontWeight: 400
    letterSpacing: "0.35em"
  microlabel:
    fontFamily: "'Helvetica Neue', Helvetica, Arial, ui-sans-serif, system-ui, sans-serif"
    fontSize: "11px"
    fontWeight: 400
    letterSpacing: "0.16em"
rounded:
  sm: "8px"
  md: "10px"
  lg: "12px"
  xl: "1rem"
  pill: "9999px"
spacing:
  gutter-mobile: "16px"
  gutter-tablet: "24px"
  gutter-desktop: "32px"
  container-max: "1280px"
components:
  button-primary:
    backgroundColor: "{colors.spring-mint}"
    textColor: "{colors.ink-forest}"
    rounded: "{rounded.pill}"
    height: "36px"
    padding: "8px 20px"
  button-secondary:
    backgroundColor: "rgb(255 255 255 / 0.08)"
    textColor: "rgb(255 255 255 / 0.85)"
    rounded: "{rounded.pill}"
    height: "36px"
    padding: "8px 20px"
  card:
    backgroundColor: "{colors.moss-panel}"
    textColor: "{colors.porcelain-mint}"
    rounded: "{rounded.xl}"
  input:
    backgroundColor: "rgb(255 255 255 / 0.16)"
    textColor: "{colors.porcelain-mint}"
    rounded: "{rounded.md}"
---

# Design System: Yessie's Bodywork

## Overview
**Creative North Star: "The Night Studio"**

The site feels like stepping into a dim, warm recovery studio after hours: deep spruce-green darkness, low amber light washing the edges, one clear mint-green point of action glowing in the room. It is dark-only by design — calm, premium, and unhurried, closer to a high-end spa than a salon-software template. Content sits on frosted moss-glass panels floating over fixed ambient radial glows (warm sienna and olive), so every page shares the same quiet depth without hard shadows.

The brand rejects: light themes, clinical white dashboards, loud gradients on text, and generic SaaS blue. (North Star name inferred from the owner-approved "green and black, high-end recovery" direction; the token values below are extracted from code and are exact.)

**Key Characteristics:**
- Dark-only spruce ground with warm ambient radial glows behind every page
- One accent: spring mint, reserved for the primary action and live indicators
- Frosted translucent panels instead of opaque cards or drop shadows
- Serif display (Cormorant Garamond) against quiet sans body text
- Pill-shaped controls everywhere; wide-tracked uppercase micro-labels

## Colors
A two-tone world — deep green darkness and pale mint light — warmed by ambient earth glows and punctuated by a single living accent.
### Primary
- **Spring Mint** (rgb(74 222 168)): the only saturated accent; primary buttons, focus rings (at 45% alpha), live/selected states, chart series 1.
- **Ink Forest** (rgb(7 20 13)): text on mint; the darkest value in the system.
### Neutral
- **Spruce Night** (rgb(14 27 20)): the page ground; also the html background so overscroll stays dark.
- **Porcelain Mint** (rgb(238 246 241)): foreground text on dark surfaces.
- **Moss Panel** (rgb(21 38 29 / 0.66)): translucent card surface over the ambient glows.
- **Popover Moss** (rgb(24 42 32)): opaque popover/menu surface.
- **White veils** (white at 6–16% alpha for surfaces, 64–68% for text): secondary/hover surfaces (8%), muted text (68%), micro-labels (64%), borders (12%), inputs (16%). Text veils never drop below 64% — that is the WCAG AA floor over the darkest ground.
### Tertiary
- **Terracotta** (rgb(202 82 60)): destructive actions only, with warm off-white text (rgb(255 245 242)).
### Ambient & Wash
- **Glow Sienna / Olive / Ember** (rgb(120 78 44), rgb(96 84 52), rgb(150 94 54)): the fixed radial washes behind every page (body::before), always at low alpha (0.10–0.22).
- **Wash Emerald / Pine / Jade** (rgb(38 122 84), rgb(30 104 72), rgb(44 130 92)): green radial tints laid over photography (landing panels, studio imagery), at 0.35–0.5 alpha, fading into Spruce Deep (rgb(13 24 18)).
- **Frost Charcoal** (rgb(22 21 19)): the base of frosted bars at 0.6 alpha with 12px blur.
- **Selection Amber** (rgb(196 129 79)): text selection only, at 0.4 alpha.
### Named Rules
**The One Light Rule.** Spring mint is the only saturated color on any screen; everything else is a veil of white or a shade of green. If two things glow, neither is the primary action.
**The Warm Dark Rule.** Darkness here is warm: ambient sienna/olive radial washes (body::before) sit behind every page, and text selection is warm amber (rgb(196 129 79 / 0.4)) — never neutral gray-black.

## Typography
**Display Font:** Cormorant Garamond (serif), applied inline on public-page headings and brand marks; elegant, light-weight, editorial.
**Body Font:** Helvetica Neue stack (--font-sans); Inter is loaded and acceptable in that stack. Quiet, neutral, never competes with the serif.
### Hierarchy
The ramp is fixed: 11 (micro/eyebrow), 12 (caption), 13 (body-sm), 14 (text-sm), 15 (body-relaxed), 16 (base), 17 (lead), then the named Tailwind stops (18/20/24/30/36/48) and the 44px hero. No other pixel values.
- **Display Hero** (Cormorant Garamond 500, 44px, 1.05): public page heroes.
- **Display** (Cormorant Garamond 400–600, ~2.25–3rem, tight leading): public section headings.
- **Headline** (sans 600, text-4xl/5xl, tracking-tight): page titles like the account greeting.
- **Title** (sans 500–600, text-lg–xl): card titles, dialog titles.
- **Lead** (sans 400, 17px/1.55): opening paragraphs under heroes.
- **Body** (sans 400, 1rem/1.5): default copy; **Body Relaxed** (15px/1.6) for reading-heavy public copy; **Body Small** (13px/1.5) for dense secondary copy; **Caption** (12px/1.4) for fine print.
- **Eyebrow** (11px, 0.35em tracking, uppercase, white/64%): short uppercase section markers — never as a standalone block directly above a heading (meta lines sit below or beside their heading).
- **Label/Micro** (11px, 0.16em tracking, uppercase, white/64%): metadata, status chips.

## Layout
Single centered container (max 1280px) with responsive gutters: 16px mobile, 24px ≥640px, 32px ≥1024px. Public pages are full-bleed scenes; key screens use `.h-screen-dynamic` (100dvh with 100vh fallback) so they end exactly at the visible viewport on phones. Long mobile flows (booking wizard, intake form) pin their primary action in a fixed frosted bottom bar with safe-area padding and a spacer (h-28) so content scrolls clear. Admin surfaces use the shadcn sidebar shell over the same dark ground.

## Elevation & Depth
Depth comes from translucency and light, not shadow stacks: frosted panels (`.frost`: rgb(22 21 19 / 0.6) + 12px backdrop-blur) float over the fixed ambient glows; cards are translucent moss. **Shadow Vocabulary:** the only decorative shadow is the primary button's hover halo `0 4px 24px rgba(255,255,255,0.12)`; sonner toasts and popovers keep library defaults.
**The Glass Over Glow Rule.** To elevate something, make it glassier (more blur, lighter veil) — never add a gray drop shadow.

## Shapes
Soft and rounded throughout: cards and panels at 1rem (--radius); inputs ~10px; every button, chip, badge, and avatar is a full pill (rounded-full). Borders are 1px white veils (12%), stepping to 16% on inputs. No sharp corners anywhere in the product.

## Components
- **Primary Button** — the one lit control on screen: spring-mint pill, ink-forest text, h-9 px-5, hovers to white with the halo shadow; focus-visible ring in mint at 45%; disabled at 50% opacity.
- **Secondary/Ghost Buttons** — white-veil pills (8% fill or border-only) with white/85% text; hover deepens the veil to ~12%.
- **Cards** — translucent moss panels, 1rem radius, 1px veil border, porcelain text; headers may carry an eyebrow.
- **Inputs** — white/16% fill, ~10px radius, porcelain text, placeholder white/55%; focus ring mint.
- **Navigation** — frosted bars (.frost) with pill links; the public nav carries the text-to-book banner (sms: link) above it.
- **Chips/Badges** — pill, micro-label typography, veil fills; status colors only via mint (positive/live) or terracotta (destructive).
- **Signature: the Text-to-Book banner** — a slim mint-tinted strip on every public page ("Text (832) …") that is one tap into the SMS thread; it is brand behavior, not decoration.

## Do's and Don'ts
### Do:
- **Do** keep spring mint rgb(74 222 168) for exactly one primary action per view.
- **Do** put new surfaces on moss-panel translucency with a 12% white border and 1rem radius.
- **Do** use Cormorant Garamond for public-facing display headings and keep admin headings sans.
- **Do** keep every interactive control a pill (rounded-full) at ≥36px height.
- **Do** pin the primary action in a fixed frosted bottom bar on long mobile flows.
### Don't:
- **Don't** introduce light backgrounds, gray drop shadows, or a second accent hue.
- **Don't** set body text below 12px or functional/label text below 11px, or drop any text veil under 64% white.
- **Don't** place a tracked-uppercase kicker as its own block directly above a heading — fold the information into the heading, the lead sentence, or a meta line below it.
- **Don't** use left accent borders (border-l) as emphasis — use a veil tint or a leading icon instead.
- **Don't** hardcode prices, availability, or the texting number in the UI — they come from the server (booking.info).
