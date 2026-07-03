# SkillTracer SKILL.md Exporter implementation plan

Goal: Build the `SKILL.md` exporter module for SkillTracer, translating segmented sessions and browser configurations into standard, executable `SKILL.md` files.

Architecture:
- `src/exporter/skill.js`: Logic to generate the formatted `SKILL.md` string with YAML frontmatter, steps, and verification block.
- `tests/skill-exporter.test.js`: Jest unit tests to verify frontmatter fields, markdown layout, step generation, and option fallbacks.

---

## Tasks

### Task 1: Create Git Branch
Files:
- None (command-line task)

One-action steps:
1. Create and checkout Git branch `feat/skill-exporter` from `master`.

---

### Task 2: Implement Exporter Module
Files:
- Create: `src/exporter/skill.js`

One-action steps:
1. Create `src/exporter/skill.js` exporting the function `generateSkillMarkdown(sessionData, options)`.
2. Parse inputs to handle `sessionData` both as a direct array of segments or as an object containing a `segments` array, along with `name` and `description`.
3. Format the YAML frontmatter with `name`, `description`, and `browser_session` configurations:
   - `mode` (e.g. `headful-preferred`, `headless-only`, `headful-required` or mapped `headful`)
   - `auth_detection`
   - `auth_fallback` (always `wait-for-user` per requirements)
   - `auth_url`
   - `session_domains` (rendered as YAML list if provided)
   - `requires_confirmation_gates` (boolean)
4. Generate the "# Steps" section mapping events in segments to step-by-step numbered steps containing types, descriptions, selectors, and values/URLs where applicable.
5. Generate the "# Verification" block at the end using details from options.

---

### Task 3: Implement Unit Tests
Files:
- Create: `tests/skill-exporter.test.js`

One-action steps:
1. Create `tests/skill-exporter.test.js` importing the exporter.
2. Write tests verifying the frontmatter keys and YAML syntax structure.
3. Write tests verifying that events (click, change, nav, scroll, etc.) map correctly to instructions with selectors and details.
4. Write tests checking default options (e.g., fallback values) and empty array edge cases.
5. Write tests verifying the verification block is correctly appended.

---

### Task 4: Execute Tests and Verify
Files:
- None (command-line task)

One-action steps:
1. Run Jest tests on the repository and verify that all tests pass, including the new exporter tests.

---

### Task 5: Merge feat/skill-exporter into master
Files:
- None (command-line task)

One-action steps:
1. Commit the changes to `feat/skill-exporter`.
2. Checkout `master`, merge `feat/skill-exporter`, and verify the test suite.
