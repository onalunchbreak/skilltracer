# PRD: SkillTracer — Record-to-Skill Tool

**Doc type:** Product Requirements Document (companion to `record-to-skill-spec.md`)
**Status:** Draft v1
**Last updated:** July 2, 2026

---

## 1. Product Form Factor Decision

This is the first thing to lock down because it constrains everything downstream — capture fidelity, install friction, and how "hassle-free" the journey can actually be.

### 1.1 Options considered

| Dimension | Browser extension only | Pure web app (no install) | Desktop app only | **Hybrid (recommended)** |
|---|---|---|---|---|
| Capture scope | Browser tab DOM events only — misses native apps (Excel, Slack desktop, Terminal, design tools) | Only what's inside the tab itself; can't see other tabs or apps at all | Full OS-level: any app, any window, via accessibility APIs | Full OS-level **and** browser DOM precision, best of both |
| Install friction | Low — one click from a web store | Zero — but capability is too limited to deliver the core promise | Medium — a native installer/permission grant | Low-medium — thin installer, but progressive: browser-only works standalone too |
| Mic/system audio access | Possible via `getDisplayMedia` inside tab, but scoped to tab capture | Same limitation as extension, no OS-level audio | Full via `AVAudioEngine`/OS APIs | Full, via desktop shell |
| Local-first / offline capture | Yes, but data still lives inside browser storage sandbox | No — a web app fundamentally implies a server exists somewhere, undermines "local-first" positioning | Yes, natively | Yes, desktop shell owns local storage; extension streams into it |
| Matches the core promise ("record your actual day") | Partially — real days span multiple apps, not just the browser | No — can't fulfill the cross-app promise at all | Yes | **Yes, fully** |
| Effort to reach a working MVP | Low | Low, but ships a product that can't validate the actual thesis | High (accessibility API integration per OS) | Low to start (extension-only MVP), high later (desktop shell) |
| Distribution/discoverability | Chrome Web Store, easy | Just a URL, but the capability gap undermines word-of-mouth | Requires trust to install a native binary with accessibility/mic permissions | Both channels, staged |

### 1.2 Decision: **Hybrid, staged**

**End-state product identity:** a lightweight **desktop shell** (system-tray/menu-bar app, not a heavyweight always-open window) that owns OS-level capture (accessibility APIs, screen, mic), paired with an **optional browser extension** for high-fidelity DOM-level capture when the workflow touches web apps. The **review/export UI is a local web view** — served locally, not hosted — opened by the desktop shell in the user's default browser or an embedded webview. No account, no cloud server required for the core loop.

**Why not pure web app:** a web app can never see outside its own tab, which directly contradicts the core value proposition established in the spec — capturing a real, cross-app workday. This is disqualifying on capture scope alone, independent of the mic/OS access gap.

**Why not desktop-only from day one:** OS-level accessibility-API capture is genuinely higher effort and platform-fragmented (macOS Accessibility API, Windows UI Automation, Linux AT-SPI each need separate implementations). Sequencing a **browser-extension-only MVP first** lets us validate the harder, more novel parts of the thesis — event-based segmentation, verification-required export, narration capture — on the easiest capture surface, before paying the cost of native OS integration. This matches the phasing already agreed in the spec doc (Phase 1 browser-only → Phase 3 desktop).

**Tech choice for the eventual desktop shell:** Tauri over Electron — meaningfully smaller installer footprint and lower idle memory/CPU (important since this app is meant to sit quietly in a system tray during a whole workday of recording), and a Rust core is a better fit for OS accessibility-API bindings than an Electron/Node stack.

### 1.3 What "hassle-free, minimal effort" means concretely

Target: **from "I want to automate this" to a working, exported skill in under 5 minutes for a short task, with zero account creation and zero configuration before the first recording.**

Concrete commitments this implies:
- No sign-up/login gate before first use.
- One button to start recording — not a settings screen first.
- Narration is prompted contextually, never required, never blocks recording start.
- Segmentation runs automatically the moment recording stops — the user is never asked to manually mark boundaries as a precondition.
- Review is confirm/edit, not build-from-scratch — every segment arrives with an AI-drafted description and verification check already filled in.
- Export defaults to "just works" — the skill lands in the correct local directory for whichever agent runtime is detected on the machine, with no manual path configuration required.

---

## 2. Goals and Non-Goals

**Goals**
- Capture a real, possibly long, possibly cross-app workflow with ground-truth fidelity (not vision-inference).
- Turn that capture into reviewable, editable, self-verifying skills with minimal manual effort.
- Ship a standard-compliant `SKILL.md` that works, unmodified, in Claude Code / Codex / Goose / Antigravity / OpenCode.
- Keep the entire loop local-first, with cloud calls explicit, scoped, and minimal.

**Non-goals (for now)**
- Not building a general-purpose RPA/scripting platform — no support for conditional branching logic authored by hand, no visual flow-builder.
- Not building our own agent runtime — Tracer produces skills, it does not execute them. Replay is delegated to Claude Code/Codex/Goose/Antigravity/OpenCode/etc.
- Not targeting enterprise team/sharing features in the MVP (Phase 4 in the spec doc).
- Not attempting perfect fully-automatic segmentation — human review is a designed-in part of the loop, not a gap to eliminate.

---

## 3. High-Level User Journey

```mermaid
flowchart LR
    A[Install extension<br/>one click, no account] --> B[Click record icon]
    B --> C{Narrate?<br/>optional prompt}
    C -->|yes| D[Work + speak naturally]
    C -->|no / ignored| E[Work silently]
    D --> F[Click stop]
    E --> F
    F --> G[Local heuristic segmentation<br/>automatic, no user action]
    G --> H[Per-segment AI description<br/>background, progress shown]
    H --> I[Review UI opens<br/>segments pre-labeled]
    I --> J[Trim / merge / confirm<br/>one click per segment]
    J --> K[Export]
    K --> L[SKILL.md written to<br/>agent's skills directory]
```

Target time budget for a 2-minute task recording: install (30s, one-time) → record (2 min) → segmentation + AI description (10-20s background) → review (60-90s) → export (5s). Comfortably under 5 minutes end-to-end after the one-time install.

---

## 4. Technical Architecture

### 4.1 System Architecture (component view)

```mermaid
flowchart TB
    subgraph Client["User's Machine — local-first"]
        subgraph Shell["Desktop Shell (Tauri, system tray) — Phase 3+"]
            REC[Recorder Controller]
            OSCAP["OS Capture Module<br/>(Accessibility API / UI Automation / AT-SPI)"]
            AUDIO[Mic Capture + Local ASR]
            SCREEN[Screen Video Capture]
        end
        EXT["Browser Extension<br/>(DOM events via CDP / MutationObserver)<br/>— Phase 1 MVP"]
        STORE[("Local Event Store<br/>SQLite + video/audio files")]
        REDACT[Local Redaction Pass<br/>regex + small model, PII/secrets]
        SEG[Segmentation Engine<br/>heuristic boundary detection — no AI]
        AUTHDET[Auth Segment Detector<br/>login flow identification]
        REVIEW[Review UI<br/>local web view]
        EXPORT[SKILL.md Exporter]
    end
    subgraph Cloud["Optional, explicit, per-segment only"]
        VLM["VLM / LLM API<br/>segment description + synthesis"]
    end

    EXT -->|events, local socket| STORE
    OSCAP --> STORE
    AUDIO --> STORE
    SCREEN --> STORE
    STORE --> SEG
    SEG --> AUTHDET
    AUTHDET --> REDACT
    REDACT -->|redacted clip + events + transcript| VLM
    VLM -->|segment description, entities| SEG
    SEG --> REVIEW
    REVIEW --> EXPORT
    EXPORT -->|writes file| SKILLS[("~/.claude/skills/<br/>~/.codex/skills/<br/>~/.config/goose/skills/<br/>~/.agents/skills/ (Antigravity)<br/>~/.opencode/skills/ (OpenCode)")]
```

### 4.2 Record → Export Sequence

```mermaid
sequenceDiagram
    participant U as User
    participant B as Browser Extension (MVP)
    participant L as Local Store
    participant S as Segmentation Engine
    participant V as VLM API (cloud, optional)
    participant R as Review UI

    U->>B: Click "Record"
    B->>L: stream DOM events, tab/URL changes, timestamps
    Note over U,B: optional mic narration streamed in parallel (Phase 2)
    U->>B: Click "Stop"
    B->>S: trigger segmentation
    S->>L: read full event log
    S->>S: heuristic boundary detection<br/>(idle gaps, nav changes, repeated patterns)
    S->>L: read redacted segment clips
    S->>V: per-segment description request (parallel, small batches)
    V-->>S: segment description + candidate variable fields
    S->>S: cross-segment synthesis<br/>(repetition detection, merge, discard noise)
    S->>R: candidate segments + draft skills
    U->>R: trim / merge / confirm / edit description
    R->>R: draft verification block per confirmed segment
    U->>R: confirm & export
    R->>L: write SKILL.md
```

### 4.3 Data Model

```mermaid
erDiagram
    SESSION ||--o{ EVENT : contains
    SESSION ||--o{ SEGMENT : "segmented into"
    SEGMENT ||--o{ EVENT : groups
    SEGMENT ||--o| TRANSCRIPT_SPAN : "aligned to (Phase 2)"
    SEGMENT ||--o| SKILL : "may become"
    SEGMENT ||--o| AUTH_SEGMENT : "may be flagged as"
    SKILL ||--|| VERIFICATION_BLOCK : requires
    SKILL ||--o| BROWSER_SESSION_CONFIG : "specifies"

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
    TRANSCRIPT_SPAN {
        string text
        datetime start_ts
        datetime end_ts
    }
    SKILL {
        string name
        string skillmd_path
        json variable_fields
        json fixed_structure
    }
    BROWSER_SESSION_CONFIG {
        string mode "headful-preferred|headless-only|headful-required"
        string auth_detection "selector|url_pattern|cookie"
        string auth_fallback "wait-for-user|prompt-credentials|skip-auth"
        string auth_url
        string[] session_domains
    }
    VERIFICATION_BLOCK {
        string expected_state_description
        string check_type "text_present|element_visible|custom"
    }
```

### 4.4 Suggested Tech Stack

| Layer | Suggestion | Rationale |
|---|---|---|
| Browser extension | Manifest V3, TypeScript, CDP + MutationObserver | Standard, well-documented, matches Playwright/Selenium IDE prior art |
| Desktop shell (Phase 3+) | Tauri (Rust core + web-based UI) | Small footprint, low idle overhead for all-day recording, better native API bindings than Electron |
| Local event store | SQLite | Zero-config, embedded, fine for single-user local event logs |
| Segmentation heuristics | Local, no external dependency (plain code — idle-gap detection, sequence-diffing) | Must be fast and deterministic; this is explicitly the non-AI layer |
| Auth segment detection | Local heuristic (login form selectors, OAuth redirect patterns, SSO URL detection) | Deterministic, no AI needed; identifies auth flows during recording |
| Local ASR (Phase 2) | whisper.cpp or equivalent local model | Keeps narration transcription on-device by default |
| VLM/LLM calls | Pluggable provider interface (Claude, GPT, local model) | Avoid locking the OSS project to one vendor; user brings their own API key or runs local |
| Review UI | Local web view (React or similar), served from the extension/shell, not hosted | Consistent with local-first principle; no server to operate |
| Export target | `SKILL.md`, standard frontmatter schema | Matches Claude Code / Codex / Goose / Antigravity / OpenCode conventions directly |

### 4.5 Browser Session & Auth Layer — Technology Stack

This section specifies the technologies, APIs, and services required to implement the headful/headless browser session mode described in the spec doc (Section 8.5).

#### 4.5.1 Architecture Overview

```mermaid
flowchart TB
    subgraph RecordTime["Recording Phase"]
        CAP[Capture Layer] --> AUTHFLAG[Auth Flow Detector]
        AUTHFLAG -->|flags login segments| REVIEW_UI[Review UI]
        REVIEW_UI -->|user confirms auth segments| EXPORT_UI[Export Config]
    end
    subgraph ReplayTime["Replay Phase (agent runtime)"]
        SKILL_FILE[SKILL.md] --> AGENT[Agent Runtime]
        AGENT --> MODE_SELECT{Browser mode?}
        MODE_SELECT -->|headful|Scoped_CDP[Scoped chrome.debugger API]
        MODE_SELECT -->|headless| PW_LAUNCH[Playwright Launcher]
        Scoped_CDP --> AUTH_CHK{Auth check}
        PW_LAUNCH --> AUTH_CHK
        AUTH_CHK -->|authenticated| GATE_CHK{Write action?}
        GATE_CHK -->|yes| CONFIRM_GATE{Confirmation Gate}
        CONFIRM_GATE -->|confirmed| EXEC[Execute Step]
        CONFIRM_GATE -->|denied| ABORT[Abort Replay]
        GATE_CHK -->|no| EXEC
        AUTH_CHK -->|not authenticated| HANDSHAKE[Auth Handshake]
        HANDSHAKE -->|wait for user| USER_PROMPT[Prompt User & Open Headful Login]
        USER_PROMPT --> AUTH_POLL[Poll auth_detection]
        AUTH_POLL -->|session valid| GATE_CHK
    end
```

#### 4.5.2 Technology Stack

| Component | Technology / API | Purpose | Notes |
|---|---|---|---|
| **Headful browser connection** | Scoped `chrome.debugger` Extension API | Connect to active tabs securely within the extension session | Primary mechanism. Avoids opening TCP ports on localhost, eliminating DNS rebinding and local execution attacks. |
| **Headful connection (fallback)** | Chrome DevTools Protocol (CDP) via `--remote-debugging-port=9222` | Connect to existing Chrome/Chromium profile if extension-scoped API is blocked | Backup of last resort. Explicitly warns user of security liabilities before connecting. |
| **Headless browser launch** | Playwright (`playwright.chromium.launch()`) or Puppeteer | Launch a fresh browser context for automated execution without pre-existing state | Playwright preferred for cross-browser support (Chromium, Firefox, WebKit). |
| **Browser profile reuse (hybrid)** | Playwright persistent context (`launchPersistentContext`) with Chrome user data dir | Launch automation against the user's actual Chrome profile (cookies, storage) without needing the user's browser to be open | Path: `~/Library/Application Support/Google/Chrome/Default` (macOS), `%LOCALAPPDATA%\Google\Chrome\User Data\Default` (Windows). |
| **Auth state detection** | DOM queries via CDP `Runtime.evaluate` / Playwright `page.$()` | Check `auth_detection` rules: selector presence/absence, URL pattern, cookie existence | Rules stored in SKILL.md frontmatter; evaluated before first step and periodically during execution. |
| **Cookie inspection** | CDP `Network.getCookies` / Playwright `context.cookies()` | Check for session cookies on `session_domains` | Validates `cookie_exists[session_id]` type auth_detection rules. |
| **Auth-wait handshake** | WebSocket event bus (local, between agent and SkillTracer shell/extension) | Agent publishes "waiting for auth" → SkillTracer UI shows login prompt → user completes login → SkillTracer publishes "auth confirmed" → agent resumes | Protocol: JSON-RPC over local WebSocket (`ws://localhost:<port>/auth-handshake`). |
| **Temporary headful window for headless auth** | Playwright `browser.newContext({ headless: false })` | Open a visible window for the user to log in manually during headless runs | Captures cookies + localStorage via `storageState()` after manual login, then transfers to headless context. No credential autofill. |
| **Write action confirmation gates** | Agent runtime check rule (frontmatter config) | Interrupt replay and request human confirmation before executing write actions | Enforced by default for first 3 runs of a skill, then toggleable. |
| **OAuth/SSO redirect handling** | Playwright `page.waitForNavigation()` + URL pattern matching | Detect and follow OAuth redirect chains (e.g., app → IdP → callback → app) | Supports Google, Okta, Azure AD, Auth0 patterns; extensible via URL pattern config. |
| **Session state serialization** | Playwright `context.storageState()` → JSON (cookies + localStorage + sessionStorage) | After successful auth in temporary window, serialize state for injection into headless contexts on subsequent runs | Stored locally, encrypted at rest, scoped per-skill per-domain. |
| **Auth flow detection (recording time)** | Heuristic classifier over captured events | Identify login forms, OAuth redirects, MFA prompts, SSO chains during recording | Signals: form submissions to `/login`, `/auth`, `/oauth` paths; redirect chains across SSO domains. |
| **MFA/2FA handling** | Wait-for-user only (no automation of MFA) | When MFA is detected (TOTP input, push notification wait, SMS code field), agent pauses and prompts user | MFA is inherently interactive; automating it is blocked. |
| **Opt-in telemetry service** | Anonymized local client metrics | Aggregates and sends execution success/fail rates and boundary correction counts | Strict privacy policy, no sensitive code or PII transmitted, 100% opt-in. |
| **Hosted VLM Inference Proxy** | Hosted VLM API Endpoint with anonymous token | Minimal free tier for non-developer users (Priya) to bypass BYOK setup friction | Tightly-scoped, zero data-retention policy for VLM descriptions. |

#### 4.5.3 Auth Detection Rule Syntax

```yaml
# Examples of auth_detection rules in SKILL.md frontmatter:

# DOM-based: login form is absent = user is authenticated
auth_detection: element_absent[data-testid="login-form"]
auth_detection: element_absent[.login-container]
auth_detection: element_present[.user-avatar]

# URL-based: not on the login page
auth_detection: url_not_contains[/login]
auth_detection: url_contains[/dashboard]

# Cookie-based: session cookie exists
auth_detection: cookie_exists[session_id]
auth_detection: cookie_exists[_auth_token]

# Compound (all must pass):
auth_detection:
  - element_absent[.login-form]
  - cookie_exists[session_id]
```

#### 4.5.4 Runtime Integration Points (per agent runtime)

| Agent Runtime | How it consumes `browser_session` | Integration mechanism |
|---|---|---|
| **Claude Code** | Reads `browser_session` from SKILL.md frontmatter; launches Playwright or connects via CDP based on `mode` | MCP browser-control tool or built-in Playwright integration |
| **Codex** | Same SKILL.md frontmatter; Codex's own browser sandbox | Codex sandbox API + session injection |
| **Goose** | SKILL.md frontmatter parsed by Goose skill loader | Goose's tool-use framework; browser tool plugin |
| **Antigravity** | SKILL.md frontmatter read from `~/.agents/skills/`; Antigravity's Playwright MCP server handles browser session | Playwright MCP server (`browser_navigate`, `browser_click`, etc.); CDP connection for headful mode |
| **OpenCode** | SKILL.md frontmatter read from `~/.opencode/skills/` | OpenCode's tool/plugin framework; browser automation adapter |

---

## 5. Functional Requirements (by phase, detailed)

**Phase 1 — Browser MVP**
- FR1: Extension captures click target, input value, navigation, tab/window focus with millisecond timestamps.
- FR2: On "Stop," heuristic segmentation runs locally with no network call, producing candidate segment boundaries within a few seconds for a 10-minute session.
- FR3: Each candidate segment is sent, with its short video clip and event list, to a configured VLM for a text description — calls run in parallel, batched to control cost.
- FR4: Review UI renders all segments as cards on a timeline; user can trim, merge, split, edit description, discard, or confirm each.
- FR5: Confirmed segments generate a draft `SKILL.md` including a verification block; user can edit before export.
- FR6: Export writes the file to a local skills directory. In Phase 1, we focus validation exclusively on **Antigravity** (using custom Playwright controllers or Antigravity's own plugin structure) to prove the end-to-end auth handshake and execution loops before general deployment. Export auto-detection paths will cover `~/.agents/skills/` (Antigravity) as the primary target and `~/.opencode/skills/` (OpenCode) as the secondary target, with backup options for `~/.claude/skills/` (Claude Code), `~/.codex/skills/` (Codex), and `~/.config/goose/skills/` disabled or marked as experimental in Phase 1 until Antigravity validation is complete.
- FR7: During recording, the capture layer identifies authentication-related segments (login form interactions, OAuth redirects, SSO handshakes) and flags them as `auth_segment` in the event log.
- FR8: Review UI displays auth segments distinctly — the user can confirm these as "auth-required" markers rather than literal replay steps. Credentials observed during recording are never persisted in the skill.
- FR9: Export UI presents a **browser session mode selector** with three options:
  - **Headful (preferred):** Skill will connect to the user's existing browser via the scoped `chrome.debugger` API. Best when the workflow needs saved cookies/sessions.
  - **Headless (with auth wait):** Skill will launch a fresh browser, detect auth state, and pause for manual user login if needed.
  - **Headful (required):** Skill refuses to run in headless mode — always requires the user's live browser.
- FR10: Exported SKILL.md includes `browser_session` frontmatter block with `mode`, `auth_detection`, `auth_fallback` (always `wait-for-user`), `auth_url`, `session_domains`, and `requires_confirmation_gates: true` fields.
- FR11: UI prompts and records consent for audio narration before starting any recording session to handle legal wiretapping and Workplace Surveillance laws.
- FR12: SkillTracer supports a hosted-inference VLM proxy to bypass BYOK setup friction for non-developers (Priya).
- FR13: SkillTracer client provides an opt-in telemetry toggle to report success rates and boundary corrections securely and anonymously.

**Phase 2 — Verification + Voice**
- FR14: Mic audio captured as a parallel timestamped stream; local ASR produces a transcript.
- FR15: Transcript is sliced and aligned to segment boundaries after segmentation.
- FR16: A redaction pass flags likely secrets/PII in transcript and on-screen text before any cloud call, requiring user confirmation to proceed or auto-strips.
- FR17: Narration is parsed for corrective/meta-instruction patterns ("skip this," "redo that") and surfaced distinctly in the review UI from descriptive narration.
- FR18: Export is blocked until a verification block exists for the skill (auto-drafted, user-editable, but not removable).

**Phase 3 — Desktop Capture**
- FR12: Desktop shell captures OS-level accessibility events across arbitrary applications, not just the browser.
- FR13: Cross-app sessions (e.g., browser → spreadsheet → email) segment and synthesize correctly across the app-switch boundary.

---

## 6. Non-Functional Requirements

- **Privacy/locality:** no session data (video, audio, events, transcript) leaves the device without an explicit, session-scoped, user-visible action. Cloud calls are per-segment, not whole-session uploads. Telemetry is fully opt-in, anonymized, and strictly limited to success/failure rates and correction rates to protect privacy.
- **Performance:** capture overhead should not be perceptible during normal use (target: low single-digit % CPU overhead); local heuristic segmentation on a 10-minute session should complete in well under a minute; VLM description calls are parallelized so wall-clock wait scales with the slowest single segment, not the sum of all segments.
- **Offline capability:** recording and heuristic segmentation must work fully offline; only the per-segment description/synthesis pass requires network, and can be deferred/batched if offline at capture time.
- **No account requirement:** the core record → review → export loop must never require sign-up. Pluggable hosted proxy is access-keyless for basic trial runs.
- **Extensibility:** capture sources, LLM providers, and export targets should be pluggable, not hardcoded, to support open source contribution without touching the core.
- **Redaction disclaimer:** Local redaction is best-effort and does not provide an absolute corporate compliance guarantee for PII/secrets.
- **Audio Consent warning:** Mandatory user prompt before recording to address all-party audio consent and workplace surveillance rules.

---

## 7. Edge Cases & Failure Handling

| Case | Handling |
|---|---|
| User never narrates | Segmentation and description fall back entirely to event+video signal; no feature is blocked by narration absence |
| Segmentation produces a nonsensical boundary | Review UI trim/merge is the safety net; nothing is exported without explicit confirmation |
| VLM call fails or times out for a segment | Segment still appears in review with events/video only, description field empty and editable manually, session isn't lost |
| Recording captures a password field or visible secret | Redaction pass flags before any cloud call; user can strip the field or the whole segment before it's ever sent |
| Session spans an interruption (Slack ping mid-task) | Idle-gap and repeated-pattern heuristics are designed to treat this as a segment boundary or a mergeable gap, corrected in review if wrong |
| No agent runtime detected on the machine | Export still writes a standard `SKILL.md` to a user-chosen folder; directory auto-detection is a convenience, not a requirement |
| Headful mode requested but user's browser not running with CDP enabled | Agent attempts connection via extension's scoped `chrome.debugger` API. If that fails or requires whole-profile access, prompts user to relaunch Chrome with `--remote-debugging-port=9222` with a security warning. |
| Auth session expires mid-skill-replay | Agent re-checks `auth_detection` before critical steps; if session is lost, triggers the auth handshake again and pauses until re-authenticated |
| OAuth/SSO redirect loops during headless auth | Agent detects redirect cycles (same URL visited >3 times in 10s) and falls back to opening a temporary headful window for manual login |
| MFA/2FA prompt encountered during automated login | Agent never attempts to automate MFA — immediately enters wait-for-user mode and prompts for manual completion |
| Multiple agent runtimes detected (e.g., both Claude Code and Antigravity installed) | Export UI shows all validated runtimes and lets user choose one, several, or all; each gets a copy in its skills directory |
| Recording contains login across multiple domains (SSO chain) | Auth detector groups the entire redirect chain as a single auth segment; `session_domains` in the exported skill lists all domains in the chain |
| Agent navigates to a different/changed domain during replay | Write-action confirmation gates prevent execution of forms/buttons on unauthorized/changed domains, warning the user first. |

---

## 8. Open Questions (need a decision before build)

1. Which VLM/LLM provider(s) to support first — bring-your-own-key model, or bundle a default with usage limits?
2. Should Phase 1 review UI be a local web page served by the extension, or a separate lightweight local app even before the full Tauri desktop shell exists?
3. How aggressive should the redaction pass be by default — err toward over-flagging (more user confirmation clicks) or under-flagging (less friction, more risk)?
4. Repo structure: monorepo with per-layer packages, or separate repos per capture/segmentation/UI/export component?
5. Headful browser connection: should the default mechanism be `--remote-debugging-port` (requires Chrome relaunch) or the `chrome.debugger` extension API (no relaunch but limited to extension-controlled tabs)?
6. Session state serialization: should authenticated session state (cookies/storage) be cached locally for reuse across multiple replays of the same skill, or require fresh auth each time?
7. OpenCode skills directory: confirm the canonical path (`~/.opencode/skills/` assumed; needs verification with the OpenCode project).

---

## 9. Relationship to Spec Doc

This PRD implements the architecture and phasing already defined in `record-to-skill-spec.md` (Sections 8 and 11 in that document). The RICE prioritization and MoSCoW phase scoping there remain the source of truth for *what to build when*; this document is the source of truth for *how* — component boundaries, data model, and the form-factor decision.
