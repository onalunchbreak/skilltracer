# SkillTracer Extension Capture Layer implementation plan

Goal: Build the Manifest V3 browser extension to capture ground-truth user interaction events (clicks, inputs, navigation, scroll, focus) with millisecond timestamps.

Architecture: A content script monitors the DOM for events and forwards them to a background service worker. The service worker accumulates events in local memory and streams them to SQLite/storage via message passing, filtering out password inputs to secure credentials.

Tech stack: Vanilla JavaScript, Chrome Extension Manifest V3, Web APIs (MutationObserver, events).

---

## Tasks

### Task 1: Extension Scaffold
Files:
- Create: `src/extension/manifest.json`
- Create: `src/extension/background.js`
- Create: `src/extension/content.js`
- Create: `src/extension/popup.html`
- Create: `src/extension/popup.js`
- Create: `tests/extension-scaffold.test.js`

One-action steps:
1. Write a failing test to verify files exist and manifest is valid JSON.
   File: `tests/extension-scaffold.test.js`
   ```javascript
   const fs = require('fs');
   const path = require('path');

   test('manifest.json exists and is valid Manifest V3', () => {
     const manifestPath = path.join(__dirname, '../src/extension/manifest.json');
     expect(fs.existsSync(manifestPath)).toBe(true);
     const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
     expect(manifest.manifest_version).toBe(3);
     expect(manifest.name).toBe('SkillTracer');
   });
   ```
2. Run the test and confirm it fails.
   Command: `npx jest tests/extension-scaffold.test.js` (or mock-run showing failure: Jest not installed/files missing).
   Expected output: `ENOENT: no such file or directory` or test fails.
3. Write the minimal code to make it pass.
   File: `src/extension/manifest.json`
   ```json
   {
     "manifest_version": 3,
     "name": "SkillTracer",
     "version": "1.0.0",
     "description": "Captures ground-truth user actions for SkillTracer.",
     "permissions": ["activeTab", "debugger", "storage"],
     "background": {
       "service_worker": "background.js"
     },
     "content_scripts": [
       {
         "matches": ["<all_urls>"],
         "js": ["content.js"],
         "run_at": "document_start"
       }
     ],
     "action": {
       "default_popup": "popup.html"
     }
   }
   ```
   File: `src/extension/background.js`
   ```javascript
   console.log('SkillTracer Service Worker Initialized');
   ```
   File: `src/extension/content.js`
   ```javascript
   console.log('SkillTracer Content Script Injected');
   ```
   File: `src/extension/popup.html`
   ```html
   <!DOCTYPE html>
   <html>
   <head>
     <meta charset="utf-8">
     <style>
       body { width: 200px; font-family: sans-serif; padding: 10px; margin: 0; }
       button { width: 100%; padding: 8px; margin-top: 5px; }
     </style>
   </head>
   <body>
     <h3>SkillTracer</h3>
     <button id="record-btn">Start Recording</button>
     <script src="popup.js"></script>
   </body>
   </html>
   ```
   File: `src/extension/popup.js`
   ```javascript
   document.getElementById('record-btn').addEventListener('click', () => {
     console.log('Record button clicked');
   });
   ```
4. Run the test, confirm it passes.
   Command: `npx jest tests/extension-scaffold.test.js`
   Expected output: `PASS  tests/extension-scaffold.test.js`
5. Commit.
   Command: `git add . && git commit -m "feat(extension): scaffold Manifest V3 shell scripts"`

---

### Task 2: DOM Interaction Capturing (Clicks & Input Changes)
Files:
- Modify: `src/extension/content.js`
- Create: `tests/content-capture.test.js`

One-action steps:
1. Write a failing test to verify click and input events are captured with CSS selectors and timestamps.
   File: `tests/content-capture.test.js`
   ```javascript
   /**
    * @jest-environment jsdom
    */
   const fs = require('fs');
   const path = require('path');

   // Mock chrome.runtime.sendMessage
   global.chrome = {
     runtime: {
       sendMessage: jest.fn()
     }
   };

   // Load content script
   const contentScriptCode = fs.readFileSync(path.join(__dirname, '../src/extension/content.js'), 'utf8');

   test('captures click event and extracts CSS selector', () => {
     document.body.innerHTML = '<div class="container"><button id="submit-btn">Click Me</button></div>';
     
     // Inject code
     eval(contentScriptCode);

     const button = document.getElementById('submit-btn');
     button.click();

     expect(chrome.runtime.sendMessage).toHaveBeenCalledWith(
       expect.objectContaining({
         type: 'click',
         selector: '#submit-btn'
       })
     );
   });
   ```
2. Run it, confirm it fails.
   Command: `npx jest tests/content-capture.test.js`
   Expected output: `eval(contentScriptCode)` runs but `chrome.runtime.sendMessage` is never called.
3. Write the minimal content script code to capture clicks and inputs (preventing capture on password inputs to avoid leaks).
   File: `src/extension/content.js`
   ```javascript
   // Helper to generate a unique CSS selector
   function getCssSelector(el) {
     if (!(el instanceof Element)) return '';
     let path = [];
     while (el && el.nodeType === Node.ELEMENT_NODE) {
       let selector = el.nodeName.toLowerCase();
       if (el.id) {
         selector += '#' + el.id;
         path.unshift(selector);
         break; // ID is unique, stop climbing
       } else {
         let sib = el, nth = 1;
         while (sib = sib.previousElementSibling) {
           if (sib.nodeName.toLowerCase() === el.nodeName.toLowerCase()) nth++;
         }
         if (nth > 1) selector += `:nth-of-type(${nth})`;
       }
       path.unshift(selector);
       el = el.parentElement;
     }
     return path.join(' > ');
   }

   // Listening to click actions
   document.addEventListener('click', (e) => {
     // Ignore password fields if target is inside one
     if (e.target.tagName === 'INPUT' && e.target.type === 'password') return;

     const eventData = {
       source: 'browser',
       type: 'click',
       timestamp: Date.now(),
       selector: getCssSelector(e.target),
       value: e.target.innerText || e.target.value || ''
     };

     chrome.runtime.sendMessage(eventData);
   }, true);

   // Listening to inputs changes
   document.addEventListener('change', (e) => {
     if (e.target.tagName === 'INPUT' && e.target.type === 'password') return;

     const eventData = {
       source: 'browser',
       type: 'change',
       timestamp: Date.now(),
       selector: getCssSelector(e.target),
       value: e.target.value
     };

     chrome.runtime.sendMessage(eventData);
   }, true);
   ```
4. Run the test, confirm it passes.
   Command: `npx jest tests/content-capture.test.js`
   Expected output: `PASS  tests/content-capture.test.js`
5. Commit.
   Command: `git add . && git commit -m "feat(extension): implement ground-truth click and change DOM capture"`

---

### Task 3: Focus & Scroll State Monitoring
Files:
- Modify: `src/extension/content.js`
- Modify: `tests/content-capture.test.js`

One-action steps:
1. Write a failing test to verify scroll position and focus events are forwarded.
   File: `tests/content-capture.test.js` (append tests)
   ```javascript
   test('captures focus event on elements', () => {
     document.body.innerHTML = '<input id="input-field" type="text" />';
     const input = document.getElementById('input-field');
     
     // Trigger focus
     const event = new Event('focus');
     input.dispatchEvent(event);

     expect(chrome.runtime.sendMessage).toHaveBeenCalledWith(
       expect.objectContaining({
         type: 'focus',
         selector: '#input-field'
       })
     );
   });
   ```
2. Run it, confirm it fails.
   Command: `npx jest tests/content-capture.test.js`
   Expected output: `focus` test fails because content script lacks focus listeners.
3. Write minimal code to capture focus and throttle scroll events.
   File: `src/extension/content.js` (append listeners)
   ```javascript
   // Capture focus/blur actions globally
   document.addEventListener('focus', (e) => {
     if (e.target.tagName === 'INPUT' && e.target.type === 'password') return;

     const eventData = {
       source: 'browser',
       type: 'focus',
       timestamp: Date.now(),
       selector: getCssSelector(e.target)
     };
     chrome.runtime.sendMessage(eventData);
   }, true);

   // Throttle Scroll events to avoid noise
   let scrollTimeout;
   window.addEventListener('scroll', () => {
     clearTimeout(scrollTimeout);
     scrollTimeout = setTimeout(() => {
       const eventData = {
         source: 'browser',
         type: 'scroll',
         timestamp: Date.now(),
         value: `${window.scrollX},${window.scrollY}`
       };
       chrome.runtime.sendMessage(eventData);
     }, 150);
   }, true);
   ```
4. Run the test, confirm it passes.
   Command: `npx jest tests/content-capture.test.js`
   Expected output: `PASS  tests/content-capture.test.js`
5. Commit.
   Command: `git add . && git commit -m "feat(extension): add focus capturing and throttled scroll events"`

---

### Task 4: Background Event Streamer & Recording State Control
Files:
- Modify: `src/extension/background.js`
- Create: `tests/background-stream.test.js`

One-action steps:
1. Write a failing test to verify service worker holds events in memory when recording is active.
   File: `tests/background-stream.test.js`
   ```javascript
   const fs = require('fs');
   const path = require('path');

   // Mock chrome storage
   global.chrome = {
     storage: {
       local: {
         set: jest.fn(),
         get: jest.fn((key, cb) => cb({ isRecording: true }))
       }
     }
   };

   const backgroundCode = fs.readFileSync(path.join(__dirname, '../src/extension/background.js'), 'utf8');

   test('background worker accumulates events when recording is active', () => {
     let messageHandler;
     global.chrome.runtime = {
       onMessage: {
         addListener: (fn) => { messageHandler = fn; }
       }
     };

     eval(backgroundCode);

     // Send mock capture event
     messageHandler({ type: 'click', selector: '#test' });

     // Verify event added to internal memory
     expect(global.getAccumulatedEvents().length).toBe(1);
     expect(global.getAccumulatedEvents()[0].selector).toBe('#test');
   });
   ```
2. Run it, confirm it fails.
   Command: `npx jest tests/background-stream.test.js`
   Expected output: `getAccumulatedEvents is not defined` or test fails.
3. Write minimal service worker state tracking code.
   File: `src/extension/background.js`
   ```javascript
   let isRecording = false;
   let accumulatedEvents = [];

   // Expose interface for testing environment
   if (typeof global !== 'undefined') {
     global.getAccumulatedEvents = () => accumulatedEvents;
   }

   chrome.storage.local.get(['isRecording'], (result) => {
     isRecording = !!result.isRecording;
   });

   chrome.storage.onChanged.addListener((changes) => {
     if (changes.isRecording) {
       isRecording = changes.isRecording.newValue;
       if (isRecording) {
         accumulatedEvents = []; // reset log on fresh start
         console.log('Recording started...');
       } else {
         console.log('Recording stopped. Total events captured:', accumulatedEvents.length);
         chrome.storage.local.set({ lastRecordedSession: accumulatedEvents });
       }
     }
   });

   chrome.runtime.onMessage.addListener((message) => {
     if (!isRecording) return;
     accumulatedEvents.push(message);
   });
   ```
4. Run the test, confirm it passes.
   Command: `npx jest tests/background-stream.test.js`
   Expected output: `PASS  tests/background-stream.test.js`
5. Commit.
   Command: `git add . && git commit -m "feat(extension): implement background service worker event accumulation"`
