# SkillTracer — The Complete Blueprint

> **Show it once. Run it anytime.**

This document is the single-source synthesis of everything we're building, why, and how — drawn from the final versions of the [product spec](file:///Users/mrnobody/Desktop/builders-gita/projects/project-04/docs/specs/record-to-skill-spec.md) and [PRD](file:///Users/mrnobody/Desktop/builders-gita/projects/project-04/docs/prd/prd-record-to-skill.md).

---

## 1. What Are We Building?

**SkillTracer** is a free, open-source, local-first tool that **watches you do your actual work** — your clicks, keystrokes, window changes, navigation, and optionally your spoken narration — and converts that recording into standard **`SKILL.md` files** that AI agent runtimes can execute on your behalf.

You do a task once. SkillTracer turns it into a skill. Your agent does it for you forever after.

### The output: a SKILL.md file

```markdown
---
name: file-travel-expense
description: Files a travel expense in the internal expense portal
browser_session:
  mode: headful-preferred
  auth_detection: element_absent[data-testid="login-form"]
  auth_fallback: wait-for-user
  auth_url: https://expense-portal.com/login
  requires_confirmation_gates: true
---
# When to use
User asks to file or submit a travel expense.

# Inputs (variable per run)
- amount
- date
- description

# Fixed structure (learned from repeated demonstration)
- Category is always set to "Travel"
- "Reimbursable" checkbox is always checked (never "Billable") —
  per user narration: "that's the mistake new hires make"

# Browser Session & Security Gates
This skill requires an authenticated session on expense-portal.com.
- **Preferred:** Run in the user's existing headful browser window using the scoped `chrome.debugger` extension session (minimizes attack surface).
- **Fallback:** If headless mode is used, the agent navigates to the auth URL, pauses, pops up a headful window for manual login, and resumes after auth succeeds.
- **Safety Gates:** All write actions (clicks on submit/delete, form inputs) are subject to confirmation gates for the first 3 runs. An execution audit log is printed to the console.

# Steps
1. Navigate to expense-portal.com/new
2. Click "New Expense"
3. Select category "Travel"
4. Check "Reimbursable"
5. Enter amount, date, description
6. Click "Submit"

# Verification
Confirm a toast containing "Expense #___ submitted" appears after step 6.
```

### Who consumes this file?

| Agent Runtime | Skills Directory |
|---|---|
| Claude Code | `~/.claude/skills/` |
| Codex | `~/.codex/skills/` |
| Goose | `~/.config/goose/skills/` |
| **Antigravity** | `~/.agents/skills/` |
| **OpenCode** | `~/.opencode/skills/` |

SkillTracer drops the file in the right directory automatically. The agent picks it up and executes it.

---

## 2. Why Are We Building This?

### The job to be done

> "When I've figured out how to do a repetitive task efficiently, I want to teach an agent to do it exactly the way I do it — including the judgment calls I make along the way — without having to write a script or precisely articulate tacit knowledge I've never had to put into words before, so that I can stop doing the task myself while trusting the agent won't silently do it wrong."

### Why every existing tool fails at this job

| Root cause | Why it kills the product | Who has this problem |
|---|---|---|
| **Vision-only inference** from sampled video frames | Loses exact click targets, misses fast actions, can't disambiguate visually similar elements | SkillForge (4-pass frame-sampling) |
| **No structured ground-truth event capture** | System *guesses* what was clicked instead of *knowing* | SkillForge (no DOM/accessibility layer) |
| **Long-session degradation** | Dense video processing is computationally prohibitive at length; uniform sampling loses inter-frame info | Both tools implicitly cap effective session length |
| **No intent/tacit-knowledge channel** | Clicks show *what*, never *why* — the exact info that separates a reusable skill from a brittle macro | Neither supports narration |
| **No verification baked into the skill** | Replay failures are silent; "steps extracted" ≠ "task actually completes" | Codex has it as a field (not enforced); SkillForge has none |
| **Platform/business-model gating** | macOS-only + $20-200/mo subscription (Codex); credit-metered SaaS (SkillForge) | Excludes most of the addressable market |
| **No authentication awareness** | Skills assume blank browser sessions; real workflows happen inside authenticated apps | No tool handles headful vs headless or auth-wait |

### Competitive landscape

| Dimension | SkillForge | Codex Record & Replay | OpenAdapt (OSS) | **SkillTracer** |
|---|---|---|---|---|
| Capture method | Vision-only, sampled frames | Structured OS events + video | Accessibility APIs + screenshots | Structured events (DOM/accessibility) + video + **audio narration** |
| Platforms | Browser, any OS | macOS only | macOS/Windows | Cross-platform (browser ext → desktop) |
| Cost | Free record, credit-metered extraction | $20-200/mo subscription | Free, OSS | **Free, OSS** |
| Data locality | Cloud upload required | Cloud (OpenAI infra) | Local-first | **Local-first** |
| Long-session handling | Degrades; no segmentation | Undocumented | Not optimized | **Explicit segmentation pipeline** |
| Voice/narration | None | None | None | **Core differentiator** |
| Verification | None | Field (not enforced) | Training-loop feedback | **Required at export, checked at replay** |
| Auth/session handling | None | None | None | **Headful/headless + auth handshake** |
| Region restrictions | None | Excludes EEA/UK/CH | None | **None** |

### Our positioning

SkillTracer does **not** compete on "AI watches a video and figures it out." It competes on:
1. **Capture fidelity** — ground-truth events, not inference
2. **Verification** — a skill isn't done until it can check its own success
3. **Authentication awareness** — skills that work with real, logged-in browser sessions

---

## 3. Who Is This For?

### Primary — "Priya, Ops Generalist"
Runs the same 6-step, 3-app process (CRM → spreadsheet → email) 15x/week. Not a developer. Has tried describing the process to ChatGPT in a prompt — it always misses the judgment calls ("skip this field if the account is enterprise tier"). Wants to **show, not write**.

### Secondary — "Dev, Automation-Curious Engineer"
Comfortable with Playwright/Selenium, but writing + maintaining scripts for every internal tool doesn't scale across a team. Wants a faster path from demonstration to a shareable, versionable skill file that non-engineers can also generate.

### Tertiary — "Team Lead, wants to codify tribal knowledge"
One person on the team is the only one who knows the "right" way to do a task. Wants that knowledge captured once, reviewed for correctness, and distributed as a skill the whole team's agents can use.

---

## 4. Product Principles

| # | Principle | What it means concretely |
|---|---|---|
| 1 | **Ground truth over inference** | If we can capture the actual event (DOM click target, accessibility-tree element, keystroke), we never ask a model to guess from pixels. Video is supplementary, never primary. |
| 2 | **Local-first, cloud-optional (with transparent, opt-in telemetry)** | Recordings, audio, events stay on-device. Any cloud LLM call is explicit, scoped, and user-disclosed. To measure success metrics, we implement opt-in, anonymized, and aggregated telemetry (only reporting success/failure of replays and segment corrections) without capturing sensitive user data. |
| 3 | **Human review is a feature, not a fallback** | Auto-segmentation will never be 100%. The product makes reviewing/correcting AI output fast, not invisible. |
| 4 | **A skill isn't done until it can verify itself** | No skill exports without a success-check step. Non-negotiable in the schema. |
| 5 | **Interoperate, don't reinvent** | Target the SKILL.md standard consumed by Antigravity, OpenCode, Codex, and Claude Code. We focus on validation with Antigravity first to establish the standard, then propagate. |
| 6 | **Narration is optional, never required, always valuable when present** | Design for silence as default; treat voice as a bonus signal that upgrades segment quality. Enforces mandatory user consent warnings regarding local audio recording laws. |

---

## 5. How Are We Building It? — The Architecture

### 5.1 The five layers

```mermaid
flowchart LR
    A["① CAPTURE"] --> B["② SEGMENTATION"]
    B --> C["③ AUTH DETECTION"]
    C --> D["④ REVIEW"]
    D --> E["⑤ VERIFICATION\n& EXPORT"]
```

Each layer is independently buildable and testable.

---

### Layer ① — Capture

Records exactly what the user does, with ground-truth fidelity.

| Signal | Source | Phase | What it captures |
|---|---|---|---|
| **DOM events** | Browser extension (Manifest V3, CDP + MutationObserver) | 1 (MVP) | Click targets (full CSS selector/XPath), input values, navigation, scroll, tab/window focus, timestamps |
| **OS accessibility events** | macOS Accessibility API, Windows UI Automation, Linux AT-SPI | 3 | Element identity across any app — not pixel coordinates |
| **Screen video** | Continuous recording, timestamp-synced | 1 | Supplementary signal for VLM disambiguation and verification — **never the primary parser** |
| **Mic audio** | Parallel timestamped stream → local ASR (whisper.cpp) | 2 | User's spoken narration: why each step exists, judgment calls, corrections. *Warning before recording: Enforces all-party audio consent compliance.* |
| **Redaction** | Local regex + lightweight LLM | 2 | Flags PII/secrets before any cloud call. *Redaction is best-effort, not a compliance guarantee.* |

---

### Layer ② — Segmentation

The key innovation. Turns a long, messy recording into discrete, bounded sub-tasks.

**Three passes, in order:**

```mermaid
flowchart TB
    A["Pass 1: Heuristic boundary detection\n(event log only — no AI, deterministic, fast)"] --> B["Pass 2: Per-segment VLM description\n(20-60s clips, parallelized, cheap)"]
    B --> C["Pass 3: Cross-segment synthesis\n(LLM over text summaries — not video)"]
```

| Pass | Input | What it does | AI? |
|---|---|---|---|
| **1. Heuristic boundaries** | Event log (timestamps, selectors, URLs) | Cuts at idle gaps > N seconds, app/window switches, URL/domain changes, repeated-subsequence detection | No — pure code |
| **2. Per-segment VLM** | Short clip + events + transcript per segment | Generates text description of what happened in this segment, identifies candidate variable/fixed fields | Yes — cloud/local LLM, parallelized |
| **3. Cross-segment synthesis** | Text descriptions from all segments (not raw video) | Detects repetition (segment 3 and 11 are the same task with different inputs), merges interrupted sequences, discards noise | Yes — LLM over text only |

> [!IMPORTANT]
> This three-pass design is what makes long-session recording (10 min, 1 hour, all day) feasible. No tool has this today.

---

### Layer ③ — Auth Segment Detection & Browser Session Mode

Most real-world workflows happen inside authenticated web apps. A generated skill must encode how authentication is handled at replay time.

**During recording:** the Capture Layer detects login/auth flows (login form submissions, OAuth redirects, SSO handshakes) and flags them as **auth segments** — not literal replay steps.

**At export:** user chooses browser session mode:

| Mode | How it works | Best for |
|---|---|---|
| **Headful (preferred)** | Agent connects to the user's running browser session. To minimize security liabilities, the agent prefers the scoped `chrome.debugger` extension API (limited to the extension's own tabs and session context). Connecting to a raw debugging port (`--remote-debugging-port=9222`) is treated as a fallback of last resort, and requires explicit user opt-in and local warning since an open TCP port exposes a global attack surface. | Internal tools, SSO-gated apps, workflows that depend on saved state (multi-factor sessions, org-specific cookies) |
| **Headless (fallback)** | Agent launches a **fresh headless browser**. Checks `auth_detection`. If not authenticated → navigates to `auth_url` → **pauses** → prompts user to log in manually via temporary headful window → resumes after auth confirmed. *No auto-fill or credential storage.* | CI/CD, scheduled runs, environments where the user's local browser isn't available |
| **Headful (required)** | Same as headful-preferred but **refuses** to run headless. | Workflows that absolutely cannot work without user's live browser |

**Two distinct action trust levels:**
- **Read / Navigate Actions:** Reading DOM state, inspecting text, checking selectors. These are low-risk and executed automatically to verify state.
- **Write / Modify Actions:** Clicking submit/delete buttons, filling forms, modifying databases, sending messages. These are high-risk. By default, the agent enforces a **confirmation gate** on all write actions (prompting the user: "The skill wants to click 'Submit'. Proceed?") for the first 3 runs of a skill, after which the user can promote the skill to "Trusted" to bypass the gate. Every action is output to a persistent console audit log.

**Auth lifecycle at replay:**

```mermaid
flowchart LR
    A["Start skill"] --> B{"Check auth_detection"}
    B -->|"Authenticated ✓"| K{"Write action?"}
    K -->|"yes"| CONFIRM_GATE{"Confirmation Gate"}
    CONFIRM_GATE -->|"confirmed"| C["Execute step"]
    CONFIRM_GATE -->|"denied"| ABORT["Abort Replay"]
    K -->|"no"| C
    B -->|"Not authenticated ✗"| D["Auth handshake"]
    D --> E["Manual login only\n(No auto-fill)"]
    E --> F["Open headful window\nUser logs in\nPoll auth_detection"]
    F --> H{"Auth confirmed?"}
    H -->|"Yes"| K
    H -->|"No (timeout)"| I["Retry or abort"]
    C --> J{"Mid-run: session expired?"}
    J -->|"No"| L["Continue"]
    J -->|"Yes"| D
```

**SKILL.md frontmatter fields:**
```yaml
browser_session:
  mode: headful-preferred | headless-only | headful-required
  auth_detection: element_absent[.login-form]     # how to check if logged in
  auth_fallback: wait-for-user | skip-auth        # credentials auto-fill cut for security
  auth_url: https://app.example.com/login         # where to navigate for login
  session_domains:                                  # cookies needed from these domains
    - app.example.com
    - sso.company.com
  requires_confirmation_gates: true               # enforce write confirmation
```

**Auth detection rule types:**

| Type | Example | Checks |
|---|---|---|
| DOM selector absent | `element_absent[.login-form]` | Login form not present = logged in |
| DOM selector present | `element_present[.user-avatar]` | User avatar visible = logged in |
| URL pattern | `url_not_contains[/login]` | Not on login page = logged in |
| Cookie existence | `cookie_exists[session_id]` | Session cookie present = logged in |
| Compound | All of the above combined | All rules must pass |

---

### Layer ④ — Review (human-in-the-loop, first-class UI)

Not an afterthought. The core of the human-in-the-loop principle.

- **Timeline scrubber** with auto-detected segments as cards
- **Per-card controls:** jump to recording point, trim, merge, split, edit AI-generated description, mark as "real skill" vs "discard"
- **Auth segments** displayed distinctly — user confirms as "auth-required" markers, not literal replay steps
- **Narration transcript** editable inline; detected corrections/meta-instructions highlighted
- **Browser session mode selector** — headful/headless/headful-required per skill
- Nothing exports without explicit user confirmation

---

### Layer ⑤ — Verification & Export

- Every skill **requires a verification block** before export — an expected end-state description (e.g., "a confirmation toast containing 'submitted' is visible") checked after replay.
- Auto-drafted by AI, user-editable, but **not removable**.
- **Export validation target:** In Phase 1, we validate the end-to-end auth handshake and execution schema **exclusively with Antigravity** (using custom Playwright controllers or Antigravity's own plugin structure) to prove the design works, before expanding export pathways to OpenCode, Codex, and Claude Code. This prevents shipping unvalidated schema extensions that other runtimes might silently ignore.
- **Export targets** auto-detected on the machine (disabled/marked experimental until Antigravity validation is complete):

```
~/.agents/skills/        ← Antigravity (Phase 1 Target)
~/.opencode/skills/      ← OpenCode (Phase 1 Target)
~/.codex/skills/         ← Codex (Experimental)
~/.claude/skills/        ← Claude Code (Experimental)
~/.config/goose/skills/  ← Goose (Experimental)
```

- If multiple runtimes detected → Export UI lets user pick one, several, or all.

---

## 6. Data Model

```mermaid
erDiagram
    SESSION ||--o{ EVENT : contains
    SESSION ||--o{ SEGMENT : "segmented into"
    SEGMENT ||--o{ EVENT : groups
    SEGMENT ||--o| TRANSCRIPT_SPAN : "aligned to (Phase 2)"
    SEGMENT ||--o| SKILL : "may become"
    SEGMENT ||--o| AUTH_SEGMENT : "may be flagged as"
    SKILL ||--|| VERIFICATION_BLOCK : requires
    SKILL ||--o| BROWSER_SESSION_CONFIG : specifies

    SESSION {
        string id
        datetime started_at
        datetime ended_at
        string video_path
        string audio_path
    }
    EVENT {
        string id
        datetime timestamp
        string type "click|keystroke|nav|focus|scroll|auth"
        string target_selector
        string value
        string source "browser|os"
    }
    SEGMENT {
        string id
        datetime start_ts
        datetime end_ts
        string description
        bool confirmed
        bool is_auth_segment
    }
    AUTH_SEGMENT {
        string id
        string auth_url
        string auth_detection_rule
        string[] session_domains
    }
    BROWSER_SESSION_CONFIG {
        string mode "headful-preferred|headless-only|headful-required"
        string auth_detection "selector|url_pattern|cookie"
        string auth_fallback "wait-for-user|skip-auth"
        string auth_url
        string[] session_domains
        boolean requires_confirmation_gates
    }
    VERIFICATION_BLOCK {
        string expected_state_description
        string check_type "text_present|element_visible|custom"
    }
```

---

## 7. Technology Stack

### Core Stack

| Layer | Technology | Rationale |
|---|---|---|
| Browser extension | Manifest V3, TypeScript, CDP + MutationObserver | Standard, matches Playwright codegen / Selenium IDE prior art |
| Desktop shell (Phase 3+) | Tauri (Rust core + web UI) | Small footprint, low idle overhead for all-day recording, better native API bindings than Electron |
| Local event store | SQLite | Zero-config, embedded, single-user |
| Segmentation | Plain code (idle-gap, sequence-diffing) | Deterministic, fast, no AI dependency |
| Auth segment detection | Local heuristic (login form selectors, OAuth redirect patterns, SSO URL patterns) | Deterministic, no AI needed |
| Local ASR (Phase 2) | whisper.cpp | On-device narration transcription |
| VLM/LLM calls | Pluggable provider (Claude, GPT, local model) | BYOK, no vendor lock-in |
| Review UI | Local web view (React), served locally not hosted | Local-first, no server to operate |
| Export | `SKILL.md` standard frontmatter | Compatible with all 5 agent runtimes |

### Browser Session & Auth Stack

| Component | Technology / API | Purpose |
|---|---|---|
| Headful browser connection | Scoped `chrome.debugger` Extension API | Connect to active tabs securely within the extension session context (primary connection mode) |
| Headful browser connection (fallback) | Chrome DevTools Protocol via `--remote-debugging-port` | Connect to existing Chrome instance if scoped API is blocked (backup mode, warns user of security liabilities) |
| Headless browser launch | Playwright (`playwright.chromium.launch()`) | Fresh browser context for automated execution |
| Browser profile reuse | Playwright `launchPersistentContext` with Chrome user data dir | User's profile without needing browser open |
| Auth state detection | CDP `Runtime.evaluate` / Playwright `page.$()` | Check auth_detection rules (selector, URL, cookie) |
| Cookie inspection | CDP `Network.getCookies` / Playwright `context.cookies()` | Validate session cookies on required domains |
| Auth-wait handshake | JSON-RPC over local WebSocket (`ws://localhost:<port>/auth-handshake`) | Agent ↔ SkillTracer UI communication during auth pause |
| Temporary headful window | Playwright `browser.newContext({ headless: false })` | Pop visible window for manual login during headless runs (no auto-fill) |
| Write action confirmation gates | Agent runtime check rule (frontmatter config) | Interrupt replay and request human confirmation before executing write actions |
| OAuth/SSO handling | Playwright `page.waitForNavigation()` + URL pattern matching | Follow redirect chains (Google, Okta, Azure AD, Auth0) |
| Session serialization | Playwright `context.storageState()` → encrypted JSON | Cache auth state for reuse across replays |
| MFA/2FA | Wait-for-user only | Agent pauses, prompts user — never automates MFA |
| Opt-in telemetry service | Anonymized local client metrics | Aggregates and sends execution success/fail rates and boundary correction counts |
| Hosted VLM Inference Proxy | Hosted VLM API Endpoint with anonymous token | Minimal free tier for non-developer users (Priya) to bypass BYOK setup friction |

### Runtime Integration

| Agent Runtime | Reads SKILL.md from | Browser control mechanism |
|---|---|---|
| **Claude Code** | `~/.claude/skills/` | MCP browser tool / built-in Playwright |
| **Codex** | `~/.codex/skills/` | Codex sandbox API + session injection |
| **Goose** | `~/.config/goose/skills/` | Tool-use framework, browser plugin |
| **Antigravity** | `~/.agents/skills/` | Playwright MCP server (`browser_navigate`, `browser_click`); CDP for headful |
| **OpenCode** | `~/.opencode/skills/` | Tool/plugin framework, browser adapter |

---

## 8. The User Journey — Step by Step

```mermaid
flowchart LR
    A["Install extension\n(30s, one-time, no account)"] --> B["Click Record"]
    B --> C{"Narrate?"}
    C -->|"yes"| D["Work + speak naturally"]
    C -->|"no"| E["Work silently"]
    D --> F["Click Stop"]
    E --> F
    F --> G["Heuristic segmentation\n(automatic, 5-10s)"]
    G --> H["Per-segment AI description\n(background, parallel)"]
    H --> I["Review UI opens\n(segments pre-labeled)"]
    I --> J["Trim / merge / confirm\n(one click per segment)"]
    J --> K["Choose browser session mode\n(headful/headless)"]
    K --> L["Export"]
    L --> M["SKILL.md written to\nagent's skills directory"]
```

**Time budget for a 2-minute task:**

| Step | Time |
|---|---|
| Install (one-time) | 30 seconds |
| Record | 2 minutes |
| Segmentation + AI description | 10-20 seconds (background) |
| Review | 60-90 seconds |
| Export | 5 seconds |
| **Total** | **< 5 minutes** |

---

## 9. What's Being Built, Phase by Phase

### Phase 1 — MVP (Browser-only, no voice)

> **Goal:** Prove the core thesis — ground-truth events + human review beats vision-only inference — on the narrowest possible surface.

**Must have:**
- Chrome/Chromium extension with DOM event capture
- Event-based heuristic segmentation (no AI, deterministic)
- Per-segment VLM description (parallelized cloud calls)
- Review UI (timeline, trim/merge/split/confirm cards)
- SKILL.md export with verification block
- Headful/headless browser session mode selection
- Auth-detection schema fields in SKILL.md frontmatter
- Wait-for-user auth handshake protocol (manual login only)
- Write action confirmation gates and persistent console audit logs
- Scoped `chrome.debugger` API support as primary connection mode
- Optional hosted-inference VLM proxy (access-keyless trial tier for Priya)
- Opt-in, anonymized, aggregated telemetry framework for North Star metrics

**Should have:**
- Local storage of recordings/events by default
- Basic timeline scrubber
- Auto-detection of auth segments during recording
- Export validation target exclusively on Antigravity and OpenCode (Codex and Claude Code marked experimental in Phase 1)

**Won't have yet:**
- Desktop/OS-level capture, voice narration, automated verification runtime, team sharing

### Phase 2 — Verification + Voice

> **Goal:** Prove that narration and verification move the North Star metric.

- Mic capture + local ASR (whisper.cpp) + timestamp alignment
- Verification block generation **required** at export
- Redaction pass before any cloud call
- Narration-driven variable/fixed field detection
- Cross-segment repetition synthesis

### Phase 3 — Desktop + Control-Signal Narration

> **Goal:** Expand capture surface beyond the browser.

- macOS/Windows accessibility-API capture (Tauri desktop shell)
- Cross-app session segmentation (browser → spreadsheet → email)
- Narration parsed for corrections and meta-instructions ("skip this when replaying")

### Phase 4 — Ecosystem

> **Goal:** Scale distribution.

- Skill registry / sharing
- Team review workflows
- Runtime replay analytics feeding back into segmentation quality

---

## 10. How We Measure Success

### North Star Metric

> **Number of skills that replay successfully on the first attempt after being generated from a recording, without manual editing of the SKILL.md.**

This is measured locally and collected via opt-in, aggregated telemetry. The primary production goal is not absolute 100% execution perfection (an impossible target given dynamic Web UI variations) but **never silently wrong** — meaning verification checks always catch execution errors and fail-safe loudly, rather than proceeding under the assumption of success.

### Supporting Metrics

| Metric | Phase 1 target | Phase 2 target |
|---|---|---|
| Median time: "hit record" → reviewed, exported skill | < 5 min (2-min recording) | < 15 min (10-min session) |
| % auto-detected segment boundaries accepted without correction | ≥ 60% | ≥ 80% |
| % exported skills that pass their own verification on first replay | ≥ 70% | ≥ 85% (remainder must fail-safe loudly) |

---

## 11. Edge Cases & Failure Handling

| Scenario | How SkillTracer handles it |
|---|---|
| User never narrates | Everything works — segmentation/description falls back to events + video |
| Segmentation produces bad boundaries | Review UI trim/merge is the safety net; nothing exports without confirmation |
| VLM call fails | Segment still appears with events/video, description field editable manually |
| Password captured on screen | Redaction pass flags before any cloud call; user confirms before anything leaves device |
| Slack ping interrupts mid-task | Idle-gap heuristic treats as segment boundary or mergeable gap |
| No agent runtime on machine | Exports to a user-chosen folder; auto-detection is convenience, not requirement |
| Browser not running with CDP | Attempts connection via scoped `chrome.debugger` API. If that fails, prompts user to relaunch Chrome with `--remote-debugging-port=9222` with a security warning. |
| Auth session expires mid-replay | Re-checks auth_detection, re-triggers handshake, pauses until re-authenticated |
| OAuth redirect loops | Detects cycles (>3 same-URL visits in 10s), opens temporary headful window |
| MFA/2FA prompt | Never automates MFA — immediately enters wait-for-user mode |
| Multiple runtimes detected | Export UI shows all validated runtimes, user picks one/several/all |
| Multi-domain SSO chain recorded | Groups entire chain as single auth segment; lists all domains in `session_domains` |
| Replay navigates to different/changed domain | Write-action confirmation gates prevent execution of forms/buttons on unauthorized/changed domains, warning the user first |

---

## 12. Risks & Mitigations

| Risk | Mitigation |
|---|---|
| Segmentation heuristics produce noisy boundaries | Human review is mandatory in UI; track % accepted-without-correction to drive iteration |
| Users record secrets/PII | Local-first + redaction pass + explicit confirmation before anything leaves device (redaction is best-effort, not a compliance guarantee) |
| VLM cost scales badly with long sessions | Per-segment calls are small and parallelized; pre-filter skips idle/duplicate segments |
| SKILL.md format drifts as standard evolves | Schema compliance as a maintained, versioned adapter layer |
| Desktop accessibility APIs are high-effort | Sequenced to Phase 3; consider OpenAdapt dependency |
| OSS contributors fragment core quality | Four layers clearly separated with contribution guidelines per layer |
| Unsafe execution of write actions by agent | Enforce confirmation gates on write actions (submit/delete) and print console audit logs |
| Security liability of raw debugging port | Prefer scoped `chrome.debugger` extension API over raw CDP. Flag warning on `--remote-debugging-port` use |
| Conflict between Local-first and North Star tracking | Implement opt-in, anonymized, aggregated client telemetry with strict privacy controls |
| Narration audio legal exposure | UI prompts and warns user about legal wiretapping and all-party consent requirements |
| Priya persona BYOK setup friction | Provide a pluggable hosted-inference proxy free tier with zero-retention policies |

---

## 13. Open Questions (Decisions Needed Before Build)

| # | Question | Options |
|---|---|---|
| 1 | VLM/LLM provider model | Bring-your-own-key vs. bundled default with usage limits |
| 2 | Phase 1 Review UI hosting | Local web page served by extension vs. separate lightweight app |
| 3 | Redaction aggressiveness | Over-flag (more clicks, less risk) vs. under-flag (less friction, more risk) |
| 4 | Repo structure | Monorepo with per-layer packages vs. separate repos |
| 5 | Headful connection mechanism | `--remote-debugging-port` (requires Chrome relaunch) vs. `chrome.debugger` extension API (no relaunch, limited scope) |
| 6 | Session state caching | Cache auth state for reuse across replays vs. require fresh auth each time |
| 7 | OpenCode skills path | Confirm canonical path (`~/.opencode/skills/` assumed) |

---

## 14. Open Source Strategy

| Dimension | Decision |
|---|---|
| **License** | MIT or Apache-2.0 (permissive, maximizes adoption) |
| **Repo structure** | Separate packages: `capture-browser-ext`, `capture-desktop`, `segmentation-engine`, `review-ui`, `skill-exporter` |
| **Governance** | BDFL through MVP → maintainers model after schema stabilizes |
| **Growth lever** | SKILL.md compliance = instant interop with Claude Code, Codex, Goose, Antigravity, OpenCode |

---

## 15. Form Factor Decision (already locked)

| Decision | Choice | Why |
|---|---|---|
| MVP form | **Chrome extension** | Lowest friction, validates thesis on easiest capture surface |
| End-state form | **Hybrid** — Tauri desktop shell + optional browser extension | Full OS-level capture AND browser DOM precision |
| Desktop framework | **Tauri** (not Electron) | Smaller footprint, lower idle overhead for all-day recording, Rust core better for OS API bindings |
| Review UI | **Local web view** | Served locally, not hosted — consistent with local-first |
| Cloud | **Optional, per-segment only** | Never whole-session uploads; user-visible before every call |

---

## 16. UI Inspiration

The [HoloTab reference screenshot](file:///Users/mrnobody/Desktop/builders-gita/projects/project-04/docs/references/screenshots/holotab-ui-reference.png) validates the core UX pattern:

**Keep from HoloTab:**
- "Show it once. Run it anytime." positioning
- Screen + Voice as two equal, first-class cards
- 4-step visual pipeline (Record → Capture → Generate → Run)
- One giant "Start recording" CTA — no config before first use
- Privacy reassurance inline

**Where SkillTracer goes further:**
- Multi-tab/cross-app recording (HoloTab says "stay on this tab")
- Review/edit/confirm step visible in the flow (HoloTab skips this)
- Verification block (HoloTab has none)
- Browser session mode selector (headful/headless)
- Multi-runtime export picker (HoloTab locks to one runtime)
- Long-session segmentation (HoloTab = one recording = one routine)

---

## Project Location

All development happens in:

```
~/Desktop/builders-gita/projects/project-04/
├── README.md
├── docs/
│   ├── specs/record-to-skill-spec.md       ← What & Why
│   ├── prd/prd-record-to-skill.md          ← How (architecture, tech, requirements)
│   └── references/screenshots/             ← UI inspiration
├── design/                                  ← Mockups, wireframes
└── src/                                     ← Source code
```
