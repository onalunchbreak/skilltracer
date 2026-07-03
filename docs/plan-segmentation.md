# SkillTracer Segmentation Engine implementation plan

Goal: Build a local, deterministic, event-based segmentation engine that splits raw captured browser interaction event streams into discrete, coherent sub-task segments.

Architecture: A Node.js module `src/segmentation/engine.js` that exposes a `segmentSession(events, options)` function. It uses heuristic rules (idle gaps > N seconds, domain/URL switches, form submission boundaries) to define segment boundaries without calling external AI models.

Tech stack: Node.js, Jest.

---

## Tasks

### Task 1: Heuristic Idle-Gap Boundary Detection
Files:
- Create: `src/segmentation/engine.js`
- Create: `tests/segmentation-engine.test.js`

One-action steps:
1. Write a failing test to verify that idle gaps exceeding a configured threshold (e.g., 5 seconds) split events into separate segments.
   File: `tests/segmentation-engine.test.js`
   ```javascript
   const { segmentSession } = require('../src/segmentation/engine');

   test('segments event stream on idle gaps greater than threshold', () => {
     const events = [
       { type: 'click', timestamp: 1000, selector: 'button#one' },
       { type: 'change', timestamp: 2000, selector: 'input#name', value: 'Alice' },
       // 6-second gap (exceeds default 5s threshold)
       { type: 'click', timestamp: 8000, selector: 'button#submit' },
       { type: 'click', timestamp: 9000, selector: 'button#confirm' }
     ];

     const segments = segmentSession(events, { idleThresholdMs: 5000 });
     
     expect(segments.length).toBe(2);
     expect(segments[0].events.length).toBe(2);
     expect(segments[1].events.length).toBe(2);
     expect(segments[1].events[0].selector).toBe('button#submit');
   });
   ```
2. Run it, confirm it fails.
   Command: `npx jest tests/segmentation-engine.test.js`
   Expected output: `TypeError: segmentSession is not a function` or test fails.
3. Write the minimal segmentation code using timestamp differences to pass.
   File: `src/segmentation/engine.js`
   ```javascript
   function segmentSession(events, options = {}) {
     if (!events || events.length === 0) return [];
     
     const idleThresholdMs = options.idleThresholdMs || 10000; // default 10s
     const segments = [];
     let currentSegmentEvents = [events[0]];
     
     for (let i = 1; i < events.length; i++) {
       const prevEvent = events[i - 1];
       const currEvent = events[i];
       const timeDiff = currEvent.timestamp - prevEvent.timestamp;
       
       if (timeDiff > idleThresholdMs) {
         segments.push({
           id: `seg-${segments.length + 1}`,
           start_ts: currentSegmentEvents[0].timestamp,
           end_ts: currentSegmentEvents[currentSegmentEvents.length - 1].timestamp,
           events: currentSegmentEvents
         });
         currentSegmentEvents = [];
       }
       currentSegmentEvents.push(currEvent);
     }
     
     if (currentSegmentEvents.length > 0) {
       segments.push({
         id: `seg-${segments.length + 1}`,
         start_ts: currentSegmentEvents[0].timestamp,
         end_ts: currentSegmentEvents[currentSegmentEvents.length - 1].timestamp,
         events: currentSegmentEvents
       });
     }
     
     return segments;
   }

   module.exports = { segmentSession };
   ```
4. Run the test, confirm it passes.
   Command: `npx jest tests/segmentation-engine.test.js`
   Expected output: `PASS  tests/segmentation-engine.test.js`
5. Commit.
   Command: `git add . && git commit -m "feat(segmentation): implement deterministic idle-gap boundary detection"`

---

### Task 2: Navigation & Domain Switches
Files:
- Modify: `src/segmentation/engine.js`
- Modify: `tests/segmentation-engine.test.js`

One-action steps:
1. Write a failing test to verify that navigation changes (change in domain/URL) trigger a new segment boundary even if the time difference is small.
   File: `tests/segmentation-engine.test.js` (append test)
   ```javascript
   test('segments event stream when navigation / domain change is observed', () => {
     const events = [
       { type: 'click', timestamp: 1000, selector: 'a#login', url: 'https://site.com/home' },
       { type: 'nav', timestamp: 1500, url: 'https://auth.provider.com/login' },
       { type: 'change', timestamp: 2000, selector: 'input#username', url: 'https://auth.provider.com/login' }
     ];

     const segments = segmentSession(events, { idleThresholdMs: 5000 });
     
     expect(segments.length).toBe(2);
     expect(segments[0].events[0].selector).toBe('a#login');
     expect(segments[1].events[0].type).toBe('nav');
   });
   ```
2. Run it, confirm it fails.
   Command: `npx jest tests/segmentation-engine.test.js`
   Expected output: `Expected: 2, Received: 1`
3. Write minimal code in `src/segmentation/engine.js` to cut boundaries on `nav` events or url domain changes.
   File: `src/segmentation/engine.js`
   ```javascript
   function getDomain(urlStr) {
     try {
       return new URL(urlStr).hostname;
     } catch (e) {
       return '';
     }
   }

   function segmentSession(events, options = {}) {
     if (!events || events.length === 0) return [];
     
     const idleThresholdMs = options.idleThresholdMs || 10000;
     const segments = [];
     let currentSegmentEvents = [events[0]];
     
     for (let i = 1; i < events.length; i++) {
       const prevEvent = events[i - 1];
       const currEvent = events[i];
       const timeDiff = currEvent.timestamp - prevEvent.timestamp;
       
       let triggerBoundary = false;
       
       // 1. Idle gap trigger
       if (timeDiff > idleThresholdMs) {
         triggerBoundary = true;
       }
       
       // 2. Navigation event trigger
       if (currEvent.type === 'nav') {
         triggerBoundary = true;
       }
       
       // 3. Domain switch trigger (if url changes domain)
       if (prevEvent.url && currEvent.url && getDomain(prevEvent.url) !== getDomain(currEvent.url)) {
         triggerBoundary = true;
       }
       
       if (triggerBoundary) {
         segments.push({
           id: `seg-${segments.length + 1}`,
           start_ts: currentSegmentEvents[0].timestamp,
           end_ts: currentSegmentEvents[currentSegmentEvents.length - 1].timestamp,
           events: currentSegmentEvents
         });
         currentSegmentEvents = [];
       }
       currentSegmentEvents.push(currEvent);
     }
     
     if (currentSegmentEvents.length > 0) {
       segments.push({
         id: `seg-${segments.length + 1}`,
         start_ts: currentSegmentEvents[0].timestamp,
         end_ts: currentSegmentEvents[currentSegmentEvents.length - 1].timestamp,
         events: currentSegmentEvents
       });
     }
     
     return segments;
   }

   module.exports = { segmentSession };
   ```
4. Run the test, confirm it passes.
   Command: `npx jest tests/segmentation-engine.test.js`
   Expected output: `PASS  tests/segmentation-engine.test.js`
5. Commit.
   Command: `git add . && git commit -m "feat(segmentation): cut boundaries on navigation and domain switches"`
