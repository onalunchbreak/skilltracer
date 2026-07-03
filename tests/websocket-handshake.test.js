'use strict';

/**
 * @file websocket-handshake.test.js
 * Server-side WebSocket handshake tests (Node environment).
 * Uses the ws package to spin up the auth server and connect clients.
 */

const WebSocket = require('ws');
const startAuthServer = require('../src/auth/server');

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Open a WebSocket and wait for 'open'. */
function openClient(port, query) {
  return new Promise((resolve, reject) => {
    const url = `ws://localhost:${port}${query ? '?' + query : ''}`;
    const ws = new WebSocket(url);
    ws.once('open', () => resolve(ws));
    ws.once('error', reject);
  });
}

/** Wait for the next 'message' event on a WebSocket. */
function nextMessage(ws) {
  return new Promise((resolve) => {
    ws.once('message', (raw) => resolve(JSON.parse(raw.toString())));
  });
}

/** Close a WebSocket and wait for the close event. */
function closeClient(ws) {
  return new Promise((resolve) => {
    if (ws.readyState === WebSocket.CLOSED) return resolve();
    ws.once('close', resolve);
    ws.close();
  });
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('WebSocket handshake server', () => {
  let wss;
  let port;

  beforeAll((done) => {
    // Spin up on a random OS-assigned port
    wss = startAuthServer({ port: 0 });
    wss.once('listening', () => {
      port = wss.address().port;
      done();
    });
  });

  afterAll((done) => {
    wss.close(done);
  });

  // ── 1. Basic connectivity ────────────────────────────────────────────────

  test('agent and client can both connect', async () => {
    const agent = await openClient(port, 'role=agent');
    const client = await openClient(port, 'role=client');
    expect(agent.readyState).toBe(WebSocket.OPEN);
    expect(client.readyState).toBe(WebSocket.OPEN);
    await closeClient(agent);
    await closeClient(client);
  });

  // ── 2. request_auth forwarding ───────────────────────────────────────────

  test('request_auth sent by agent is forwarded to client', async () => {
    const agent = await openClient(port, 'role=agent');
    const client = await openClient(port, 'role=client');

    const msgPromise = nextMessage(client);
    const payload = {
      jsonrpc: '2.0',
      id: 'req-1',
      method: 'request_auth',
      params: { auth_url: 'https://example.com/login' }
    };
    agent.send(JSON.stringify(payload));

    const received = await msgPromise;
    expect(received.method).toBe('request_auth');
    expect(received.params.auth_url).toBe('https://example.com/login');
    expect(received.id).toBe('req-1');

    await closeClient(agent);
    await closeClient(client);
  });

  // ── 3. auth_complete forwarding ──────────────────────────────────────────

  test('auth_complete sent by client is forwarded to agent', async () => {
    const agent = await openClient(port, 'role=agent');
    const client = await openClient(port, 'role=client');

    const msgPromise = nextMessage(agent);
    const payload = {
      jsonrpc: '2.0',
      id: 'req-1',
      method: 'auth_complete',
      params: { status: 'ok' }
    };
    client.send(JSON.stringify(payload));

    const received = await msgPromise;
    expect(received.method).toBe('auth_complete');
    expect(received.params.status).toBe('ok');

    await closeClient(agent);
    await closeClient(client);
  });

  // ── 4. request_confirmation forwarding ──────────────────────────────────

  test('request_confirmation sent by agent is forwarded to client', async () => {
    const agent = await openClient(port, 'role=agent');
    const client = await openClient(port, 'role=client');

    const msgPromise = nextMessage(client);
    const payload = {
      jsonrpc: '2.0',
      id: 'req-2',
      method: 'request_confirmation',
      params: { action: 'click', selector: '#submit-btn' }
    };
    agent.send(JSON.stringify(payload));

    const received = await msgPromise;
    expect(received.method).toBe('request_confirmation');
    expect(received.params.action).toBe('click');
    expect(received.params.selector).toBe('#submit-btn');

    await closeClient(agent);
    await closeClient(client);
  });

  // ── 5. confirmation_response forwarding ─────────────────────────────────

  test('confirmation_response sent by client is forwarded to agent', async () => {
    const agent = await openClient(port, 'role=agent');
    const client = await openClient(port, 'role=client');

    const msgPromise = nextMessage(agent);
    const payload = {
      jsonrpc: '2.0',
      id: 'req-2',
      method: 'confirmation_response',
      params: { approved: true }
    };
    client.send(JSON.stringify(payload));

    const received = await msgPromise;
    expect(received.method).toBe('confirmation_response');
    expect(received.params.approved).toBe(true);

    await closeClient(agent);
    await closeClient(client);
  });

  // ── 6. Role inference from method (no ?role query param) ─────────────────

  test('role is inferred from message method when no ?role param is given', async () => {
    const inferredAgent = await openClient(port); // role inferred from first message
    const inferredClient = await openClient(port); // role inferred from first message

    // Register listener on inferred client before agent sends
    const clientMsgPromise = nextMessage(inferredClient);

    // Sending request_auth causes server to infer this socket is an 'agent'
    inferredAgent.send(JSON.stringify({
      jsonrpc: '2.0',
      id: 'infer-1',
      method: 'request_auth',
      params: { auth_url: 'https://inferred.example.com' }
    }));

    const received = await clientMsgPromise;
    expect(received.method).toBe('request_auth');
    expect(received.params.auth_url).toBe('https://inferred.example.com');

    // Confirm reverse path: client sends auth_complete, agent should receive it
    const agentMsgPromise = nextMessage(inferredAgent);
    inferredClient.send(JSON.stringify({
      jsonrpc: '2.0',
      id: 'infer-1',
      method: 'auth_complete',
      params: { status: 'ok' }
    }));

    const agentReceived = await agentMsgPromise;
    expect(agentReceived.method).toBe('auth_complete');

    await closeClient(inferredAgent);
    await closeClient(inferredClient);
  });

  // ── Extra: agent does NOT receive its own broadcast ──────────────────────

  test('agent does not receive its own broadcast', (done) => {
    Promise.all([
      openClient(port, 'role=agent'),
      openClient(port, 'role=client')
    ]).then(([agent, client]) => {
      let agentGotOwnMessage = false;
      agent.on('message', () => { agentGotOwnMessage = true; });

      nextMessage(client).then(async () => {
        // Small delay to catch any spurious echo
        await new Promise(r => setTimeout(r, 50));
        expect(agentGotOwnMessage).toBe(false);
        await closeClient(agent);
        await closeClient(client);
        done();
      });

      agent.send(JSON.stringify({
        jsonrpc: '2.0',
        id: 'no-echo',
        method: 'request_auth',
        params: { auth_url: 'https://example.com' }
      }));
    });
  });
});
