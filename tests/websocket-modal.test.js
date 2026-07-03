/**
 * @jest-environment jsdom
 */
'use strict';

/**
 * @file websocket-modal.test.js
 * JSDOM tests for handleAuthRequest, handleConfirmationRequest, showModal,
 * hideModal, and the WebSocket guard inside initWebSocket.
 *
 * These tests exercise the browser-side code in src/extension/review.js.
 */

describe('Browser modal integration (JSDOM)', () => {
  beforeAll(() => {
    // Build a minimal DOM that mirrors the elements review.js needs
    document.body.innerHTML = `
      <div id="segments-list"></div>
      <p id="session-summary-text"></p>
      <div id="alert-banner" style="display:none"></div>
      <button id="export-btn"></button>
      <button id="reset-btn"></button>

      <div id="auth-modal" class="modal-overlay">
        <div class="modal-content">
          <div class="modal-title">Authentication Required</div>
          <div class="modal-body">
            <p id="auth-modal-url"></p>
            <p>Please log in manually in your browser, then click 'Confirmed'</p>
          </div>
          <div class="modal-actions">
            <button id="auth-confirm-btn">I've Logged In ✓</button>
          </div>
        </div>
      </div>

      <div id="confirm-modal" class="modal-overlay">
        <div class="modal-content">
          <div class="modal-title">Action Confirmation Required</div>
          <div class="modal-body">
            <p><span id="confirm-action"></span> on <span id="confirm-selector"></span></p>
          </div>
          <div class="modal-actions">
            <button id="confirm-reject-btn">Reject ✗</button>
            <button id="confirm-approve-btn">Approve ✓</button>
          </div>
        </div>
      </div>
    `;

    // Expose functions from review.js onto the JSDOM global.
    // We use jest.resetModules so re-require works cleanly.
    jest.resetModules();
    require('../src/extension/review.js');
  });

  // Helper: build a mock WebSocket-like object
  function mockWs(readyState = 1) {
    return {
      readyState,
      sentMessages: [],
      send(msg) { this.sentMessages.push(JSON.parse(msg)); }
    };
  }

  // Helper: reset modal active classes between tests
  function resetModals() {
    document.getElementById('auth-modal').classList.remove('active');
    document.getElementById('confirm-modal').classList.remove('active');
  }

  afterEach(resetModals);

  // ── showModal / hideModal ────────────────────────────────────────────────

  test('showModal adds active class; hideModal removes it', () => {
    const el = document.createElement('div');
    window.showModal(el);
    expect(el.classList.contains('active')).toBe(true);

    window.hideModal(el);
    expect(el.classList.contains('active')).toBe(false);
  });

  test('showModal and hideModal are no-ops when el is null/undefined', () => {
    expect(() => window.showModal(null)).not.toThrow();
    expect(() => window.hideModal(undefined)).not.toThrow();
  });

  // ── handleAuthRequest ────────────────────────────────────────────────────

  test('handleAuthRequest shows the auth-modal and sets auth URL text', () => {
    const ws = mockWs();
    window.handleAuthRequest('https://login.example.com', 'auth-id-1', ws);

    const modal = document.getElementById('auth-modal');
    const urlEl = document.getElementById('auth-modal-url');

    expect(modal.classList.contains('active')).toBe(true);
    expect(urlEl.textContent).toBe('https://login.example.com');
  });

  test('handleAuthRequest: confirm btn hides modal and sends auth_complete', () => {
    const ws = mockWs();
    window.handleAuthRequest('https://login.example.com', 'auth-id-2', ws);

    document.getElementById('auth-confirm-btn').click();

    const modal = document.getElementById('auth-modal');
    expect(modal.classList.contains('active')).toBe(false);

    expect(ws.sentMessages).toHaveLength(1);
    const sent = ws.sentMessages[0];
    expect(sent.method).toBe('auth_complete');
    expect(sent.id).toBe('auth-id-2');
    expect(sent.params.status).toBe('ok');
  });

  test('handleAuthRequest: confirm btn does NOT send when WS is closed', () => {
    const ws = mockWs(3); // WebSocket.CLOSED = 3
    window.handleAuthRequest('https://login.example.com', 'auth-id-3', ws);

    document.getElementById('auth-confirm-btn').click();
    expect(ws.sentMessages).toHaveLength(0);
  });

  // ── handleConfirmationRequest ────────────────────────────────────────────

  test('handleConfirmationRequest shows confirm-modal with action and selector', () => {
    const ws = mockWs();
    window.handleConfirmationRequest('click', '#submit-btn', 'conf-id-1', ws);

    const modal = document.getElementById('confirm-modal');
    expect(modal.classList.contains('active')).toBe(true);
    expect(document.getElementById('confirm-action').textContent).toBe('click');
    expect(document.getElementById('confirm-selector').textContent).toBe('#submit-btn');
  });

  test('handleConfirmationRequest: approve btn hides modal and sends approved=true', () => {
    const ws = mockWs();
    window.handleConfirmationRequest('type', 'input#email', 'conf-id-2', ws);

    document.getElementById('confirm-approve-btn').click();

    const modal = document.getElementById('confirm-modal');
    expect(modal.classList.contains('active')).toBe(false);

    expect(ws.sentMessages).toHaveLength(1);
    const sent = ws.sentMessages[0];
    expect(sent.method).toBe('confirmation_response');
    expect(sent.id).toBe('conf-id-2');
    expect(sent.params.approved).toBe(true);
  });

  test('handleConfirmationRequest: reject btn hides modal and sends approved=false', () => {
    const ws = mockWs();
    window.handleConfirmationRequest('nav', 'a.nav-link', 'conf-id-3', ws);

    document.getElementById('confirm-reject-btn').click();

    const modal = document.getElementById('confirm-modal');
    expect(modal.classList.contains('active')).toBe(false);

    expect(ws.sentMessages).toHaveLength(1);
    const sent = ws.sentMessages[0];
    expect(sent.method).toBe('confirmation_response');
    expect(sent.params.approved).toBe(false);
  });

  test('handleConfirmationRequest: approve btn does NOT send when WS is closed', () => {
    const ws = mockWs(3);
    window.handleConfirmationRequest('click', '#btn', 'conf-id-4', ws);

    document.getElementById('confirm-approve-btn').click();
    expect(ws.sentMessages).toHaveLength(0);
  });

  // ── initWebSocket guard ──────────────────────────────────────────────────

  test('initWebSocket returns null when WebSocket is not defined (JSDOM guard)', () => {
    const origWS = global.WebSocket;
    delete global.WebSocket;

    const result = window.initWebSocket(9999);
    expect(result).toBeNull();

    if (origWS !== undefined) global.WebSocket = origWS;
  });
});
