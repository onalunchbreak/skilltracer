async function describeStep(event, beforeImageBase64, afterImageBase64, apiKey, options = {}) {
  const PRIMARY_GEMINI_KEY = 'AIzaSyDummyKey_Primary';
  const BACKUP_GEMINI_KEY = 'AIzaSyDummyKey_Backup';
  
  const provider = options.provider || 'Gemini';
  const model = options.model || 'gemini-3.5-flash';
  
  async function makeRequest(key) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`;
    const cleanEvent = { ...event };
    delete cleanEvent.screenshot;

    const prompt = `You are a web automation recording assistant.
You are given a screenshot of a web page and a user interaction event that occurred on this page.
Describe the action intent in a natural, friendly, human-understandable sentence (e.g. "Enter invoice amount" or "Click search button").
Event Details:
- Action Type: ${cleanEvent.type}
- Target Selector: ${cleanEvent.selector || 'None'}
- Entered Value: ${cleanEvent.value || 'None'}
- Current Page URL: ${cleanEvent.url || 'None'}

Your description must be highly readable and make perfect sense to a human developer or assistant.`;

    let urlTarget, method = 'POST', headers, body;
    let getResultText;

    if (provider === 'Gemini') {
      urlTarget = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`;
      headers = { 'Content-Type': 'application/json' };
      const parts = [{ text: prompt }];
      if (beforeImageBase64) parts.push({ inlineData: { mimeType: 'image/jpeg', data: beforeImageBase64 } });
      if (afterImageBase64) parts.push({ inlineData: { mimeType: 'image/jpeg', data: afterImageBase64 } });
      
      body = JSON.stringify({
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
      });
      getResultText = (data) => data.candidates[0].content.parts[0].text;
    } else if (provider === 'OpenAI' || provider === 'OpenRouter') {
      url = provider === 'OpenRouter' ? 'https://openrouter.ai/api/v1/chat/completions' : 'https://api.openai.com/v1/chat/completions';
      headers = { 'Content-Type': 'application/json', 'Authorization': `Bearer ${key}` };
      const content = [{ type: 'text', text: prompt }];
      if (beforeImageBase64) content.push({ type: 'image_url', image_url: { url: `data:image/jpeg;base64,${beforeImageBase64}` } });
      if (afterImageBase64) content.push({ type: 'image_url', image_url: { url: `data:image/jpeg;base64,${afterImageBase64}` } });
      
      body = JSON.stringify({
        model: model,
        response_format: { type: "json_object" },
        messages: [{ role: 'user', content }]
      });
      getResultText = (data) => data.choices[0].message.content;
    } else if (provider === 'Anthropic') {
      url = 'https://api.anthropic.com/v1/messages';
      headers = { 'Content-Type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' };
      const content = [{ type: 'text', text: prompt }];
      if (beforeImageBase64) content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: beforeImageBase64 } });
      if (afterImageBase64) content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: afterImageBase64 } });
      
      body = JSON.stringify({
        model: model,
        max_tokens: 1024,
        messages: [{ role: 'user', content }]
      });
      getResultText = (data) => data.content[0].text;
    }

    const res = await fetch(url, { method, headers, body });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`${provider} API error: ${res.status} - ${text}`);
    }

    const data = await res.json();
    const textResponse = getResultText(data);
    
    // Anthropic and OpenAI might just return raw JSON string, sometimes wrapped in markdown code blocks
    let cleanJsonStr = textResponse.replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '').trim();
    return JSON.parse(cleanJsonStr);
  }

  const initialKey = apiKey || process.env.GEMINI_API_KEY || PRIMARY_GEMINI_KEY;
  try {
    return await makeRequest(initialKey);
  } catch (err) {
    if (initialKey === PRIMARY_GEMINI_KEY || !apiKey) {
      console.warn('[VLM Descriptor] Primary key failed. Retrying with backup key...', err.message);
      return await makeRequest(BACKUP_GEMINI_KEY);
    }
    throw err;
  }
}

module.exports = { describeStep };
