# Design spec — One Shotted Org

Owner of design decisions: the orchestrator (Claude Opus 5.5). Builders implement this spec; deviations need a reason.

## Concept

A showcase, not a document. The builds are the hero; the prompt is the signature. Dark-first, quiet, precise — like a well-made product changelog or a design studio's work index. Motion is short, physical and purposeful.

## Tokens

```
Dark (default when prefers-color-scheme: dark, and the designed showcase)
--bg        #0b0b0c
--surface   #141416
--surface-2 #1b1b1e
--line      rgba(255,255,255,.08)
--line-2    rgba(255,255,255,.16)
--text      #ededee
--muted     #9a9aa2
--faint     #6b6b73
--accent    #ff6a3d   (one shot = muzzle flash; used sparingly: caret, orchestrator pill, primary button, focus ring, hover hairline)
--accent-ink #140804

Light
--bg #fafaf9  --surface #ffffff  --surface-2 #f2f2f0  --line rgba(0,0,0,.08)  --line-2 rgba(0,0,0,.16)
--text #111113  --muted #5d5d66  --faint #8b8b93  --accent #e8521f  --accent-ink #ffffff
```
All text pairs meet WCAG AA. No gradients except a single very subtle radial glow behind the hero (accent at ~6% alpha), no glassmorphism, no emoji.

Type: Geist (400/500/600/700) + Geist Mono (400/500) from Google Fonts, `display=swap`, system fallbacks.
- Display h1 (home): clamp(2.6rem, 7vw, 5.25rem), weight 600, letter-spacing -0.045em, line-height 0.95.
- h1 (detail): clamp(2rem, 5vw, 3.5rem), 600, -0.035em.
- Body 16–17px / 1.6. Meta and numbers in Geist Mono 12–13px, uppercase only for tiny section labels (letter-spacing .08em).

Radii: 14px cards and screenshots, 999px pills, 10px buttons. Container max 1200px, gutters 20px mobile / 32px desktop.

## Home

1. **Top bar** (sticky, 56px, bg with 80% opacity + backdrop blur 12px only once scrolled; hairline bottom): left mark — a small accent dot + "oneshotted" in Geist Mono 500; right links "About" (→ #about) and "GitHub ↗".
2. **Hero**: h1 "Software, one prompt at a time." Under it the tagline + intro in --muted (max 52ch). Then a **prompt line**: a bordered surface pill styled like a terminal input — `›` in accent, then a typewriter that types the first ~90 chars of each project's prompt 1, pauses, deletes, cycles (newest first). Blinking accent caret. With reduced motion or no JS: shows the newest excerpt statically. Then a **stats row** in mono: `2 projects · 4 h 19 min total build time · 3 models`.
3. **Work grid** (section label "PROJECTS" in mono): 
   - ≥ 720px: grid, 2 columns (3 at ≥ 1180px), gap 20px. Card = surface, 1px --line border, radius 14, overflow hidden. Top: screenshot 16:10 (object-fit cover, top-aligned). Body padding 16/18: mono meta row `#002 · 3 h 55 min` (left) + date (right, faint); title 18px/600; summary 14.5px --muted clamped to 2 lines.
     - Hover/focus: card lifts translateY(-4px), border → --line-2, screenshot scales 1.035; a **prompt overlay** slides up over the bottom of the screenshot (dark scrim) showing the prompt excerpt in mono 12.5px, 3 lines clamp, prefixed by accent `›`. Transition 320ms cubic-bezier(.2,.7,.2,1).
   - < 720px (**compact rows — fixes the mobile scroll problem**): each item is a horizontal row ~104px tall: 88×88 (or 96×72) rounded thumbnail left, right: mono meta `#002 · 3h 55m`, title 16px/600 (1 line clamp), summary 13.5px muted (2 line clamp). Hairline dividers between rows. No prompt excerpt on mobile cards.
   - Whole card is one link (stretched-link); visible focus ring in accent.
4. **About band** (`id="about"`): full-width surface-2 block with radius 14 inside the container: label "CURIOUS ABOUT THIS SITE?", one line of copy (not a one-prompt project; built over N prompts by an AI orchestrator; every prompt published), the orchestrator model with accent pill + "also used" models in muted mono, build time, and a button "Read every prompt →".
5. **Footer**: hairline, mono 12px: "Made by oneshottedorg" · "Source".

Empty state (no projects): grid area shows a single dashed-border card "Nothing here yet — the first one is a single prompt away."

## Detail page

1. Same top bar. Back link "← All projects" (mono, muted, hover accent).
2. Header: mono meta `#001 · 2026-12-11 · Built in 24 min`; h1; summary in 18–20px --muted (max 60ch); actions: primary accent button "Open the build ↗", secondary outline "Source". (#000: no Open button; title "About this site".)
3. **Hero screenshot**: full container width, radius 14, 1px border, 16:10.
4. Below, two columns ≥ 960px (main 1fr, aside 320px, gap 48px); stacked on smaller screens with the aside first but compact.
   - **Main — Prompts**: section label "PROMPT" / "PROMPTS (4)". Each prompt = surface block, radius 12, padding 20/22, left 2px accent bar for prompt 1 and --line-2 bar for follow-ups; header row: "Prompt 1" (600) + mono duration ("13 min" / "in progress") + copy icon button (44px hit area, shows "Copied" toast inline). Text: Geist 15.5px/1.65, pre-wrap, --text.
   - **Aside — sticky top 80px**: "BUILT BY" list: each agent row = model name (500) + role pill (orchestrator: accent fill with accent-ink text; subagent: outline) + `did` in 13.5px muted. Then "TAGS" as small outline pills. Then "BUILD" stats: total time, prompt count, date.
5. Footer.

## Motion

- Load: hero children rise 14px + fade, 600ms, stagger 70ms (CSS keyframes, `animation-fill-mode: both`).
- Scroll reveal: cards / rows / prompt blocks fade + rise 16px when entering viewport (IntersectionObserver adds `.in`, stagger by index within a batch, max 6 × 60ms). Without JS everything is visible (only apply hidden state under `.js` class on <html>).
- **Cross-document View Transitions**: `@view-transition { navigation: auto; }`; card screenshot and detail hero share `view-transition-name: shot-<slug>`; title shares `title-<slug>`. Root crossfade 220ms. Browsers without support just navigate.
- Typewriter caret blink 1s steps.
- Top bar background fades in after 8px scroll.
- `prefers-reduced-motion: reduce` → no transforms, no typewriter, no view transitions; opacity fades ≤ 120ms at most.

## Non-negotiables

No horizontal overflow at 320px. Tap targets ≥ 44px on touch. One h1. Landmarks. AA contrast in both themes. Works without JS. No frameworks; vanilla CSS + small vanilla JS (< 6 KB).

## As built (review notes, round 1)

- Light theme accent text `#c2410c`, fills `#d4440f` (AA); `--faint` `#6a6a73` light / `#85858d` dark.
- Home grid ≥ 720px: `repeat(auto-fit, minmax(300px, 1fr))`; a lone card caps at 620px.
- Detail < 960px: prompts before the aside. Prompt headers always labelled ("Prompt" or "Prompt N") + duration.
- Detail hero screenshot: `max-height: min(62vh, 600px)`, cover, top.
- "Also used" models appear in the about band; detail pages show the full Built by list instead.
