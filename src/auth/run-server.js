// Load environment variables from .env file if present
const fs = require('fs');
const path = require('path');
try {
  const envPath = path.join(__dirname, '../../.env');
  if (fs.existsSync(envPath)) {
    const envContent = fs.readFileSync(envPath, 'utf8');
    envContent.split('\n').forEach(line => {
      const match = line.match(/^\s*([\w\.\-]+)\s*=\s*(.*)?\s*$/);
      if (match) {
        const key = match[1];
        let value = match[2] || '';
        if (value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
        if (value.startsWith("'") && value.endsWith("'")) value = value.slice(1, -1);
        process.env[key] = value;
      }
    });
  }
} catch (e) {
  console.warn('[SkillTracer Server] Failed to load .env file:', e.message);
}

const startAuthServer = require('./server');

const port = 8080;
const wss = startAuthServer({ port });

console.log(`[SkillTracer] Local JSON-RPC WebSocket server is now running on ws://localhost:${port}`);
console.log('[SkillTracer] Waiting for Replay Agent (port: 8080?role=agent) and Review UI (port: 8080?role=client)...');

wss.on('connection', (ws) => {
  console.log(`[SkillTracer Server] New connection established. Role: ${ws.role || 'unknown'}`);
});
