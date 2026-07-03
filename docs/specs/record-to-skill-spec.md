# Product Spec: Open Source Record-to-Skill — SkillTracer

**Doc type:** Product Spec / PRFAQ hybrid
**Status:** Draft v1
**Owner:** [you]
**Last updated:** July 2, 2026

---

## 1. Press Release (Working Backwards)

> **SkillTracer turns your actual workday into AI agent skills — no scripting, no subscription, no cloud upload.**
>
> Today, teaching an AI agent to do your repetitive work means either writing a script (developer-only) or describing your process in a prompt (imprecise, and most people can't articulate their own tacit workflow knowledge precisely enough for an LLM to replay it reliably). Existing "record your screen, get a skill" tools either infer everything from pixels after the fact — which breaks down past a minute or two of footage — or are locked to macOS, a paid subscription, and specific regions.
>
> SkillTracer is a free, open source, local-first tool that watches you work — your clicks, keystrokes, window changes, and optionally your spoken narration — and turns a full day (or a 10-minute task) into reviewable, editable, verifiable `SKILL.md` files compatible with Claude Code, Codex, Goose, Antigravity, OpenCode, and any other agent runtime that reads the emerging SKILL.md standard. Nothing leaves your machine unless you choose to share a skill.
>
> "I stopped trying to explain my expense-filing process to an agent in a paragraph. I just recorded myself doing it once, said out loud why I always pick 'reimbursable' for travel, and had a working skill in three minutes." — target user testimonial (aspirational)

**FAQ**
- *Who is this for?* Individual power users and small teams who do the same multi-app, multi-step tasks repeatedly and want to hand them to an agent without hiring a developer or trusting a SaaS vendor with screen recordings of their internal tools.
- *Why not just use Codex Record & Replay or SkillForge?* Codex is macOS-only, subscription-gated, excludes the EU/UK/CH at launch, and is closed-source. SkillForge is vision-only inference from sampled video frames, which is unreliable past short clips and gates extraction behind credits. SkillTracer is free, cross-platform, local-first, and open to community skill-quality contributions.
- *Why open source?* Trust (nobody wants their screen + voice leaving their machine without inspectable code), leverage (targeting the SKILL.md standard means instant interop with the whole agent ecosystem), and the hardest problems here — long-session segmentation, verification — are research-adjacent and benefit from a community, not a single vendor's roadmap.

---

## 2. Problem Statement (Jobs to Be Done)

**JTBD framing:**
> "When I've figured out how to do a repetitive task efficiently, I want to teach an agent to do it exactly the way I do it — including the judgment calls I make along the way — without having to write a script or precisely articulate tacit knowledge I've never had to put into words before, so that I can stop doing the task myself while trusting the agent won't silently do it wrong."

**Why this job is currently underserved — root causes identified in prior analysis:**

| Root cause | Why it matters | Where it shows up in competitors |
|---|---|---|
| Vision-only inference from sampled video frames | Loses exact click targets, misses fast actions, can't disambiguate visually similar elements | SkillForge's 4-pass frame-sampling pipeline |
| No structured ground-truth event capture | Forces the system to *guess* what was clicked instead of *knowing* | SkillForge (no accessibility-API or DOM-event layer) |
| Long-session degradation | Dense video processing is computationally prohibitive at length; uniform sampling loses information between frames | Both tools implicitly cap effective session length |
| No intent/tacit-knowledge channel | Clicks show *what*, never *why* — the exact information that separates a real reusable skill from a literal brittle macro | Neither tool supports narration capture |
| No verification step baked into the skill itself | Replay failures are silent; "steps extracted" ≠ "task actually completes" | Codex documents verification as a field, not a runtime guarantee; SkillForge has none |
| Platform/business-model gating | macOS-only + paid subscription (Codex); credit-metered SaaS (SkillForge) | Excludes most of the addressable market by design |

---

## 3. Market & Competitive Landscape

| | SkillForge | Codex Record & Replay | OpenAdapt (OSS) | **SkillTracer** |
|---|---|---|---|---|
| Capture method | Vision-only, sampled frames | Structured OS events + window content + video | OS accessibility APIs + screenshots | Structured events (DOM/accessibility) + video + **audio narration** |
| Platforms | Browser-based, any OS | macOS only | macOS/Windows | Cross-platform (browser ext. first, desktop via accessibility APIs second) |
| Cost | Free record, credit-metered extraction | Subscription-gated ($20-200/mo) | Free, OSS | Free, OSS |
| Data locality | Cloud upload required | Cloud (OpenAI infra) | Local-first | Local-first by default |
| Long-session handling | Degrades; no segmentation strategy disclosed | Session-length not documented; single-workflow framing | Not optimized for multi-hour demonstration | **Explicit segmentation pipeline** (core differentiator) |
| Voice/narration | None | None | None | **Core differentiator** |
| Output format | SKILL.md | SKILL.md (Codex-flavored) | Custom / training data | SKILL.md (standard-compliant) |
| Verification | None | Documented as a field in the skill | Evaluation-driven feedback (training loop, not runtime) | **Runtime verification pass, required at export** |
| Region/legal restrictions | None apparent | Excludes EEA/UK/Switzerland | None | None |

**Positioning:** SkillTracer does not compete on "AI watches a video and figures it out." It competes on **capture fidelity** (ground-truth events, not inference) and **verification** (a skill isn't done until it can check its own success) — the two things every current player treats as an afterthought.

---

## 4. Personas

**Primary — "Priya, Ops Generalist"**
Runs the same 6-step, 3-app process (CRM → spreadsheet → email) 15x/week. Not a developer. Has tried describing the process to ChatGPT/Codex in a prompt and it always misses the judgment calls ("skip this field if the account is enterprise tier"). Wants to *show*, not *write*.

**Secondary — "Dev, Automation-Curious Engineer"**
Comfortable with Playwright/Selenium already, but writing + maintaining scripts for every internal tool doesn't scale across a team. Wants a faster path from demonstration to a shareable, versionable skill file that non-engineers on the team can also generate.

**Tertiary — "Team Lead, wants to codify tribal knowledge"**
A specific person on the team is the only one who knows the "right" way to do a task. Wants that knowledge captured once, reviewed for correctness, and distributed as a skill the whole team's agents can use — without that person having to write documentation.

---

## 5. Product Principles (Tenets)

1. **Ground truth over inference.** If we can capture the actual event (DOM click target, accessibility-tree element, keystroke), we never ask a model to guess it from pixels. Video is a supplementary signal for disambiguation and verification, not the primary data source.
2. **Local-first, cloud-optional (with transparent, opt-in telemetry).** Recordings, audio, and event logs stay on-device by default. Any cloud LLM call is explicit, scoped to the minimum necessary content (a segment, not a full session), and disclosed to the user. To measure our North Star success metric, we implement opt-in, anonymized, and aggregated telemetry (only reporting success/failure of replays and segment corrections) without capturing sensitive user data.
3. **Human review is a feature, not a fallback.** Automatic segmentation and skill authoring will never be 100% reliable — the product must make reviewing, correcting, and confirming AI output fast rather than pretending the AI doesn't need checking.
4. **A skill isn't done until it can verify itself.** No skill exports without a success-check step. This is non-negotiable in the schema.
5. **Interoperate, don't reinvent.** Target the SKILL.md standard already consumed by Antigravity, OpenCode, Codex, and Claude Code. We focus on validation with Antigravity first to establish the standard, then OpenCode, Codex, and Claude Code.
6. **Narration is optional, never required, always valuable when present.** Design for silence as the default case; treat voice as a bonus signal that upgrades segment quality when the user chooses to use it. Users must be warned about local/corporate audio consent laws before recording.

---

## 6. North Star Metric & Success Metrics

**North Star Metric:** *Number of skills that replay successfully on the first attempt after being generated from a recording, without manual editing of the SKILL.md.*

This metric is measured locally and collected via opt-in, aggregated telemetry. The primary production goal is not absolute 100% execution perfection (an impossible target given dynamic Web UI variations) but **never silently wrong** — meaning verification checks always catch execution errors and fail-safe loudly, rather than proceeding under the assumption of success.

**Supporting metrics (by phase):**

| Metric | Phase 1 target | Phase 2 target |
|---|---|---|
| Median time from "hit record" to reviewed, exported skill | < 5 min for a 2-min recording | < 15 min for a 10-min session |
| % of auto-detected segment boundaries accepted without manual correction | ≥ 60% | ≥ 80% |
| % of exported skills that pass their own verification check on first replay | ≥ 70% | ≥ 85% (remainder must fail-safe loudly) |
| % of sessions where narration was used at least once | Track only (no target) | ≥ 30% (indicates the feature earns its keep) |

---

## 7. Core Problems to Solve (mapped to prior discussion)

### Problem A — Long-session digestion (5–10+ min real workflows)
Root cause: dense video processing doesn't scale; sampling loses inter-frame information; a long session isn't one workflow, it's several stitched together with dead time and interruptions.

**Solution, in short (full detail in Section 8):** never segment on video — segment on the structured event stream (idle gaps, app/window switches, URL changes, repeated-pattern detection), then run cheap, parallel, per-segment VLM calls on short clips, then a second synthesis pass over text summaries (not raw video) to detect cross-segment patterns (e.g., segment 3 and segment 11 are the same task with different inputs).

### Problem B — No voice/audio narration channel
Root cause: platform capability exists (`getDisplayMedia`, `ScreenCaptureKit`/`AVAudioEngine`) but no product has built the capture-sync-transcribe-align pipeline around it.

**Solution, in short:** capture mic audio as a timestamped parallel stream to the event log; align transcript to detected segments after the fact; treat narration as both documentation (why this step exists) and control signal (corrections, meta-instructions about replay behavior); run local ASR + redaction before any content leaves the device.

---

## 8. Solution Architecture

Four layers, designed to be independently buildable and testable.

### 8.1 Capture Layer
- **Browser:** extension using CDP / DOM MutationObserver — captures click target (full selector/XPath), input values, navigation, scroll, tab/window focus changes. Prior art: Playwright codegen, Selenium IDE.
- **Desktop:** OS accessibility APIs (macOS Accessibility API, Windows UI Automation, Linux AT-SPI) for element identity, not pixel coordinates. Prior art / potential dependency: OpenAdapt's existing macOS/Windows accessibility capture code.
- **Video:** continuous screen recording, timestamp-synced to the event log — supplementary signal only, used for VLM disambiguation and post-hoc verification, never the primary parser of "what happened."
- **Audio:** mic capture as a parallel timestamped stream. Local ASR (e.g., whisper.cpp) for transcription; live captions optional. The UI enforces a mandatory legal warning: "Audio recording requires consent of all parties in some jurisdictions. Ensure you are not capturing third-party voices without permission."
- **Redaction pass:** local regex + lightweight LLM pass over transcript and on-screen text before any segment is sent to a cloud model, flagging likely secrets/PII for user confirmation before inclusion. *Note: Redaction is a best-effort safety tool, not a corporate compliance guarantee.*

### 8.2 Segmentation Layer
1. Heuristic boundary detection over the **event log only** (no AI, deterministic, fast): idle gaps > N seconds, app/window switches, URL/domain changes, repeated-subsequence detection.
2. Per-segment VLM pass: short clip (20-60s) + its structured events + its aligned transcript → text description of the segment. Parallelizable, cheap, bounded context per call — this is what avoids the "computationally prohibitive" failure mode of whole-session video analysis.
3. Cross-segment synthesis pass: LLM reasons over the *text descriptions* (not raw video) of all segments to detect repetition (→ candidate skill with variable vs. fixed fields identified via diffing repeated segments), merge interrupted sequences, and discard noise/dead-time segments.

### 8.3 Review Layer (human-in-the-loop, first-class UI, not an afterthought)
- Timeline scrubber with auto-detected segments as cards.
- Per-card: jump to that point in the recording, trim/merge/split, edit auto-generated description, mark "this is a real skill" vs. "discard."
- Narration transcript editable inline, with detected corrections/meta-instructions highlighted for confirmation.

### 8.4 Verification & Export Layer
- Every skill requires a **verification block** before export: an expected end-state description (e.g., "a confirmation toast containing 'submitted' is visible") that a vision-capable model checks against the actual screen/state after each replay.
- Export target: standard `SKILL.md`. In Phase 1, we validate the end-to-end auth handshake and execution schema **exclusively with Antigravity** (using custom Playwright controllers or Antigravity's own plugin structure) to prove the design works, before expanding export pathways to OpenCode, Codex, and Claude Code. This prevents shipping unvalidated schema extensions that other runtimes might silently ignore.

### 8.5 Browser Session & Authentication Layer

Most real-world workflows happen inside authenticated web apps (internal tools, SaaS dashboards, CRMs). A generated skill must encode how authentication is handled at replay time, not assume a blank session.

**Two browser replay modes, user-selectable at export:**

1. **Headful (preferred):** Agent connects to the user's running browser session. To minimize security liabilities, the agent prefers the scoped `chrome.debugger` extension API (limited to the extension's own tabs and session context). Connecting to a raw debugging port (`--remote-debugging-port=9222`) is treated as a fallback of last resort, and requires explicit user opt-in and local warning since an open TCP port exposes a global attack surface.
2. **Headless (fallback):** Agent launches a fresh headless browser instance. If not authenticated, the agent navigates to `auth_url` and triggers the **auth handshake** (see below).

**Two distinct action trust levels:**
- **Read / Navigate Actions:** Reading DOM state, inspecting text, checking selectors. These are low-risk and executed automatically to verify state.
- **Write / Modify Actions:** Clicking submit/delete buttons, filling forms, modifying databases, sending messages. These are high-risk. By default, the agent enforces a **confirmation gate** on all write actions (prompting the user: "The skill wants to click 'Submit'. Proceed?") for the first 3 runs of a skill, after which the user can promote the skill to "Trusted" to bypass the gate.

**Auth handshake (wait-for-user only):**
To eliminate the massive security risk of credentials exposure (the agent auto-filling passwords on typo-squatted URLs or redirect chains gone wrong), **SkillTracer does not support auto-filling credentials from keychain storage.** The only auth fallback is `wait-for-user`. 
If unauthenticated at run start:
1. The agent pauses execution.
2. The agent launches a visible (headful) authentication window and prompts the user: *"Authentication required. Please log in manually in the opened browser window."*
3. The agent polls the `auth_detection` condition.
4. Once the user completes login, the agent closes the login window, transfers session cookies to the automation context, and resumes the skill.

**Schema fields (SKILL.md frontmatter):**
```yaml
browser_session:
  mode: headful-preferred | headless-only | headful-required
  auth_detection: <rule>          # e.g., element_absent[.login-form], url_not_contains[/login], cookie_exists[session_id]
  auth_fallback: wait-for-user | skip-auth
  auth_url: <login page URL>      # where to navigate if auth is needed
  session_domains:                 # domains whose cookies/state are required
    - expense-portal.com
    - sso.company.com
  requires_confirmation_gates: true # enforce confirmation on write actions
```

**Example schema (segment → skill):**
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

---

## 9. User Flow

1. User installs browser extension (+ optional desktop capture daemon).
2. Click "Record" → optional prompt: "describe what you're about to do" (primes narration habit, not required).
3. User performs their normal work, for as long as they want — 2 minutes or 2 hours.
4. User stops recording. Segmentation runs locally (event heuristics) then per-segment cloud/local LLM calls run in parallel.
5. Review UI opens with segment cards pre-populated. User trims/merges/confirms.
6. User selects which confirmed segments to export as skills (a session may yield 0, 1, or several skills).
7. Each exported skill includes an auto-drafted verification block, editable before final export.
8. Skill(s) written to the local skills directory or downloaded as `.md`, ready for Claude Code / Codex / Goose / Antigravity / OpenCode.

---

## 10. Feature Prioritization (RICE)

| Feature | Reach | Impact | Confidence | Effort | RICE Score | Phase |
|---|---|---|---|---|---|---|
| Browser DOM event capture | High | High | High | Medium | **High** | 1 (MVP) |
| Event-log-based segmentation (no AI) | High | High | High | Low | **Very High** | 1 (MVP) |
| Per-segment VLM description pass | High | High | Medium | Medium | **High** | 1 (MVP) |
| Review UI (trim/merge/confirm) | High | High | High | Medium | **High** | 1 (MVP) |
| SKILL.md export, standard-compliant | High | High | High | Low | **Very High** | 1 (MVP) |
| Headful/headless browser session mode in exported skills | High | High | High | Medium | **High** | 1 (MVP) |
| Auth-detection & wait-for-user handshake (no auto-fill) | High | Very High | Medium | Medium | **High** | 1 (MVP) |
| Write action confirmation gates + console audit logs | High | High | High | Medium | **High** | 1 (MVP) |
| Opt-in privacy-preserving success telemetry | High | Medium | High | Low | **High** | 1 (MVP) |
| Pluggable hosted-inference proxy (low-friction for Priya) | High | High | Medium | Medium | **High** | 1 (MVP) |
| Local mic capture + timestamped log | Medium | High | Medium | Low | High | 2 |
| Local ASR + transcript alignment | Medium | High | Medium | Medium | High | 2 |
| Narration-as-control-signal parsing | Medium | Medium | Low | Medium | Medium | 3 |
| Redaction pass (PII/secrets) | Medium | High | Medium | Medium | High | 2 |
| Verification block generation + runtime check | High | Very High | Medium | High | High | 2 |
| Desktop capture (accessibility APIs, macOS/Windows) | Medium | High | Medium | High | Medium | 3 |
| Cross-segment skill synthesis (repetition detection) | Medium | High | Medium | Medium | High | 2 |
| Team sharing / skill registry | Low (early) | Medium | Low | High | Low | 4 (later) |

---

## 11. MVP Scope (MoSCoW)

**Phase 1 — MVP (browser-only, no voice, manual verification editing)**
- Must: Chrome/Chromium extension, DOM event capture, event-based segmentation, per-segment VLM description, review UI, SKILL.md export; headful/headless browser session mode selection in exported skills; auth-detection schema fields in SKILL.md frontmatter; wait-for-user auth handshake protocol.
- Should: local storage of recordings/events by default; basic timeline scrubber; auto-detection of auth segments during recording; export to Antigravity (`~/.agents/skills/`) as the primary target and OpenCode (`~/.opencode/skills/`) as the secondary target, with support for Codex and Claude Code marked experimental or disabled in Phase 1 until Antigravity validation is complete.
- Won't (yet): desktop/OS-level capture, voice narration, automated verification runtime, team sharing.

**Phase 2 — Verification + Voice**
- Must: mic capture + local ASR + timestamp alignment; verification-block generation required at export; redaction pass before any cloud call.
- Should: narration-driven variable/fixed field detection; cross-segment repetition synthesis.

**Phase 3 — Desktop + Control-signal narration**
- Must: macOS/Windows accessibility-API capture (evaluate OpenAdapt integration/dependency vs. fork).
- Should: narration parsed for corrections and meta-instructions ("skip this when replaying").

**Phase 4 — Ecosystem**
- Could: skill registry/sharing, team review workflows, runtime replay analytics feeding back into segmentation quality.

---

## 12. Risks & Mitigations

| Risk | Mitigation |
|---|---|
| Segmentation heuristics produce noisy boundaries on messy real-world sessions | Human review layer is mandatory in UI, not optional; track % accepted-without-correction as a core metric to drive iteration |
| Users record secrets/PII in video or narration | Local-first default + redaction pass before any cloud LLM call; explicit confirmation UI before anything leaves device |
| VLM cost scales badly with very long sessions despite chunking | Per-segment calls are small and parallelizable; add a local/small-model pre-filter to skip clearly-idle or duplicate segments before any paid API call |
| SKILL.md format drifts as the standard evolves across Claude Code/Codex/Goose | Treat schema compliance as a maintained, versioned adapter layer, not hardcoded; track upstream spec changes |
| Desktop accessibility-API capture is high-effort and platform-fragmented | Sequence it to Phase 3, after browser-only MVP proves the segmentation+verification thesis; consider depending on OpenAdapt rather than rebuilding |
| Open source contributors fragment the segmentation/verification core with inconsistent quality | Keep the four architectural layers (capture/segmentation/review/verification) as clearly separated, independently testable modules with contribution guidelines per layer |

---

## 13. Open Source Strategy

- **License:** permissive (MIT or Apache-2.0) to maximize adoption and interop with the broader SKILL.md ecosystem; Apache-2.0 if patent-grant clarity matters given the OS-capture layer's proximity to platform APIs.
- **Repo structure:** separate packages per layer (`capture-browser-ext`, `capture-desktop`, `segmentation-engine`, `review-ui`, `skill-exporter`) so contributors can specialize without needing to understand the whole system — mirrors the architectural separation in Section 8.
- **Governance:** start BDFL (you) through MVP to keep architectural coherence while the core abstractions (event schema, segment schema, SKILL.md adapter) stabilize; move to a maintainers model once the schema is stable enough that plugin-style contributions (new capture sources, new export targets) don't require touching the core.
- **Distribution/leverage:** SKILL.md compliance is the growth lever — anyone using Claude Code, Codex, Goose, Antigravity, or OpenCode can consume output from day one with zero additional integration work on their part.

---

## 14. Roadmap (Now / Next / Later)

**Now (Phase 1, MVP):** Browser capture → event-based segmentation → review UI → SKILL.md export. Goal: prove the core thesis (ground-truth events + human review beats vision-only inference) on the narrowest possible surface area.

**Next (Phase 2):** Voice narration + verification-as-required-field + redaction. Goal: prove the two differentiators from this conversation — long-session segmentation quality and narration-driven intent capture — actually move the North Star metric.

**Later (Phase 3-4):** Desktop capture, control-signal narration parsing, skill registry/team sharing. Goal: expand surface area only after the core reliability thesis is validated on the MVP.

---

## Appendix: Key Terms
- **Segment:** a bounded, contiguous span of the recording corresponding to one discrete sub-task, detected via event-log heuristics before any video analysis.
- **Skill:** an exported, reviewed, verification-bearing `SKILL.md` file derived from one or more confirmed segments.
- **Ground-truth event:** a structured, exactly-known action (DOM click target, accessibility-tree element, keystroke) as opposed to a vision-inferred guess.
- **Verification block:** the required success-check description bundled with every exported skill, checked at runtime after replay.
- **Headful browser:** the user's existing, visible browser instance with saved cookies, credentials, extensions, and session state — connected via Chrome DevTools Protocol.
- **Headless browser:** a fresh, programmatically launched browser instance with no prior session context — the traditional automation default.
- **Auth handshake:** the blocking wait protocol where an agent pauses skill execution, prompts the user to authenticate, and resumes only after auth-detection confirms a valid session.
- **Auth segment:** a recording segment identified as a login/authentication flow, which is converted to an auth-detection rule rather than literal replay steps (credentials are never baked into skills).
