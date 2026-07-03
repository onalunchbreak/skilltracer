# SkillTracer Review UI implementation plan

Goal: Build the local Review UI layout and control logic for SkillTracer, enabling users to interactively review, trim, merge, split, edit, and confirm segmented recording events before exporting them as `SKILL.md` files.

Architecture:
- `src/extension/review.html`: Local UI file with dark-theme styling, using Inter/Outfit fonts, bento-style segment cards, and event timelines.
- `src/extension/review.js`: JavaScript logic managing the review state, event handling (trimming, merging, splitting, editing description, confirming), and DOM updates.
- `tests/review-ui.test.js`: DOM-based tests verifying the render structure and state transitions under JSDOM.

---

## Tasks

### Task 1: Scaffolding Review HTML and Script
Files:
- Create: `src/extension/review.html`
- Create: `src/extension/review.js`

One-action steps:
1. Scaffold `src/extension/review.html` with a base layout, premium dark styles, imports for Outfit/Inter fonts, and containers.
2. Scaffold `src/extension/review.js` with basic initialization logic and a rendering skeleton.
3. Commit the scaffolded files.

---

### Task 2: Implementing Segment Rendering and Timeline View
Files:
- Modify: `src/extension/review.html`
- Modify: `src/extension/review.js`

One-action steps:
1. Define a state structure in `review.js` holding a list of segments and their events.
2. Implement `renderSegments()` to dynamic-build HTML cards for segments, textareas for descriptions, timeline lists of events, and merge/trim/split buttons.
3. Connect a sample mock dataset on page load.

---

### Task 3: Interactive Segment Control Logic (Trim, Merge, Split, Edit, Confirm, Export)
Files:
- Modify: `src/extension/review.js`

One-action steps:
1. **Trimming events**: Add event listeners to remove individual events from a segment, updating timestamps.
2. **Merging segments**: Add control logic to merge segment `i` with segment `i + 1`, combining events and descriptions.
3. **Splitting segments**: Add control logic to split a segment at an event boundary, dividing events and inserting a new segment card.
4. **Description editing**: Listen to changes in the description textarea and update state accordingly.
5. **Approving segments**: Implement toggle confirmation/approved status.
6. **Export action**: Implement export trigger that outputs the verified segments state (e.g. via chrome message or event).

---

### Task 4: Writing DOM Integration Tests
Files:
- Create: `tests/review-ui.test.js`

One-action steps:
1. Write tests in `tests/review-ui.test.js` that load the HTML and JS, set up the JSDOM document body, call the initialization and rendering functions.
2. Test segment rendering: verify segments and events are present in the DOM.
3. Test trimming events: simulate clicking the trim button and assert that the event is removed from the DOM and state.
4. Test merging segments: click merge and verify adjacent segments combine.
5. Test splitting segments: click split and verify a new segment is spawned.
6. Test editing description: update textarea value and check state.
7. Test confirming: click approve and check state.
8. Run Jest to verify all tests pass.

---

### Task 5: Commit and Merge to master
One-action steps:
1. Commit the code on `feat/review-ui` branch.
2. Switch to `master`, merge `feat/review-ui` branch, and verify tests.
