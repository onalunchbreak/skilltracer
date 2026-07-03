# SkillTracer (Record-to-Skill)

> **Show it once. Run it anytime.**

[![Node.js Version](https://img.shields.io/badge/node-%3E%3D20.0.0-blue.svg)](https://nodejs.org/)
[![License MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
[![Tests Passing](https://img.shields.io/badge/tests-121%20passing-brightgreen.svg)](#development)
[![Platform Chrome](https://img.shields.io/badge/platform-Chrome%20%2F%20Chromium-orange.svg)](#quick-start)

An open-source, local-first tool that records your actual workflow — clicks, keystrokes, navigation, and optionally your voice — and converts it into standard `SKILL.md` files that AI agent runtimes (**Antigravity**, **OpenCode**, **Codex**, **Claude Code**, **Goose**) can execute.

---

## 5-Layer System Architecture

```mermaid
flowchart LR
    A["① CAPTURE\n(DOM Events Ext)"] --> B["② SEGMENTATION\n(Heuristics Engine)"]
    B --> C["③ AUTH DETECTION\n(Rule Evaluator)"]
    C --> D["④ REVIEW\n(Premium UI & WS Server)"]
    D --> E["⑤ DEPLOY & EXPORT\n(Standard SKILL.md)"]
```

1. **Capture**: Ground-truth capture of DOM events, selectors, values, navigation, and scroll.
2. **Segmentation**: Deterministic split on idle time gaps, domain switches, and explicit navigation.
3. **Auth Detection**: Heuristic detection of forms, redirects, and cookie state (e.g. `cookie_exists[]`).
4. **Review UI**: Scrubber timeline for trimming, splitting, merging, and approving segment descriptions.
5. **Deployment**: Automatic detection and copying to standard agent directories (e.g., `~/.agents/skills/`).

---

## Competitive Landscape

| Dimension | SkillForge | Codex Record | OpenAdapt | **SkillTracer** |
|---|---|---|---|---|
| **Capture Method** | Vision-only (sampled frames) | Structured OS events + video | Accessibility APIs + screenshots | **DOM/Accessibility events + video + narration** |
| **Cost** | Free record, metered extract | $20 - $200 / month | Free, OSS | **Free, OSS** |
| **Data Locality** | Cloud upload required | Cloud (OpenAI) | Local-first | **Local-first (Cloud-optional VLM)** |
| **Auth / Session** | None | None | None | **Headful / headless + WS auth handshake** |
| **Verification** | None | Field (un-enforced) | Feedback Loop | **Required at export, checked at replay** |

---

## Quick Start

### 1. Install Dependencies
Ensure you have Node.js 20+ installed. Clone the repository and install packages:
```bash
git clone https://github.com/builders-gita/projects/project-04.git skilltracer
cd skilltracer
npm install
```

### 2. Load the Chrome Extension
1. Open Google Chrome.
2. Navigate to `chrome://extensions/`.
3. Enable **Developer mode** (top-right toggle).
4. Click **Load unpacked** (top-left button).
5. Select the `src/extension/` directory of this project.

### 3. Record a Workflow
1. Click the **SkillTracer extension icon** in your toolbar.
2. Click **Start Recording**.
3. Do your task in the browser (e.g. log in, fill a form, navigate to settings).
4. Click **Stop Recording** in the extension popup.
5. Click **Review & Export** to open the local review timeline interface.

### 4. Review, Approve, and Export
1. Verify the split card boundaries. Trim noise events, merge adjacent cards, or split cards if necessary.
2. Toggle the **Approved** status on the cards you want to export.
3. Choose the browser session settings (e.g. Enable Confirmation Gates, configure `auth_detection` selector).
4. Click **Export SKILL.md** to write your new agent skill directly into your active runtime folder (defaults to `~/.agents/skills/`).

---

## Project Structure

```
project-04/
├── docs/
│   ├── specs/                  ← Functional design specifications
│   ├── prd/                    ← Product Requirements Document
│   └── skilltracer-complete-blueprint.md  ← Full consolidated project blueprint
├── src/
│   ├── auth/
│   │   ├── detector.js         ← Auth rule parser (cookie, DOM, url checks)
│   │   └── server.js           ← JSON-RPC WebSocket server (port 8080)
│   ├── exporter/
│   │   ├── skill.js            ← SKILL.md markdown text compiler
│   │   └── deploy.js           ← Runtime directory auto-deployer
│   ├── extension/
│   │   ├── manifest.json       ← Chrome extension manifest
│   │   ├── content.js          ← Event injection and selector capture script
│   │   ├── background.js       ← Session state coordinator
│   │   ├── popup.html/js       ← Premium dark-themed recording popup
│   │   └── review.html/js      ← Bento-grid drag-and-split review editor
│   ├── orchestrator/
│   │   └── index.js            ← Main pipeline runner (events → SKILL.md)
│   └── replay/
│       └── auditLog.js         ← Write-action audit logging framework
└── tests/                      ← Complete TDD unit & integration test suite
```

---

## SKILL.md Output Format

```markdown
---
name: update-profile
description: Updates the user profile email inside dashboard settings
browser_session:
  mode: headful-preferred
  auth_detection: element_present[.user-avatar]
  auth_fallback: wait-for-user
  auth_url: https://app.example.com/login
  session_domains:
    - app.example.com
  requires_confirmation_gates: true
---
# When to use
User requests to change, update, or edit their dashboard email address.

# Inputs (variable per run)
- email

# Steps
1. Navigate to https://app.example.com/dashboard
2. Click "a#settings-tab"
3. Click "input#email-input"
4. Enter value into "input#email-input"
5. Click "button#save-profile"

# Verification
Confirm that the selector ".toast-success" is present in the DOM.
```

---

## Programmatic API Usage

You can invoke the pipeline orchestrator directly in Node.js scripts:

```javascript
const { runPipeline } = require('./src/orchestrator');

const session = {
  sessionId: 'session_123',
  events: [
    { type: 'nav', url: 'https://app.com/login', timestamp: 1000 },
    { type: 'click', selector: 'input#user', timestamp: 2000 }
  ]
};

const options = {
  skillName: 'login-skill',
  skillDescription: 'Automatic login script',
  geminiApiKey: process.env.GEMINI_API_KEY,
  browserSession: {
    mode: 'headful-preferred',
    auth_detection: 'cookie_exists[session_token]'
  }
};

runPipeline(session, options).then((result) => {
  console.log('SKILL.md Generated Content:\n', result.skillMarkdown);
});
```

---

## Configuration Settings

The following parameters are supported in `browser_session` configurations:

| Parameter | Type | Allowed Values | Description |
|---|---|---|---|
| `mode` | `string` | `headful-preferred`, `headless-only`, `headful-required` | Defines the browser context launch behavior. |
| `auth_detection` | `string` | e.g. `cookie_exists[sid]`, `element_absent[.login-box]` | Rule string checked to verify authentication status. |
| `auth_fallback` | `string` | `wait-for-user` | Fallback behavior when authentication is missing. |
| `auth_url` | `string` | Fully-qualified URL | Address to navigate to when requiring login. |
| `session_domains` | `array` | list of domain strings | List of domains requiring cookie state preservation. |
| `requires_confirmation_gates` | `boolean` | `true`, `false` | Enable/disable human safety confirmation gates. |

---

## Development & Test Commands

Run the full Jest test suite containing 121 tests checking extensions, segmentations, exporters, servers, and handlers:

```bash
# Run unit & integration tests
npm test

# Run tests in watch mode
npx jest --watch
```

We follow a TDD-first development cycle. All new features must have comprehensive test coverage in the `tests/` folder. Ensure all tests are green before pushing modifications.

---

## Roadmap

| Phase | Core Deliverables | Target Status |
|---|---|---|
| **Phase 1 (MVP)** | Chrome Extension DOM capture, deterministic segmentation, Review UI, local WebSocket handshake | **Completed & Verified** |
| **Phase 2** | Whispering narration mic capture, transcript keyword variable parsing, secrets redaction | Planned |
| **Phase 3** | Desktop Tauri container capture, accessibility hooks, cross-app automation tracking | Planned |
| **Phase 4** | Skill registry registry database, team shared workspaces | Planned |

---

## License

This project is licensed under the MIT License.
