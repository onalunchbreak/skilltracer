# SkillTracer WebSocket Auth Handshake and Confirmation Gate Implementation Plan

Goal: Build the local WebSocket authentication handshake and safety confirmation gate server and client integration for SkillTracer.

Architecture:
- `src/auth/server.js`: WebSocket server handling connection roles (`agent`, `client`) and routing JSON-RPC 2.0 messages (`request_auth` -> `auth_complete`, `request_confirmation` -> `confirmation_response`).
- `src/extension/review.html`: Markup and styling for the premium modal dialogs (Authentication Required and Safety Confirmation Gate).
- `src/extension/review.js`: Client-side WebSocket integration. Listens for messages, shows appropriate modals, and sends back responses.
- `tests/websocket-handshake.test.js`: Mock integration tests simulating WebSocket message forwarding, server routing, and JSDOM client prompt interactions.

---

## Tasks

### Task 1: Initialize Git Branch
Files: None (command line)

Steps:
1. Create and switch to the `feat/websocket-handshake` branch.
   ```bash
   git checkout -b feat/websocket-handshake
   ```
   (Note: Already executed to ensure safe workspace scoping).

---

### Task 2: Create WebSocket Server
Files:
- Create: `src/auth/server.js`

Steps:
1. Implement and export `startAuthServer(options)` in `src/auth/server.js`.
2. Parse connection URL query parameters to assign connection roles (`agent` or `client`).
3. Handle routing rules:
   - Identify connections sending `request_auth` or `request_confirmation` as `agent` and broadcast to all `client` connections.
   - Identify connections sending `auth_complete` or `confirmation_response` as `client` and forward to all `agent` connections.
   - Support fallback broadcasting if roles are not yet identified.
4. Clean up connection references on close.

---

### Task 3: Create UI Modal Markup and Styling
Files:
- Modify: `src/extension/review.html`

Steps:
1. Add CSS rules in the `<style>` block for `.modal-overlay`, `.modal-content`, `.modal-title`, `.modal-body`, `.modal-actions`, etc. to support a smooth transition and premium dark aesthetic.
2. Add HTML markup for `#auth-modal` and `#confirm-modal` containers with details and buttons.

---

### Task 4: Integrate Client-Side WebSocket Receiver
Files:
- Modify: `src/extension/review.js`

Steps:
1. Implement `window.initWebSocket()` to establish a connection to `ws://localhost:8080?role=client` with auto-reconnection.
2. Call `window.initWebSocket()` inside `window.initReview()`.
3. Create handler functions:
   - `window.handleAuthRequest(authUrl, requestId, ws)`: populates and opens `#auth-modal`, binds confirmation action to send `auth_complete` message and close modal.
   - `window.handleConfirmationRequest(action, selector, requestId, ws)`: populates and opens `#confirm-modal`, binds approve/reject actions to send `confirmation_response` message and close modal.
4. Add helper functions `window.showModal(el)` and `window.hideModal(el)` for UI feedback.

---

### Task 5: Implement Mock Integration Tests
Files:
- Create: `tests/websocket-handshake.test.js`

Steps:
1. Setup a test suite using `ws` and standard JSDOM environment variables.
2. Spin up a local WebSocket server on an ephemeral port.
3. Simulate:
   - Handshake message routing between mock agent and client WebSocket connections.
   - Dynamic UI rendering: when WebSocket receives `request_auth` or `request_confirmation`, JSDOM elements show the correct messages.
   - User interaction: clicking confirmation or approval/rejection buttons correctly triggers JSON-RPC responses over the WebSocket client back to the server.
4. Clean up open server/sockets after tests.

---

### Task 6: Verify and Merge
Files: None (command line)

Steps:
1. Run all Jest tests:
   ```bash
   npm test
   ```
2. Verify all 8 test suites pass successfully.
3. Commit all modifications to the feature branch.
4. Merge `feat/websocket-handshake` into `master`.
