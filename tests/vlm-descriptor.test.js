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
    expect.stringContaining('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=test-api-key-abc'),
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
