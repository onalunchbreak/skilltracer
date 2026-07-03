# SkillTracer VLM Descriptor Module implementation plan

Goal: Build a lightweight Node.js module that calls the Google AI Studio Gemini API (1.5/3.5 Flash) via native `fetch` to generate structured JSON summaries and intent descriptions of browser keyframes.

Architecture: A Node.js module `src/vlm/descriptor.js` that exports a `describeStep(event, beforeImageBase64, afterImageBase64, apiKey, options)` function. It uses the official Google REST API with native JSON schema configuration to ensure structured, typed outputs.

Tech stack: Node.js (native `fetch`), Jest.

---

## Tasks

### Task 1: API Request Scaffolding & Schema Enforcement
Files:
- Create: `src/vlm/descriptor.js`
- Create: `tests/vlm-descriptor.test.js`

One-action steps:
1. Write a failing test to verify that `describeStep` constructs the correct payload (including base64 images and JSON Schema config) and returns the structured JSON output.
   File: `tests/vlm-descriptor.test.js`
   ```javascript
   const { describeStep } = require('../src/vlm/descriptor');

   // Mock global fetch
   global.fetch = jest.fn();

   test('describeStep sends correct Gemini API payload and parses response schema', async () => {
     const mockResponse = {
       candidates: [{
         content: {
           parts: [{
             text: JSON.stringify({
               description: 'Clicked the submit button',
               action_intent: 'Submit the expense form',
               ui_state_after: 'Form submitted and loading indicator shown'
             })
           }]
         }
       }]
     };

     global.fetch.mockResolvedValueOnce({
       ok: true,
       json: async () => mockResponse
     });

     const event = { type: 'click', selector: 'button#submit', value: 'Submit' };
     const beforeImg = 'base64imagebefore123';
     const afterImg = 'base64imageafter456';
     const apiKey = 'test-api-key-abc';

     const result = await describeStep(event, beforeImg, afterImg, apiKey);

     expect(global.fetch).toHaveBeenCalledWith(
       expect.stringContaining('https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=test-api-key-abc'),
       expect.objectContaining({
         method: 'POST',
         headers: { 'Content-Type': 'application/json' },
         body: expect.any(String)
       })
     );

     // Verify body structure has schema config and base64 parts
     const body = JSON.parse(global.fetch.mock.calls[0][1].body);
     expect(body.generationConfig.responseMimeType).toBe('application/json');
     expect(body.contents[0].parts[1].inlineData.data).toBe(beforeImg);
     expect(body.contents[0].parts[2].inlineData.data).toBe(afterImg);

     expect(result.description).toBe('Clicked the submit button');
     expect(result.action_intent).toBe('Submit the expense form');
   });
   ```
2. Run it, confirm it fails.
   Command: `npx jest tests/vlm-descriptor.test.js`
   Expected output: `TypeError: describeStep is not a function` or test fails.
3. Write the minimal code to parse parameters, make the POST request, and parse response JSON.
   File: `src/vlm/descriptor.js`
   ```javascript
   async function describeStep(event, beforeImageBase64, afterImageBase64, apiKey, options = {}) {
     if (!apiKey) throw new Error('API Key is required');
     
     const model = options.model || 'gemini-1.5-flash';
     const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
     
     const prompt = `You are a web automation recording assistant.
Based on the user's interaction event, explain the action intent and the transition.
Event: ${JSON.stringify(event)}`;

     const parts = [
       { text: prompt }
     ];

     if (beforeImageBase64) {
       parts.push({
         inlineData: {
           mimeType: 'image/jpeg',
           data: beforeImageBase64
         }
       });
     }

     if (afterImageBase64) {
       parts.push({
         inlineData: {
           mimeType: 'image/jpeg',
           data: afterImageBase64
         }
       });
     }

     const body = {
       contents: [{ parts }],
       generationConfig: {
         responseMimeType: 'application/json',
         responseSchema: {
           type: 'OBJECT',
           properties: {
             description: { type: 'STRING', description: 'Friendly localized summary of the action.' },
             action_intent: { type: 'STRING', description: 'Logical intent or goal of the user action.' },
             ui_state_after: { type: 'STRING', description: 'Visual change in UI after the action.' }
           },
           required: ['description', 'action_intent', 'ui_state_after']
         }
       }
     };

     const res = await fetch(url, {
       method: 'POST',
       headers: { 'Content-Type': 'application/json' },
       body: JSON.stringify(body)
     });

     if (!res.ok) {
       const text = await res.text();
       throw new Error(`Gemini API error: ${res.status} - ${text}`);
     }

     const data = await res.json();
     const textResponse = data.candidates[0].content.parts[0].text;
     return JSON.parse(textResponse);
   }

   module.exports = { describeStep };
   ```
4. Run the test, confirm it passes.
   Command: `npx jest tests/vlm-descriptor.test.js`
   Expected output: `PASS  tests/vlm-descriptor.test.js`
5. Commit.
   Command: `git add . && git commit -m "feat(vlm): implement Gemini API calling module with response schema"`
