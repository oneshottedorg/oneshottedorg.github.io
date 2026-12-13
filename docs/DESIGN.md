# Design spec — One Shotted Org (v2)

Owner of design decisions: the orchestrator (Claude Opus 5.5). Builders implement this spec; deviations need a reason.

v1 (dark showcase, giant display headline, monospace meta, orange accent) was rejected as ugly. v2 is based on portfolios that are known for being easy to read — paco.me, emilkowal.ski, leerob.com — plus the dated-entry layout of Linear's changelog.

## Principles

1. **Reading first.** Normal-size type, one narrow column, generous line height, lots of air. Nothing shouts.
2. **Quiet hierarchy.** Hierarchy comes from weight (400 vs 500) and gray value, not from size jumps, color or boxes.
3. **Images earn their space.** Screenshots appear as small thumbnails in lists and as a hover preview on desktop; full size only on project pages.
4. **Motion is subtle and physical.** Short, eased, never decorative loops.

## Tokens

```
Light (default)                     Dark (prefers-color-scheme: dark)
--bg      #fcfcfc                   #111111
--text    #171717                   #ededed
--muted   #6f6f6f                   #a1a1a1
--faint   #a3a3a3 (non-text only)   #5c5c5c
--line    #ebebeb                   #262626
--hover   #f4f4f4                   #1a1a1a
--link-underline  #d4d4d4           #404040   (underline colour; turns --text on hover)
--live    #16a34a                   #22c55e   (tiny 6px dot only)
```
No accent colour beyond links and the live dot. No gradients, shadows, pills with fills, or monospace for prose. All text AA.

**Type**
- Sans: Inter (Google Fonts, 400/500/600, `display=swap`, `font-feature-settings: "cv11","ss01"`), fallback system-ui.
- Serif accent: Newsreader italic 400 (Google Fonts) — used only for one emphasised phrase in the intro and the prompt label quote marks. Never for whole paragraphs.
- Base 15px (16px on ≥ 720px), line-height 1.65, `--text`. Secondary text is `--muted`, same size.
- Names/titles: 500 weight, same size as body. Page title on project pages: 22px/600, letter-spacing -0.01em. Nothing larger anywhere.
- Section labels ("Projects", "About this site", "Prompt", "Built by"): 15px 500 `--text`, with 56px space above, 16px below — Emil-style.
- Numbers (durations, dates) use `font-variant-numeric: tabular-nums`, not a mono font.

**Layout**
- Single column, `max-width: 640px`, centered, side padding 20px. Top padding 72px desktop / 48px mobile.
- Project page screenshot may break out to `min(880px, 100vw - 40px)` wide, centered.

## Home

```
One Shotted Org
Software built by AI from a single prompt.                     (muted)

[intro] *One prompt, no follow-ups.* Each project below was built   (Newsreader italic for the first sentence)
by an AI orchestrator from one prompt. The prompt is published in
full next to what got built.                                         (muted)

2 projects · 4 h 18 min of build time · 3 models                    (muted, 14px)

Projects
──────────────────────────────────────────────────────────────
Dec 12   Small-business accounting suite                 [thumb]
         Single-profile accounting app with invoicing…
         3 h 55 min · Opus 5.5 + 2 agents
──────────────────────────────────────────────────────────────
Dec 11   Browser paint app with layers                   [thumb]
         …

About this site
This site isn't a one-prompt project — an AI orchestrator keeps
building it, 8 prompts so far, all published. Read every prompt →

Made by oneshottedorg · Source                                  (muted, 14px)
```
- **Project row** (one `<a>` for the whole row, rounded 10px, padding 12px, negative margin so text aligns with the column):
  - Desktop ≥ 720px: grid `88px 1fr 72px`: date (muted, `Dec 12`), text block, thumbnail 72×45 (16:10, radius 6, 1px `--line` border, object-fit cover top).
  - Text block: title (500, `--text`), summary (muted, 1-line clamp desktop, 2-line mobile), meta line (muted 13.5px): `3 h 55 min · Opus 5.5 + 2 agents` (orchestrator model short name + count of other agents).
  - Mobile < 720px: grid `1fr 64px`; date moves into the meta line (`Dec 12 · 3 h 55 min · …`). Row height target ≤ 110px.
  - Hover/focus: background `--hover`, title gets underline (offset 3px, `--link-underline` → `--text`), a small `→` fades/slides in after the title (4px). Transition 160ms ease-out.
  - Hairline `--line` dividers between rows (not around).
- **Hover preview (desktop, pointer: fine only):** a floating 320×200 screenshot of the hovered row follows the cursor with smoothing (lerp ~0.18 per frame via rAF), offset 24px right/down, radius 10, 1px border, subtle shadow `0 8px 30px rgba(0,0,0,.12)`. Appears with opacity 0→1 + scale .96→1 (180ms), hides when leaving the list. Hidden entirely on touch, when reduced motion, and without JS.
- Empty state: a single muted line "Nothing yet. The first one is a single prompt away."

## Project page (/p/<slug>/)

```
← All projects                                                   (muted)

Browser paint app with layers                                    (22px/600)
Dec 11, 2026 · Built in 24 min · 1 prompt                        (muted)

A canvas painting app with eight brush presets…                  (text)

Open the build ↗     Source ↗                                    (underlined links, 44px tall hit area)

[ screenshot, wide breakout, radius 12, 1px border ]

Prompt                                              Copy
│ Okay, this is a one-shot project. Make sure…                  (2px --line left border, padding-left 16px, --text, pre-wrap)

Built by
Claude Opus 5.5        Orchestrator — planned research, wrote the spec…
Claude Sonnet 5.5      Subagent — built the brush engine…
Claude Haiku 5.5       Subagent — researched painting apps…
(desktop: two columns 160px / 1fr; mobile: stacked, role+did muted under the name)

Tags: canvas, drawing, tool, layers                              (muted, plain text)
```
- Multiple prompts: label each "Prompt 1 · 13 min", "Prompt 2 · 11 min"… as small 500-weight headings above each block; 32px between blocks. In-progress shows "in progress".
- Copy: a text button "Copy" (muted, underline on hover) → "Copied" for 1.5s with a 120ms crossfade. 44px hit area.
- #000 ("About this site"): same layout; title "About this site"; no "Open the build"; summary is the `about` copy.

## Motion

- **Page enter:** sections fade in from `opacity 0, translateY(6px), filter: blur(4px)` to normal, 500ms `cubic-bezier(.2,.8,.2,1)`, staggered 60ms per section (header, intro, stats, list rows…, about, footer). Only under `html.js`; with no JS everything is static and visible.
- **Rows:** hover as above; list rows reveal with the same enter animation when first scrolled into view (IntersectionObserver), max stagger 5.
- **Hover preview:** as above.
- **View transitions** (cross-document, `@view-transition { navigation: auto; }`): row thumbnail ↔ project screenshot share `view-transition-name: shot-<slug>`; row title ↔ page title share `title-<slug>`; root crossfade 200ms.
- `prefers-reduced-motion: reduce`: no transforms, no blur, no preview, no view transitions.

## Non-negotiables

No horizontal overflow at 320px. Tap targets ≥ 44px on touch (rows, links, copy). One h1 per page (home h1 = "One Shotted Org" at body size, 500 weight — size is not hierarchy here). Landmarks, lang, alt text. AA contrast both themes. Works without JS. Vanilla CSS + small vanilla JS (< 6 KB). Keep all data features (multi-prompt, agents, sessions/build time, about page at /p/000/, manifest, 404, OG tags).
