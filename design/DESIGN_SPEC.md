# SkillTracer — Extension UX/UI Design Specification

> **Version:** 1.0  
> **Last updated:** 2026-07-03  
> **Author:** Product (based on user reference + design sessions)  
> **Scope:** Chrome Extension Side Panel (`popup.html` served as side panel only — no floating popup)

---

## 1. Delivery Format

SkillTracer opens **exclusively as a Chrome Side Panel** — never as a floating popup overlay.

| Mechanism | Value |
|---|---|
| `manifest.json` → `action` | No `default_popup`. Only `default_title: "Open SkillTracer"` |
| `manifest.json` → `side_panel` | `"default_path": "popup.html"` |
| `background.js` | `chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })` |

**Why:** Having both `default_popup` and `side_panel` causes Chrome to render the same HTML twice — as a floating overlay AND as a side panel simultaneously. The fix removes the popup entirely.

> **Bug reference:** See [`bug-popup-conflict.png`](./bug-popup-conflict.png) — screenshot showing the broken double-render state that was reported by the user.

---

## 2. Design Principles

| Principle | Detail |
|---|---|
| **Light-first** | White background `#ffffff`, near-black text `#0a0a0a`. No dark mode in panel. |
| **Generous whitespace** | 1.5rem padding, 1.5rem gaps between sections |
| **Progressive disclosure** | Only show what's relevant per state. No clutter. |
| **Full-width CTAs** | All action buttons are full-width pills at the bottom — always reachable |
| **Sticky footer** | CTA area is always pinned to the bottom, content scrolls above it |
| **No jargon** | Copy is plain English: "Start recording", not "Begin session capture" |

---

## 3. Typography & Tokens

```css
/* Fonts */
--font-body:    'Inter', -apple-system, sans-serif;

/* Colors */
--white:        #ffffff;
--near-black:   #0a0a0a;
--gray-100:     #f7f7f7;   /* card backgrounds */
--gray-200:     #ebebeb;   /* icon circles, connectors */
--gray-500:     #888;      /* secondary text */
--gray-600:     #777;      /* feature card descriptions */
--border:       #f0f0f0;   /* header/footer dividers */
--accent:       #6366f1;   /* logo gradient start */
--accent-end:   #a78bfa;   /* logo gradient end */
--red:          #ef4444;   /* stop button, recording badge */
--red-bg:       #fff1f1;   /* recording alert card bg */
--red-border:   #fecaca;   /* recording alert card border */
--green:        #16a34a;   /* review button text */
--green-bg:     #f0fdf4;   /* review button bg */
--green-border: #bbf7d0;   /* review button border */
--green-check:  #dcfce7;   /* done-state checkmark circle */

/* Spacing */
--panel-pad:    1.25rem;
--section-gap:  1.5rem;
--card-radius:  1rem;       /* feature cards */
--tip-radius:   0.75rem;    /* tip cards */
--btn-radius:   0.75rem;    /* CTA buttons */

/* Type scale */
--headline:     1.65rem / 700 / -0.03em   /* state headlines */
--body:         0.9rem  / 400             /* default body */
--label:        0.72rem / 400             /* stat labels */
--feat-title:   0.9rem  / 600            /* card titles */
--feat-desc:    0.78rem / 400            /* card descriptions */
--tip-title:    0.83rem / 600            /* tip bold text */
--tip-desc:     0.75rem / 400            /* tip secondary text */
```

---

## 4. Layout Structure

```
┌─────────────────────────────────┐  ← topbar (fixed, ~3rem)
│  [S] SkillTracer          [×]   │    border-bottom: 1px solid #f0f0f0
├─────────────────────────────────┤
│                                 │
│   [ scroll-area ]               │  ← flex-1, overflow-y: auto
│   State-specific content        │    padding: 1.5rem 1.25rem
│                                 │
├─────────────────────────────────┤
│   [ cta-area ]                  │  ← sticky bottom, ~auto height
│   Primary + secondary buttons   │    border-top: 1px solid #f0f0f0
└─────────────────────────────────┘    padding: 0.75rem 1.25rem 1.25rem
```

**Panel width:** 400px (Chrome side panel default). Content caps at `max-width: 420px`.

---

## 5. State Machine

The panel has **3 exclusive UI states**. Only one is visible at a time.

```
        ┌────────┐
        │  IDLE  │  ← Default on open
        └───┬────┘
            │ click "Start recording"
            ▼
      ┌───────────┐
      │ RECORDING │  ← Live timer + event counter
      └─────┬─────┘
            │ click "Stop recording"
            ▼
      ┌──────────────┐
      │ PROCESSING…  │  ← Brief spinner (transitions automatically)
      └──────┬───────┘
             │ background signals ready
             ▼
         ┌──────┐
         │ DONE │  ← Final stats + export options
         └──┬───┘
            │ click "Record another" → back to IDLE
            │ click "Discard recording" → back to IDLE
            │ click "Review & Export" → opens review.html tab
```

---

## 6. Screen: Idle State

**File:** [`screen-idle-state.jpg`](./screen-idle-state.jpg)  
**Reference (original user design reference):** [`reference-idle-state.png`](./reference-idle-state.png)

### Layout

```
[ Headline ]       "Show it once.\nRun it anytime."   700wt, 1.65rem

[ Feature cards ]  2-column grid
  ┌──────────────┐  ┌──────────────┐
  │ 🖥  Your     │  │ 🎙 Your      │
  │    screen    │  │    actions   │
  │ Everything   │  │ Every click, │
  │ visible...   │  │ type...      │
  └──────────────┘  └──────────────┘

[ Step flow ]      4 steps + connectors
  ⏺ ── 👁 ── ☑ ── ▶
  Record  Capture  Generate  Run

[ Tip cards ]      stacked full-width
  🛡 "Recording only starts and stops when you decide."
     "Nothing is captured outside an active session."

  📌 "Stay on this tab during the recording."
     "Switching tabs may interrupt the capture."

─────────────────────────────────────
  [●  Start recording          ]   ← black pill button
```

### CTA Footer (Idle)
- **Primary:** `[● Start recording]` — `background: #0a0a0a; color: #fff`
- Secondary buttons: hidden

---

## 7. Screen: Recording State

**File:** [`screen-recording-state.jpg`](./screen-recording-state.jpg)

### Layout

```
[ Headline ]    "Recording…"    700wt, 1.65rem

[ Alert card ]  ● Live capture active — perform your task naturally
                Light red bg #fff1f1, red border #fecaca

[ Stats grid ]  2-column
  ┌────────┐  ┌────────┐
  │   47   │  │  01:23 │
  │ Events │  │Duration│
  └────────┘  └────────┘

[ Tip card ]   💡 "Perform the task exactly as normal."
               "SkillTracer records every interaction automatically."

─────────────────────────────────────
  [■  Stop recording          ]   ← red pill button #ef4444
```

### Behaviour
- `event-count` updates live via `STATE_UPDATE` messages from background
- `duration` ticks every second via `setInterval` from `startTime`
- Red dot in alert card has CSS `animation: blink 1.2s infinite alternate`

### CTA Footer (Recording)
- **Primary:** `[■ Stop recording]` — `background: #ef4444; color: #fff`
- Review + Discard: hidden

---

## 8. Screen: Done State

**File:** [`screen-done-state.jpg`](./screen-done-state.jpg)

### Layout

```
      ✓           ← green circle #dcfce7, centered

"Session captured!"   700wt, centered

"Review your recording, approve the segments,
 and export a ready-to-run SKILL.md."     gray, centered

[ Stats grid ]  2-column
  ┌────────┐  ┌────────┐
  │   62   │  │  02:14 │
  │ Events │  │Duration│
  └────────┘  └────────┘

─────────────────────────────────────────────
  [●  Record another             ]   ← black pill
  [👁  Review & Export skill     ]   ← green outline pill
  [   Discard recording          ]   ← gray secondary
```

### CTA Footer (Done)
- **Primary:** `[● Record another]` — black, resets to IDLE state
- **Secondary:** `[👁 Review & Export skill]` — green, opens `review.html` in new tab
- **Tertiary:** `[Discard recording]` — gray, clears session + resets to IDLE

---

## 9. Component: Header (Topbar)

Persistent across all states.

```html
<div class="topbar">
  <div class="logo">
    <div class="logo-icon">S</div>        <!-- purple gradient, 1.6rem square, 0.375rem radius -->
    <div class="logo-name">SkillTracer</div>  <!-- 600wt, 0.95rem -->
  </div>
  <button class="close-btn">✕</button>  <!-- window.close() — works in side panel context -->
</div>
```

> **Note on `×` button:** Chrome's side panel has a native close chrome at the top. Our `✕` button calls `window.close()` as a secondary control. In popup context it closes the popup window.

---

## 10. Component: Step Flow

Conveys the 4-step workflow at a glance. The first dot is filled black to indicate "you are here".

```
Step 1 (active): background #0a0a0a, color #fff
Steps 2–4:       background #ebebeb, color inherit
Connectors:      1px solid #ddd, width: 1.5rem, margin-top: 1.1rem
```

Labels: `0.7rem`, `color: #777`, `max-width: 3.5rem`, centered, 2-line wrap allowed.

---

## 11. Component: Feature Cards

```
.feat-card {
  background: #f7f7f7;
  border-radius: 1rem;
  padding: 1rem;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.feat-icon {
  width: 2rem; height: 2rem;
  background: #ebebeb;
  border-radius: 50%;
  display: flex; align-items: center; justify-content: center;
  font-size: 0.95rem;
}
```

---

## 12. Component: Tip Cards

```
.tip-card {
  background: #f7f7f7;
  border-radius: 0.75rem;
  padding: 0.9rem 1rem;
  display: flex;
  gap: 0.75rem;
  align-items: flex-start;
}
```

Icon: 2rem circle, `#ebebeb` bg. Content: bold title (0.83rem/600) + gray desc (0.75rem).

---

## 13. CTA Button Styles

| Variant | bg | color | border | use |
|---|---|---|---|---|
| `btn-start` | `#0a0a0a` | `#fff` | none | Start recording, Record another |
| `btn-stop` | `#ef4444` | `#fff` | none | Stop recording |
| `btn-review` | `#f0fdf4` | `#16a34a` | `1.5px solid #bbf7d0` | Review & Export |
| `btn-secondary` | `#f7f7f7` | `#555` | none | Discard recording |

All: `width: 100%`, `padding: 0.9rem 1rem`, `border-radius: 0.75rem`, `font-weight: 600`, `font-size: 0.9rem`, `transition: all 0.18s ease`.

---

## 14. What Was Explicitly Not Built (Future)

| Feature | Notes |
|---|---|
| **Voice narration** | Reference shows "Your voice" card — currently shows "Your actions" instead. Voice capture not yet implemented. |
| **Processing state animation** | Spinner inside record button. Currently functional but not visually polished. |
| **Onboarding completion tracking** | Step flow always shows step 1 active. Future: advance dot on each completed step. |
| **Panel width persistence** | Chrome remembers side panel width natively. No custom resize logic needed. |

---

## 15. Files Reference

```
design/
├── DESIGN_SPEC.md                ← this file
├── reference-idle-state.png      ← original user reference (HoloTab-inspired design)
├── bug-popup-conflict.png        ← screenshot of the popup/panel conflict bug (now fixed)
├── screen-idle-state.jpg         ← designed idle state (matches reference)
├── screen-recording-state.jpg    ← designed recording active state
└── screen-done-state.jpg         ← designed session complete state

src/extension/
├── popup.html                    ← implements this spec (all 3 states)
├── popup.js                      ← state machine driving popup.html
├── background.js                 ← setPanelBehavior + state bridging
└── manifest.json                 ← side_panel only, no default_popup
```
