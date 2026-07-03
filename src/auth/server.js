const WebSocket = require('ws');

/**
 * Starts a WebSocket server that routes JSON-RPC 2.0 messages between a Replay Agent and Client (Review UI).
 * @param {Object} options Options for the WebSocket Server (e.g., port).
 * @returns {WebSocket.Server} The started WebSocket server.
 */
function startAuthServer(options = {}) {
  const port = (options.port !== undefined && options.port !== null) ? options.port : 8080;
  const wss = new WebSocket.Server({ port });

  wss.on('connection', (ws, req) => {
    // Parse role from query params if specified (e.g., ?role=agent or ?role=client)
    const urlParams = new URL(req.url || '', 'http://localhost').searchParams;
    let role = urlParams.get('role');
    if (role === 'replay_agent' || role === 'replay') role = 'agent';
    if (role === 'extension' || role === 'review' || role === 'review_ui') role = 'client';

    ws.role = role; // Store dynamically determined or query-param role

    ws.on('message', (message) => {
      let data;
      try {
        data = JSON.parse(message.toString());
      } catch (err) {
        console.error('[WebSocket Server] Error parsing JSON message:', err);
        return;
      }

      // Handle export_skills command from Review UI
      if (data.method === 'export_skills') {
        const { segments, options: exportOptions, skillName, skillDescription, lastRecordedAudio } = data.params || {};
        try {
          const { generateSkillMarkdown } = require('../exporter/skill');
          const { deploySkill } = require('../exporter/deploy');
          const path = require('path');
          const os = require('os');
          const fs = require('fs');

          const sessionData = {
            segments: segments || [],
            name: skillName || 'unnamed-skill',
            description: skillDescription || 'Exported Skill'
          };

          const skillMarkdown = generateSkillMarkdown(sessionData, exportOptions || {});
          
          // Deploy to runtimes
          const targets = ['antigravity', 'opencode'];
          deploySkill(skillMarkdown, skillName || 'skill', targets, lastRecordedAudio);

          // Deploy to local Downloads/SkillTracer/[skill-name]/ folder
          const baseName = (skillName || 'skill').replace(/\s+/g, '-').replace(/\.md$/, '');
          const downloadsSkillDir = path.join(os.homedir(), 'Downloads', 'SkillTracer', baseName);
          
          fs.mkdirSync(downloadsSkillDir, { recursive: true });
          fs.writeFileSync(path.join(downloadsSkillDir, 'SKILL.md'), skillMarkdown, 'utf8');

          if (lastRecordedAudio) {
            try {
              const base64Data = lastRecordedAudio.includes(',') ? lastRecordedAudio.split(',')[1] : lastRecordedAudio;
              const buffer = Buffer.from(base64Data, 'base64');
              fs.writeFileSync(path.join(downloadsSkillDir, 'audio.webm'), buffer);
            } catch (audioErr) {
              console.error('[WebSocket Server] Failed to save audio to Downloads:', audioErr);
            }
          }

          console.log(`[WebSocket Server] Successfully deployed skill "${skillName}" folder to agent runtimes and Downloads/SkillTracer/`);
          ws.send(JSON.stringify({ jsonrpc: '2.0', id: data.id, result: { success: true } }));
        } catch (err) {
          console.error('[WebSocket Server] Error during export_skills:', err);
          ws.send(JSON.stringify({ jsonrpc: '2.0', id: data.id, error: { message: err.message } }));
        }
        return;
      }

      // Handle generate_ai_descriptions command
      if (data.method === 'generate_ai_descriptions') {
        const { segments, llmApiKey: clientKey, llmProvider, llmModel } = data.params || {};
        const PRIMARY_GEMINI_KEY = 'AIzaSyDummyKey_Primary';
        const BACKUP_GEMINI_KEY = 'AIzaSyDummyKey_Backup';
        
        const apiKey = clientKey || process.env.GEMINI_API_KEY || PRIMARY_GEMINI_KEY;
        const provider = llmProvider || 'Gemini';
        const model = llmModel || 'gemini-3.5-flash';

        (async () => {
          try {
            const { describeStep } = require('../vlm/descriptor');
            const updatedSegments = [];
            
            for (const segment of segments) {
              if (!segment.events || segment.events.length === 0) {
                updatedSegments.push(segment);
                continue;
              }
              
              const eventWithScreenshot = segment.events.find(e => e.screenshot) || segment.events[0] || {};
              try {
                let keyToUse = apiKey;
                let vlmResult;
                try {
                  vlmResult = await describeStep(
                    eventWithScreenshot,
                    null, // beforeImage
                    eventWithScreenshot.screenshot || null, // afterImage
                    keyToUse,
                    { provider, model }
                  );
                } catch (primaryErr) {
                  // Automatic fallback to backup key if primary fails (e.g. rate-limit)
                  if (provider === 'Gemini' && (!clientKey || clientKey === PRIMARY_GEMINI_KEY)) {
                    console.warn('[WebSocket Server] VLM call with primary key failed. Trying backup key...', primaryErr.message);
                    keyToUse = BACKUP_GEMINI_KEY;
                    vlmResult = await describeStep(
                      eventWithScreenshot,
                      null,
                      eventWithScreenshot.screenshot || null,
                      keyToUse,
                      { provider, model }
                    );
                  } else {
                    throw primaryErr;
                  }
                }

                updatedSegments.push({
                  ...segment,
                  description: vlmResult.description || segment.description
                });
              } catch (err) {
                console.error(`[WebSocket Server] VLM error for segment ${segment.id}:`, err);
                updatedSegments.push(segment);
              }
            }

            if (ws.readyState === 1) {
              ws.send(JSON.stringify({
                jsonrpc: '2.0',
                id: data.id,
                result: { segments: updatedSegments }
              }));
            }
          } catch (err) {
            console.error('[WebSocket Server] Error during generate_ai_descriptions:', err);
            if (ws.readyState === 1) {
              try {
                ws.send(JSON.stringify({ jsonrpc: '2.0', id: data.id, error: { message: err.message } }));
              } catch (sendErr) {}
            }
          }
        })();
        return;
      }

      // Handle refine_skill command — send draft SKILL.md to Gemini for final polishing
      if (data.method === 'refine_skill') {
        const { draftMarkdown, skillName, skillDescription, llmApiKey: clientKey, llmProvider, llmModel, voiceTranscript } = data.params || {};
        
        const provider = llmProvider || 'Gemini';
        const model = llmModel || 'gemini-3.5-flash';
        const apiKey = clientKey || process.env.GEMINI_API_KEY;

        if (!apiKey) {
          if (ws.readyState === 1) {
            ws.send(JSON.stringify({ jsonrpc: '2.0', id: data.id, error: { message: 'API Key missing. Please provide an API key in the UI settings.' } }));
          }
          return;
        }

        (async () => {
          async function callLlmRefine(key) {
            let prompt = `You are an expert AI agent skill author. Your job is to take a raw recorded browser workflow (in draft SKILL.md format) and transform it into a generic, polished, agent-ready skill file.

Rules:
1. The YAML frontmatter MUST have a meaningful, specific 'name' (kebab-case slug like 'amazon-search-add-to-cart') and a clear, concise 'description' (1-2 sentence human-readable intent).
2. The '# When to use' section must have 3-5 specific trigger phrases and example user requests that would invoke this skill.
3. The '# Steps' section must: use numbered steps for high-level actions (each step = one logical goal like 'Search for the product'), with bullet sub-steps only for critical non-obvious actions.
4. Replace generic element descriptions like 'element' or 'link' with meaningful semantic descriptions based on context (e.g. 'the Amazon search bar', 'the Add to Cart button').
5. STRICT PARAMETERIZATION: If the workflow involves a specific search query, product name, or article title (e.g., "Mark Zuckerberg tells staff..."), you MUST replace it with a parameterized variable like <SEARCH_QUERY> or <TARGET_ARTICLE>. Do this in BOTH the '# Steps' text AND the 'value' fields within the JSON Metadata block.
6. The '# Verification' section must state what the agent should verify to confirm success — be specific (e.g. 'Confirm the cart count has increased and the success toast message is visible').
7. Keep the YAML frontmatter intact (browser_session, auth_detection, etc.) but improve any empty or generic fields you can infer from the steps.
8. AGGRESSIVE PRUNING: You MUST delete all 'scroll' and 'focus' events from both the human-readable '# Steps' section AND the '# Target Events (Metadata)' JSON block. They are useless noise. Only keep 'click', 'type', 'keydown', and 'navigation' events in the JSON.
9. Output ONLY the complete SKILL.md content, no commentary, no code fences around the whole thing.

Skill name hint: ${skillName || 'unknown'}
Skill description hint: ${skillDescription || 'Recorded browser workflow'}`;

            if (voiceTranscript) {
              prompt += `\n\nUser's Spoken Instructions (Narration transcript recorded during capture):\n"${voiceTranscript}"\nUse these spoken instructions to enrich step details, parameterize targets, and accurately capture the user's intent!`;
            }

            prompt += `\n\nDraft SKILL.md to refine:
\`\`\`
${draftMarkdown}
\`\`\`

Output the refined SKILL.md now:`;

            let url, method, headers, body, getResultText;

            if (provider === 'Gemini') {
              url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`;
              method = 'POST';
              headers = { 'Content-Type': 'application/json' };
              body = JSON.stringify({
                contents: [{ parts: [{ text: prompt }] }],
                generationConfig: { temperature: 0.3, maxOutputTokens: 8192 }
              });
              getResultText = (data) => data.candidates[0].content.parts[0].text;
            } else if (provider === 'OpenAI' || provider === 'OpenRouter') {
              url = provider === 'OpenRouter' ? 'https://openrouter.ai/api/v1/chat/completions' : 'https://api.openai.com/v1/chat/completions';
              method = 'POST';
              headers = { 'Content-Type': 'application/json', 'Authorization': `Bearer ${key}` };
              body = JSON.stringify({
                model: model,
                temperature: 0.3,
                messages: [{ role: 'user', content: prompt }]
              });
              getResultText = (data) => data.choices[0].message.content;
            } else if (provider === 'Anthropic') {
              url = 'https://api.anthropic.com/v1/messages';
              method = 'POST';
              headers = { 'Content-Type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' };
              // Anthropic doesn't allow CORS from browser nicely, but this is a Node server so it's fine!
              body = JSON.stringify({
                model: model,
                max_tokens: 8192,
                temperature: 0.3,
                messages: [{ role: 'user', content: prompt }]
              });
              getResultText = (data) => data.content[0].text;
            }

            const res = await fetch(url, { method, headers, body });

            if (!res.ok) {
              const text = await res.text();
              throw new Error(`${provider} refine API error: ${res.status} - ${text}`);
            }

            const responseData = await res.json();
            const rawText = getResultText(responseData);
            // Strip any surrounding code fences
            return rawText.replace(/^```(?:markdown)?\n?/, '').replace(/\n?```$/, '').trim();
          }

          try {
            let refined;
            try {
              refined = await callLlmRefine(apiKey);
            } catch (primaryErr) {
              if (provider === 'Gemini' && (!clientKey || clientKey === PRIMARY_GEMINI_KEY)) {
                console.warn('[WebSocket Server] Refine call with primary key failed. Trying backup...', primaryErr.message);
                refined = await callLlmRefine(BACKUP_GEMINI_KEY);
              } else {
                throw primaryErr;
              }
            }

            if (ws.readyState === 1) { // 1 = OPEN
              ws.send(JSON.stringify({
                jsonrpc: '2.0',
                id: data.id,
                result: { refinedMarkdown: refined }
              }));
            }
          } catch (err) {
            console.error('[WebSocket Server] Error during refine_skill:', err);
            if (ws.readyState === 1) {
              try {
                ws.send(JSON.stringify({ jsonrpc: '2.0', id: data.id, error: { message: err.message } }));
              } catch (sendErr) {
                console.error('[WebSocket Server] Failed to send error back to client:', sendErr);
              }
            }
          }
        })();
        return;
      }

      if (data.method === 'transcribe_audio') {
        const { audioBase64, llmApiKey: clientKey, llmProvider } = data.params || {};
        const apiKey = clientKey || process.env.GEMINI_API_KEY;
        const provider = llmProvider || 'Gemini';

        if (!apiKey) {
          if (ws.readyState === 1) {
            ws.send(JSON.stringify({ jsonrpc: '2.0', id: data.id, error: { message: 'API Key missing. Please configure an API key for transcription.' } }));
          }
          return;
        }

        (async () => {
          try {
            if (!audioBase64) throw new Error('No audio data provided');

            let base64Data = audioBase64;
            let mimeType = 'audio/webm';
            if (audioBase64.startsWith('data:')) {
              const parts = audioBase64.split(',');
              base64Data = parts[1];
              mimeType = parts[0].split(';')[0].split(':')[1];
            }

            let transcript = '';

            if (provider === 'OpenAI') {
              // Call OpenAI Whisper API using manual multipart boundary construction
              const boundary = '----WebKitFormBoundary' + Math.random().toString(36).substring(2);
              const buffer = Buffer.from(base64Data, 'base64');
              
              const part1 = `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="audio.webm"\r\nContent-Type: ${mimeType}\r\n\r\n`;
              const part2 = `\r\n--${boundary}\r\nContent-Disposition: form-data; name="model"\r\n\r\nwhisper-1\r\n--${boundary}--\r\n`;
              
              const bodyBuffer = Buffer.concat([
                Buffer.from(part1),
                buffer,
                Buffer.from(part2)
              ]);

              const res = await fetch('https://api.openai.com/v1/audio/transcriptions', {
                method: 'POST',
                headers: {
                  'Authorization': `Bearer ${apiKey}`,
                  'Content-Type': `multipart/form-data; boundary=${boundary}`
                },
                body: bodyBuffer
              });

              if (!res.ok) {
                const text = await res.text();
                throw new Error(`OpenAI Whisper error: ${res.status} - ${text}`);
              }
              const resJson = await res.json();
              transcript = resJson.text;
            } else if (provider === 'Gemini' || provider === 'OpenRouter') {
              // Gemini supports base64 inline audio natively
              const targetUrl = provider === 'OpenRouter'
                ? 'https://openrouter.ai/api/v1/chat/completions'
                : `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent?key=${apiKey}`;

              let res, resJson;
              if (provider === 'OpenRouter') {
                res = await fetch(targetUrl, {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${apiKey}`
                  },
                  body: JSON.stringify({
                    model: 'google/gemini-3.5-flash',
                    messages: [{
                      role: 'user',
                      content: [
                        { type: 'text', text: "Transcribe the spoken instructions in this audio file accurately. Return only the transcription. Do not add any preamble or commentary." },
                        { type: 'image_url', image_url: { url: `data:${mimeType};base64,${base64Data}` } } // OpenRouter uses image_url or custom format, but for audio we might just fallback to text
                      ]
                    }]
                  })
                });
              } else {
                res = await fetch(targetUrl, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    contents: [{
                      parts: [
                        { text: "Transcribe the spoken instructions in this audio file accurately. Return only the transcription. Do not add any preamble, conversational filler or commentary." },
                        { inlineData: { mimeType, data: base64Data } }
                      ]
                    }]
                  })
                });
              }

              if (!res.ok) {
                const text = await res.text();
                throw new Error(`${provider} transcription error: ${res.status} - ${text}`);
              }
              resJson = await res.json();
              transcript = resJson.candidates[0].content.parts[0].text.trim();
            } else if (provider === 'Anthropic') {
              // Anthropic doesn't support audio, fall back to GEMINI_API_KEY if available
              if (process.env.GEMINI_API_KEY) {
                const targetUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent?key=${process.env.GEMINI_API_KEY}`;
                const res = await fetch(targetUrl, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    contents: [{
                      parts: [
                        { text: "Transcribe the spoken instructions in this audio file accurately. Return only the transcription. Do not add any preamble or commentary." },
                        { inlineData: { mimeType, data: base64Data } }
                      ]
                    }]
                  })
                });
                if (res.ok) {
                  const resJson = await res.json();
                  transcript = resJson.candidates[0].content.parts[0].text.trim();
                } else {
                  throw new Error('Anthropic does not support audio. Falling back to Gemini key failed.');
                }
              } else {
                throw new Error('Anthropic does not support audio transcription. Please set GEMINI_API_KEY environment variable on the server.');
              }
            }

            if (ws.readyState === 1) {
              ws.send(JSON.stringify({
                jsonrpc: '2.0',
                id: data.id,
                result: { transcript }
              }));
            }
          } catch (err) {
            console.error('[WebSocket Server] Error during transcribe_audio:', err);
            if (ws.readyState === 1) {
              ws.send(JSON.stringify({ jsonrpc: '2.0', id: data.id, error: { message: err.message } }));
            }
          }
        })();
        return;
      }

      // Check method to dynamically infer the client's role if not explicitly set
      if (!ws.role) {
        if (data.method === 'request_auth' || data.method === 'request_confirmation') {
          ws.role = 'agent';
        } else if (data.method === 'auth_complete' || data.method === 'confirmation_response') {
          ws.role = 'client';
        }
      }

      // Route based on role
      if (ws.role === 'agent') {
        // Broadcast to all clients (connections that are not agents)
        wss.clients.forEach((client) => {
          if (client !== ws && client.readyState === WebSocket.OPEN && client.role !== 'agent') {
            client.send(JSON.stringify(data));
          }
        });
      } else if (ws.role === 'client') {
        // Forward to all agents
        wss.clients.forEach((agent) => {
          if (agent !== ws && agent.readyState === WebSocket.OPEN && agent.role === 'agent') {
            agent.send(JSON.stringify(data));
          }
        });
      } else {
        // Fallback: If role is still unknown, broadcast to all other connections
        wss.clients.forEach((client) => {
          if (client !== ws && client.readyState === WebSocket.OPEN) {
            client.send(JSON.stringify(data));
          }
        });
      }
    });

    ws.on('error', (err) => {
      console.error('[WebSocket Server] Connection error:', err);
    });
  });

  return wss;
}

module.exports = startAuthServer;
// Also support named export just in case
module.exports.startAuthServer = startAuthServer;
