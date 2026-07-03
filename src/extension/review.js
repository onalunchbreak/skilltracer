// Helper to construct a compliant ZIP file in memory (no external dependencies)
function createZip(files) {
  const crcTable = [];
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) {
      c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    }
    crcTable[i] = c;
  }
  function crc32(buf) {
    let crc = 0 ^ -1;
    for (let i = 0; i < buf.length; i++) {
      crc = (crc >>> 8) ^ crcTable[(crc ^ buf[i]) & 0xFF];
    }
    return (crc ^ -1) >>> 0;
  }

  let offset = 0;
  const localHeaders = [];
  const centralHeaders = [];

  for (const file of files) {
    const filenameBuf = new TextEncoder().encode(file.name);
    const dataBuf = file.data;
    const crc = crc32(dataBuf);

    const localHeader = new Uint8Array(30 + filenameBuf.length + dataBuf.length);
    const view = new DataView(localHeader.buffer);

    view.setUint32(0, 0x04034b50, true);
    view.setUint16(4, 10, true);
    view.setUint16(6, 0, true);
    view.setUint16(8, 0, true);
    view.setUint16(10, 0x5400, true);
    view.setUint16(12, 0x5c00, true);
    view.setUint32(14, crc, true);
    view.setUint32(18, dataBuf.length, true);
    view.setUint32(22, dataBuf.length, true);
    view.setUint16(26, filenameBuf.length, true);
    view.setUint16(28, 0, true);
    localHeader.set(filenameBuf, 30);
    localHeader.set(dataBuf, 30 + filenameBuf.length);

    localHeaders.push(localHeader);

    const centralHeader = new Uint8Array(46 + filenameBuf.length);
    const cView = new DataView(centralHeader.buffer);

    cView.setUint32(0, 0x02014b50, true);
    cView.setUint16(4, 20, true);
    cView.setUint16(6, 10, true);
    cView.setUint16(8, 0, true);
    cView.setUint16(10, 0, true);
    cView.setUint16(12, 0x5400, true);
    cView.setUint16(14, 0x5c00, true);
    cView.setUint32(16, crc, true);
    cView.setUint32(20, dataBuf.length, true);
    cView.setUint32(24, dataBuf.length, true);
    cView.setUint16(28, filenameBuf.length, true);
    cView.setUint16(30, 0, true);
    cView.setUint16(32, 0, true);
    cView.setUint16(34, 0, true);
    cView.setUint16(36, 0, true);
    cView.setUint32(38, 0, true);
    cView.setUint32(42, offset, true);
    centralHeader.set(filenameBuf, 46);

    centralHeaders.push(centralHeader);
    offset += localHeader.length;
  }

  let centralDirSize = 0;
  for (const ch of centralHeaders) centralDirSize += ch.length;

  const eocd = new Uint8Array(22);
  const eView = new DataView(eocd.buffer);
  eView.setUint32(0, 0x06054b50, true);
  eView.setUint16(4, 0, true);
  eView.setUint16(6, 0, true);
  eView.setUint16(8, files.length, true);
  eView.setUint16(10, files.length, true);
  eView.setUint32(12, centralDirSize, true);
  eView.setUint32(16, offset, true);
  eView.setUint16(20, 0, true);

  const totalLength = offset + centralDirSize + eocd.length;
  const zip = new Uint8Array(totalLength);
  let pos = 0;
  for (const lh of localHeaders) {
    zip.set(lh, pos);
    pos += lh.length;
  }
  for (const ch of centralHeaders) {
    zip.set(ch, pos);
    pos += ch.length;
  }
  zip.set(eocd, pos);

  return zip;
}

// Mock data to display if chrome storage is empty or not in extension environment
const DEFAULT_MOCK_SEGMENTS = [
  {
    id: "seg-1",
    description: "Log into the application portal",
    confirmed: false,
    start_ts: 1000,
    end_ts: 4500,
    events: [
      { type: "click", timestamp: 1000, selector: "input#username", url: "https://portal.company.com/login" },
      { type: "change", timestamp: 2000, selector: "input#username", value: "admin@company.com", url: "https://portal.company.com/login" },
      { type: "click", timestamp: 3000, selector: "input#password", url: "https://portal.company.com/login" },
      { type: "change", timestamp: 3800, selector: "input#password", value: "password123", url: "https://portal.company.com/login" },
      { type: "click", timestamp: 4500, selector: "button.submit-btn", url: "https://portal.company.com/login" }
    ]
  },
  {
    id: "seg-2",
    description: "Navigate to Dashboard settings and enable email notifications toggle",
    confirmed: false,
    start_ts: 12000,
    end_ts: 18500,
    events: [
      { type: "nav", timestamp: 12000, url: "https://portal.company.com/dashboard" },
      { type: "click", timestamp: 14000, selector: "a#settings-tab", url: "https://portal.company.com/dashboard" },
      { type: "click", timestamp: 16500, selector: "input#email-toggle", url: "https://portal.company.com/settings" },
      { type: "click", timestamp: 18500, selector: "button#save-settings", url: "https://portal.company.com/settings" }
    ]
  }
];

// State object
window.reviewState = {
  segments: []
};

// Local segmentation helper for real events
function segmentEventsLocally(events) {
  if (!events || events.length === 0) return [];
  const segments = [];
  let currentEvents = [events[0]];
  let segmentIndex = 1;

  for (let i = 1; i < events.length; i++) {
    const prevEvent = events[i - 1];
    const currEvent = events[i];
    
    // Split on idle gap > 5000ms OR nav event OR domain change
    const isIdleGap = (currEvent.timestamp - prevEvent.timestamp) > 5000;
    const isNav = currEvent.type === 'nav';
    
    let isDomainChange = false;
    try {
      if (prevEvent.url && currEvent.url) {
        isDomainChange = new URL(prevEvent.url).hostname !== new URL(currEvent.url).hostname;
      }
    } catch (e) {
      // Ignore URL parsing errors
    }

    if (isIdleGap || isNav || isDomainChange) {
      segments.push({
        id: `seg-${segmentIndex++}`,
        description: `Perform actions on ${currentEvents[0].url ? new URL(currentEvents[0].url).hostname : 'page'}`,
        confirmed: false,
        start_ts: currentEvents[0].timestamp,
        end_ts: currentEvents[currentEvents.length - 1].timestamp,
        events: currentEvents
      });
      currentEvents = [currEvent];
    } else {
      currentEvents.push(currEvent);
    }
  }

  if (currentEvents.length > 0) {
    segments.push({
      id: `seg-${segmentIndex++}`,
      description: `Perform actions on ${currentEvents[0].url ? new URL(currentEvents[0].url).hostname : 'page'}`,
      confirmed: false,
      start_ts: currentEvents[0].timestamp,
      end_ts: currentEvents[currentEvents.length - 1].timestamp,
      events: currentEvents
    });
  }

  return segments;
}

// Initialize review interface
window.initReview = function() {
  const finishInit = () => {
    // Set up header events
    const exportBtn = document.getElementById("export-btn");
    if (exportBtn) {
      exportBtn.addEventListener("click", window.exportSkills);
    }

    // Read skill name/description from new input fields
    const skillNameInput = document.getElementById("skill-name-input");
    const skillDescInput = document.getElementById("skill-desc-input");
    if (skillNameInput) {
      skillNameInput.addEventListener("input", (e) => {
        window.reviewState.skillName = e.target.value.trim();
      });
    }
    if (skillDescInput) {
      skillDescInput.addEventListener("input", (e) => {
        window.reviewState.skillDescription = e.target.value.trim();
      });
    }

    const resetBtn = document.getElementById("reset-btn");
    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        window.reviewState.segments = JSON.parse(JSON.stringify(DEFAULT_MOCK_SEGMENTS));
        window.renderSegments();
        const alertBanner = document.getElementById("alert-banner");
        if (alertBanner) alertBanner.style.display = "none";
      });
    }

    const aiDescribeBtn = document.getElementById("ai-describe-btn");
    const llmApiKeyInput = document.getElementById("llm-api-key");
    const llmModelSelect = document.getElementById("llm-model-select");
    const providerLabel = document.getElementById("provider-label");

    // Dynamic model detection
    function updateLlmModels() {
      if (!llmApiKeyInput || !llmModelSelect || !providerLabel) return;
      const key = llmApiKeyInput.value.trim();
      let provider = 'Gemini';
      let models = ['gemini-3.5-flash', 'gemini-3.1-pro', 'gemini-2.5-flash'];

      if (key.startsWith('sk-ant-')) {
        provider = 'Anthropic';
        models = ['claude-sonnet-5', 'claude-haiku-4.5', 'claude-fable-5'];
      } else if (key.startsWith('sk-or-')) {
        provider = 'OpenRouter';
        models = ['google/gemini-3.5-flash', 'anthropic/claude-sonnet-5', 'openai/gpt-5.5-pro', 'meta-llama/llama-3.3-70b-instruct'];
      } else if (key.startsWith('sk-')) {
        provider = 'OpenAI';
        models = ['gpt-5.5-pro', 'gpt-5.4-mini', 'gpt-4o'];
      }

      providerLabel.textContent = `${provider} API Key:`;
      llmModelSelect.innerHTML = models.map(m => `<option value="${m}">${m}</option>`).join('');
      
      // Try restoring saved model
      if (typeof chrome !== 'undefined' && chrome.storage) {
        chrome.storage.local.get(['llmModel'], (res) => {
          if (res.llmModel && models.includes(res.llmModel)) {
            llmModelSelect.value = res.llmModel;
          }
        });
      }
    }

    if (llmApiKeyInput) {
      llmApiKeyInput.addEventListener('input', updateLlmModels);
    }
    if (llmModelSelect) {
      llmModelSelect.addEventListener('change', () => {
        if (typeof chrome !== 'undefined' && chrome.storage) {
          chrome.storage.local.set({ llmModel: llmModelSelect.value });
        }
      });
    }

    if (aiDescribeBtn) {
      aiDescribeBtn.addEventListener("click", () => {
        const apiKey = llmApiKeyInput ? llmApiKeyInput.value.trim() : "";
        const model = llmModelSelect ? llmModelSelect.value : "";
        
        if (!apiKey) {
          alert("Please enter a valid API Key first.");
          return;
        }

        // Save API Key locally so it persists
        if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
          chrome.storage.local.set({ 'llmApiKey': apiKey });
        }

        aiDescribeBtn.disabled = true;
        aiDescribeBtn.innerText = "✨ Describing with AI...";

        if (window.wsClient && window.wsClient.readyState === WebSocket.OPEN) {
          // Infer provider from key again just for the payload
          let provider = 'Gemini';
          if (apiKey.startsWith('sk-ant-')) provider = 'Anthropic';
          else if (apiKey.startsWith('sk-or-')) provider = 'OpenRouter';
          else if (apiKey.startsWith('sk-')) provider = 'OpenAI';

          window.wsClient.send(JSON.stringify({
            jsonrpc: '2.0',
            method: 'generate_ai_descriptions',
            params: {
              segments: window.reviewState.segments,
              llmApiKey: apiKey,
              llmProvider: provider,
              llmModel: model
            },
            id: Date.now()
          }));
        } else {
          alert("WebSocket server is not connected. Make sure the local server is running.");
          aiDescribeBtn.disabled = false;
          aiDescribeBtn.innerText = "✨ Auto-Describe with Gemini";
        }
      });
    }

    // Load saved API key from local storage if available
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      chrome.storage.local.get(['llmApiKey', 'geminiApiKey'], (result) => {
        const key = result.llmApiKey || result.geminiApiKey;
        if (key) {
          if (llmApiKeyInput) {
            llmApiKeyInput.value = key;
            updateLlmModels();
          }
        } else {
          updateLlmModels(); // Initialize with default
        }
      });
    } else {
      updateLlmModels(); // Initialize with default
    }

    window.initWebSocket();
  };

  // If in Chrome extension environment, try loading from background events
  if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
    chrome.runtime.sendMessage({ type: 'GET_EVENTS' }, function(response) {
      if (response && response.events && response.events.length > 0) {
        window.reviewState.segments = segmentEventsLocally(response.events);
        window.renderSegments();
        finishInit();
      } else {
        // Fall back to storage
        if (chrome.storage && chrome.storage.local) {
          chrome.storage.local.get(['segmentedSession'], function(result) {
            if (result.segmentedSession && result.segmentedSession.length > 0) {
              window.reviewState.segments = result.segmentedSession;
            } else {
              window.reviewState.segments = JSON.parse(JSON.stringify(DEFAULT_MOCK_SEGMENTS));
            }
            window.renderSegments();
            finishInit();
          });
        } else {
          window.reviewState.segments = JSON.parse(JSON.stringify(DEFAULT_MOCK_SEGMENTS));
          window.renderSegments();
          finishInit();
        }
      }
    });
  } else {
    // Local testing or non-extension context
    window.reviewState.segments = JSON.parse(JSON.stringify(DEFAULT_MOCK_SEGMENTS));
    window.renderSegments();
    finishInit();
  }
};

// Helper to convert raw machine selectors and events into friendly human-readable actions
// Helper: Extract a human-readable field label from a long CSS selector
function extractFieldLabelFromSelector(selector) {
  if (!selector) return null;
  // Try to find meaningful ID like #email-input, #nav-search-submit-button, #add-to-cart-button
  const idMatch = selector.match(/#([a-zA-Z][\w\-]+)/);
  if (idMatch) {
    const id = idMatch[1];
    // Skip very generic IDs
    if (!['content', 'main', 'root', 'app', 'body', 'page', 'wrapper', 'container'].includes(id)) {
      // Convert kebab/snake to readable: add-to-cart-button -> Add to cart button
      const readable = id.replace(/[-_]/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
      return readable.charAt(0).toUpperCase() + readable.slice(1);
    }
  }
  // Try to find name attribute: input[name="email"] -> Email
  const nameMatch = selector.match(/\[name=["']?([\w\-]+)["']?\]/);
  if (nameMatch) {
    const name = nameMatch[1].replace(/[-_]/g, ' ');
    return name.charAt(0).toUpperCase() + name.slice(1);
  }
  // Try aria-label: [aria-label="Search"]
  const ariaMatch = selector.match(/\[aria-label=["']?([^"'\]]+)["']?\]/);
  if (ariaMatch) return ariaMatch[1];
  // Try placeholder: [placeholder="Search..."]
  const phMatch = selector.match(/\[placeholder=["']?([^"'\]]+)["']?\]/);
  if (phMatch) return phMatch[1];
  // Extract last meaningful tag + class from selector chain
  const parts = selector.split('>');
  const last = parts[parts.length - 1].trim();
  const tagMatch = last.match(/^([a-zA-Z][a-zA-Z0-9\-]*)/);
  if (tagMatch) {
    const tag = tagMatch[1].toLowerCase();
    if (tag === 'button') return 'button';
    if (tag === 'input') return 'input field';
    if (tag === 'a') return 'link';
    if (tag === 'textarea') return 'text area';
    if (tag === 'select') return 'dropdown';
    return `${tag} element`;
  }
  return null;
}

function getParameterName(event) {
  const selector = (event.selector || '').toLowerCase();
  
  if (selector.includes('email')) return 'EMAIL';
  if (selector.includes('password')) return 'PASSWORD';
  if (selector.includes('username') || selector.includes('user')) return 'USERNAME';
  if (selector.includes('amount')) return 'AMOUNT';
  if (selector.includes('desc') || selector.includes('description')) return 'DESCRIPTION';
  if (selector.includes('search')) return 'SEARCH_QUERY';
  
  const parts = selector.split('>');
  const lastPart = parts[parts.length - 1].trim();
  const idMatch = lastPart.match(/#([\w\-]+)/);
  if (idMatch) {
    return idMatch[1].toUpperCase().replace(/\-/g, '_');
  }
  const nameMatch = lastPart.match(/\[name=["']?([\w\-]+)["']?\]/);
  if (nameMatch) {
    return nameMatch[1].toUpperCase().replace(/\-/g, '_');
  }
  
  return 'INPUT_VALUE';
}

function getFriendlyEventDescription(event, parameterize = false) {
  if (!event) return 'Unknown action';

  const type = event.type;
  let selector = event.selector || '';
  let value = event.value || '';
  const selectorLower = selector.toLowerCase();

  // Determine field name - first try semantic extraction, then fallback keywords
  let fieldName = extractFieldLabelFromSelector(selector);
  if (!fieldName) {
    if (selectorLower.includes('email')) fieldName = 'Email field';
    else if (selectorLower.includes('password')) fieldName = 'Password field';
    else if (selectorLower.includes('username') || selectorLower.includes('user-name')) fieldName = 'Username field';
    else if (selectorLower.includes('search')) fieldName = 'Search bar';
    else if (selectorLower.includes('submit')) fieldName = 'Submit button';
    else if (selectorLower.includes('login') || selectorLower.includes('signin')) fieldName = 'Login button';
    else if (selectorLower.includes('amount')) fieldName = 'Amount input';
    else if (selectorLower.includes('desc') || selectorLower.includes('description')) fieldName = 'Description input';
    else fieldName = 'element';
  }

  if (type === 'nav' || type === 'navigate') {
    let path = event.url || '';
    try {
      const urlObj = new URL(event.url);
      // Show hostname + path but skip trivial '/' paths
      path = urlObj.pathname && urlObj.pathname !== '/' ? `${urlObj.hostname}${urlObj.pathname}` : urlObj.hostname;
    } catch (e) { /* keep raw url */ }
    return `Navigate to ${path}`;
  }

  if (type === 'click') {
    // Button value text is the best description
    if (value && value.trim().length > 0 && value.trim().length < 60) {
      const trimmed = value.trim();
      // Skip very generic values like empty strings or just punctuation
      if (trimmed.length > 1 || /[a-zA-Z0-9]/.test(trimmed)) {
        return `Click "${trimmed}"`;
      }
    }
    return `Click ${fieldName}`;
  }

  if (type === 'change' || type === 'input') {
    if (parameterize) {
      const paramName = getParameterName(event);
      return `Enter <${paramName}> into ${fieldName}`;
    }
    if (value && value.trim().length > 0) {
      return `Enter "${value.trim()}" into ${fieldName}`;
    }
    return `Clear value in ${fieldName}`;
  }

  if (type === 'focus') {
    return `Focus on ${fieldName}`;
  }

  if (type === 'scroll') {
    return `Scroll page`;
  }

  return `${type.charAt(0).toUpperCase() + type.slice(1)} ${fieldName}`;
}

// Render the segments list in the DOM
window.renderSegments = function() {
  const container = document.getElementById("segments-list");
  if (!container) return;

  container.innerHTML = "";

  // Update session summary text
  const summaryText = document.getElementById("session-summary-text");
  if (summaryText) {
    const totalSegments = window.reviewState.segments.length;
    const approvedCount = window.reviewState.segments.filter(s => s.confirmed).length;
    summaryText.innerText = `${totalSegments} segments detected. ${approvedCount} approved. Ready to export.`;
  }

  if (window.reviewState.segments.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <h3>No Segments Remaining</h3>
        <p>All segments have been merged or removed. Click "Reset to Default" to restore mock data.</p>
      </div>
    `;
    return;
  }

  window.reviewState.segments.forEach((segment, segmentIdx) => {
    // Calculate duration in seconds
    const durationSec = ((segment.end_ts - segment.start_ts) / 1000).toFixed(1);
    
    // Create card element
    const card = document.createElement("div");
    card.className = `segment-card ${segment.confirmed ? 'confirmed' : ''}`;
    card.id = `card-${segment.id}`;
    card.setAttribute("data-id", segment.id);

    // Build timeline items HTML
    let timelineItemsHtml = "";
    segment.events.forEach((event, eventIdx) => {
      const timeOffsetSec = ((event.timestamp - segment.start_ts) / 1000).toFixed(1);
      const friendlyText = getFriendlyEventDescription(event);

      timelineItemsHtml += `
        <div class="timeline-item" data-event-index="${eventIdx}">
          <div class="event-info">
            <span class="event-type-badge ${event.type}">${event.type}</span>
            <span class="event-details" title="Raw CSS Selector: ${event.selector || 'None'}">${friendlyText}</span>
          </div>
          <div class="event-info-right" style="display: flex; align-items: center; gap: 0.5rem;">
            <span class="event-time">+${timeOffsetSec}s</span>
            <div class="event-actions">
              <button class="event-btn split-btn" data-segment-id="${segment.id}" data-event-index="${eventIdx}" title="Split segment before this event">Split</button>
              <button class="event-btn delete remove-event-btn" data-segment-id="${segment.id}" data-event-index="${eventIdx}" title="Trim event">×</button>
            </div>
          </div>
        </div>
      `;
    });

    card.innerHTML = `
      <div class="segment-header">
        <div class="segment-title-area">
          <span class="segment-badge">Segment ${segmentIdx + 1}</span>
          <span class="segment-duration">${durationSec}s (${segment.events.length} events)</span>
        </div>
        <div class="segment-actions">
          <button class="btn-secondary approve-btn" data-id="${segment.id}">
            ${segment.confirmed ? '✓ Approved' : 'Approve'}
          </button>
        </div>
      </div>
      <div class="segment-body">
        <div class="description-container">
          <label class="description-label">Description</label>
          <textarea class="segment-desc" data-id="${segment.id}">${segment.description || ""}</textarea>
        </div>
        <div class="timeline-container">
          <div class="timeline-header">
            <span>Event Timeline</span>
            <span>Offset</span>
          </div>
          <div class="timeline">
            ${timelineItemsHtml}
          </div>
        </div>
      </div>
    `;

    // Append the card to container
    container.appendChild(card);

    // Append Merge Divider if there's a next segment
    if (segmentIdx < window.reviewState.segments.length - 1) {
      const divider = document.createElement("div");
      divider.className = "merge-divider";
      divider.innerHTML = `
        <button class="btn-merge-adjacent" data-index="${segmentIdx}">
          Merge Adjacent Segments
        </button>
      `;
      container.appendChild(divider);
    }
  });

  // Bind event listeners to dynamically rendered elements
  window.bindInteractiveEvents();
};

// Bind dynamic event listeners
window.bindInteractiveEvents = function() {
  // 1. Approve toggles
  document.querySelectorAll(".approve-btn").forEach(btn => {
    btn.addEventListener("click", (e) => {
      const segmentId = e.currentTarget.getAttribute("data-id");
      window.toggleConfirm(segmentId);
    });
  });

  // 2. Description textareas
  document.querySelectorAll(".segment-desc").forEach(textarea => {
    textarea.addEventListener("input", (e) => {
      const segmentId = e.currentTarget.getAttribute("data-id");
      const newDesc = e.currentTarget.value;
      window.updateDescription(segmentId, newDesc);
    });
  });

  // 3. Trim / Remove event buttons
  document.querySelectorAll(".remove-event-btn").forEach(btn => {
    btn.addEventListener("click", (e) => {
      const segmentId = e.currentTarget.getAttribute("data-segment-id");
      const eventIdx = parseInt(e.currentTarget.getAttribute("data-event-index"), 10);
      window.trimEvent(segmentId, eventIdx);
    });
  });

  // 4. Split segment buttons
  document.querySelectorAll(".split-btn").forEach(btn => {
    btn.addEventListener("click", (e) => {
      const segmentId = e.currentTarget.getAttribute("data-segment-id");
      const eventIdx = parseInt(e.currentTarget.getAttribute("data-event-index"), 10);
      window.splitSegment(segmentId, eventIdx);
    });
  });

  // 5. Merge adjacent segments buttons
  document.querySelectorAll(".btn-merge-adjacent").forEach(btn => {
    btn.addEventListener("click", (e) => {
      const index = parseInt(e.currentTarget.getAttribute("data-index"), 10);
      window.mergeSegments(index);
    });
  });
};

// Toggle confirmed status
window.toggleConfirm = function(segmentId) {
  const segment = window.reviewState.segments.find(s => s.id === segmentId);
  if (segment) {
    segment.confirmed = !segment.confirmed;
    window.renderSegments();
  }
};

// Update description
window.updateDescription = function(segmentId, newDesc) {
  const segment = window.reviewState.segments.find(s => s.id === segmentId);
  if (segment) {
    segment.description = newDesc;
  }
};

// Trim an event inside a segment
window.trimEvent = function(segmentId, eventIndex) {
  const segmentIdx = window.reviewState.segments.findIndex(s => s.id === segmentId);
  if (segmentIdx === -1) return;

  const segment = window.reviewState.segments[segmentIdx];
  segment.events.splice(eventIndex, 1);

  if (segment.events.length === 0) {
    // Remove the segment if empty
    window.reviewState.segments.splice(segmentIdx, 1);
  } else {
    // Recalculate timestamps
    segment.start_ts = segment.events[0].timestamp;
    segment.end_ts = segment.events[segment.events.length - 1].timestamp;
  }
  
  window.renderSegments();
};

// Merge adjacent segments (index and index + 1)
window.mergeSegments = function(index) {
  if (index < 0 || index >= window.reviewState.segments.length - 1) return;

  const firstSeg = window.reviewState.segments[index];
  const secondSeg = window.reviewState.segments[index + 1];

  // Merge events and sort by timestamp
  const mergedEvents = [...firstSeg.events, ...secondSeg.events].sort((a, b) => a.timestamp - b.timestamp);

  // Update first segment
  firstSeg.events = mergedEvents;
  firstSeg.start_ts = mergedEvents[0].timestamp;
  firstSeg.end_ts = mergedEvents[mergedEvents.length - 1].timestamp;
  
  // Merge descriptions
  firstSeg.description = `${firstSeg.description} & ${secondSeg.description}`;
  firstSeg.confirmed = false; // reset confirmation on merge to ensure review

  // Remove second segment
  window.reviewState.segments.splice(index + 1, 1);

  window.renderSegments();
};

// Split a segment at eventIndex (eventIndex becomes the start of the new segment)
window.splitSegment = function(segmentId, eventIndex) {
  // Cannot split at index 0 because that would leave the first segment empty
  if (eventIndex === 0) return;

  const segmentIdx = window.reviewState.segments.findIndex(s => s.id === segmentId);
  if (segmentIdx === -1) return;

  const segment = window.reviewState.segments[segmentIdx];
  if (eventIndex >= segment.events.length) return;

  const firstSegEvents = segment.events.slice(0, eventIndex);
  const secondSegEvents = segment.events.slice(eventIndex);

  // Generate unique new ID
  const newSegmentId = `seg-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;

  // Create new segment
  const newSegment = {
    id: newSegmentId,
    description: `Split from: ${segment.description}`,
    confirmed: false,
    start_ts: secondSegEvents[0].timestamp,
    end_ts: secondSegEvents[secondSegEvents.length - 1].timestamp,
    events: secondSegEvents
  };

  // Update existing segment
  segment.events = firstSegEvents;
  segment.start_ts = firstSegEvents[0].timestamp;
  segment.end_ts = firstSegEvents[firstSegEvents.length - 1].timestamp;
  segment.confirmed = false; // Reset confirmation

  // Insert new segment right after the current one
  window.reviewState.segments.splice(segmentIdx + 1, 0, newSegment);

  window.renderSegments();
};

// Helper to infer verification text based on final recorded events
function inferVerificationText(segments, defaultText) {
  let allEvents = [];
  segments.forEach(s => {
    if (s.events) allEvents.push(...s.events);
  });

  if (allEvents.length === 0) return defaultText;

  // Check for success navigation redirects
  const lastNav = [...allEvents].reverse().find(e => e.type === 'nav' || e.type === 'navigate');
  if (lastNav && lastNav.url) {
    try {
      const urlObj = new URL(lastNav.url);
      const path = urlObj.pathname;
      if (path.includes('success') || path.includes('dashboard') || path.includes('done') || path.includes('confirm')) {
        return `Confirm the browser redirects to \`${path}\` and the success state is fully loaded.`;
      }
    } catch (e) {
      // Ignore
    }
  }

  // Check for form submissions
  const lastClick = [...allEvents].reverse().find(e => e.type === 'click');
  if (lastClick) {
    let buttonName = '';
    if (lastClick.value && lastClick.value.trim().length > 0 && lastClick.value.trim().length < 20) {
      buttonName = lastClick.value.trim();
    } else {
      const sel = (lastClick.selector || '').toLowerCase();
      if (sel.includes('submit')) buttonName = 'Submit';
      else if (sel.includes('save')) buttonName = 'Save';
      else if (sel.includes('confirm')) buttonName = 'Confirm';
      else if (sel.includes('ok')) buttonName = 'OK';
    }
    
    if (buttonName) {
      return `Confirm the action finishes successfully and page feedback is visible after clicking "${buttonName}".`;
    }
  }

  return defaultText;
}

// Client-side markdown generator for browser downloads
// filterSkillEvents: remove focus events before clicks and consecutive duplicate scrolls
function filterSkillEvents(events) {
  if (!events || events.length === 0) return [];
  const filtered = [];
  for (let i = 0; i < events.length; i++) {
    const e = events[i];
    const next = events[i + 1];
    // Skip focus events that are immediately followed by click/change on the same element
    if (e.type === 'focus' && next && (next.type === 'click' || next.type === 'change' || next.type === 'input')) {
      const sameElement = e.selector && next.selector && (
        e.selector === next.selector ||
        next.selector.startsWith(e.selector.split('>')[0]) ||
        e.selector.includes(next.selector.split('>').pop().trim())
      );
      if (sameElement || !e.selector) continue; // skip this focus
    }
    // Skip consecutive scrolls that don't cross meaningful page boundaries
    if (e.type === 'scroll' && filtered.length > 0 && filtered[filtered.length - 1].type === 'scroll') {
      // Only keep scroll if it's a large position change or there's a meaningful gap
      const prevVal = filtered[filtered.length - 1].value || '0,0';
      const currVal = e.value || '0,0';
      const prevY = parseInt((prevVal.split(',')[1] || '0'), 10);
      const currY = parseInt((currVal.split(',')[1] || '0'), 10);
      if (Math.abs(currY - prevY) < 300) continue; // skip small scroll duplicates
    }
    filtered.push(e);
  }
  return filtered;
}

function clientGenerateSkillMarkdown(segments, skillName, skillDescription) {
  const name = skillName || 'unnamed-skill';
  const description = skillDescription || 'No description provided';
  const mode = 'headful-preferred';
  const auth_fallback = 'wait-for-user';

  // 1. Auto-detect auth details if present
  let auth_url = '';
  let auth_detection = '';
  let session_domains = [];

  let passwordEvent = null;
  segments.forEach(seg => {
    if (seg.events) {
      const found = seg.events.find(e => (e.selector || '').toLowerCase().includes('password'));
      if (found) passwordEvent = found;
    }
  });

  // Auto-infer session domains from all navigation URLs
  const visitedDomains = new Set();
  segments.forEach(seg => {
    if (seg.events) {
      seg.events.forEach(e => {
        if (e.url) {
          try { visitedDomains.add(new URL(e.url).hostname); } catch(ex) {}
        }
      });
    }
  });
  session_domains = [...visitedDomains].filter(d => d && d.length > 0);

  if (passwordEvent) {
    if (passwordEvent.url) {
      auth_url = passwordEvent.url;
    }
    if (passwordEvent.selector) {
      auth_detection = `element_absent[${passwordEvent.selector}]`;
    }
  }

  // Format domains for YAML
  let domainsYaml = ' []';
  if (session_domains.length > 0) {
    domainsYaml = '\n' + session_domains.map(d => `    - ${d}`).join('\n');
  }
  
  const frontmatter = [
    '---',
    `name: ${name}`,
    `description: ${description}`,
    'browser_session:',
    `  mode: ${mode}`,
    `  auth_detection: ${auth_detection}`,
    `  auth_fallback: ${auth_fallback}`,
    `  auth_url: ${auth_url}`,
    `  session_domains:${domainsYaml}`,
    `  requires_confirmation_gates: true`,
    '---'
  ].join('\n');

  const whenToUseSection = [
    '# When to use',
    `Use this skill when the user asks to: ${description}`,
    `Trigger phrases: "${name}", "${description.split(' ').slice(0, 5).join(' ')}"` 
  ].join('\n');

  // 2. Scan segments for parameters to enter
  const inferredInputs = {};
  segments.forEach(seg => {
    if (seg.events) {
      seg.events.forEach(event => {
        if (event.type === 'change' || event.type === 'input') {
          const param = getParameterName(event);
          const descName = extractFieldLabelFromSelector(event.selector) || getFriendlyEventDescription({ ...event, type: 'focus' }).replace('Focus on ', '');
          inferredInputs[param] = `The ${descName.toLowerCase()} to enter`;
        }
      });
    }
  });

  let inputsSection = '';
  const allInputs = [];
  Object.keys(inferredInputs).forEach(param => {
    allInputs.push(`\`${param}\`: ${inferredInputs[param]}`);
  });

  if (allInputs.length > 0) {
    inputsSection = '# Inputs (variable per run)\n' + allInputs.map(i => `- ${i}`).join('\n');
  }

  // 3. Security section
  let securitySection = '';
  if (session_domains.length > 0) {
    const domainsStr = session_domains.join(', ');
    securitySection = [
      '# Browser Session & Security Gates',
      `This skill operates on: ${domainsStr}.`,
      `- **Preferred:** Run in the user's existing headful browser window using the scoped \`chrome.debugger\` extension session (minimizes attack surface).`,
      `- **Fallback:** If headless mode is used, the agent navigates to the auth URL, pauses, pops up a headful window for manual login, and resumes after auth succeeds.`,
      `- **Safety Gates:** All write actions (clicks on submit/delete, form inputs) are subject to confirmation gates for the first 3 runs.`
    ].join('\n');
  } else {
    securitySection = [
      '# Browser Session & Security Gates',
      `This skill requires a browser session.`,
      `- **Preferred:** Run in the user's existing headful browser window using the scoped \`chrome.debugger\` extension session (minimizes attack surface).`,
      `- **Fallback:** If headless mode is used, the agent navigates to the auth URL, pauses, pops up a headful window for manual login, and resumes after auth succeeds.`,
      `- **Safety Gates:** All write actions (clicks on submit/delete, form inputs) are subject to confirmation gates for the first 3 runs.`
    ].join('\n');
  }

  // 4. Steps — filter noise events per segment
  let stepsList = [];
  let globalStepIndex = 1;

  segments.forEach((segment) => {
    const desc = segment.description || `Perform action sequence`;
    stepsList.push(`${globalStepIndex++}. **${desc}**`);
    if (segment.events && segment.events.length > 0) {
      const cleanEvents = filterSkillEvents(segment.events);
      cleanEvents.forEach((event) => {
        const action = getFriendlyEventDescription(event, true);
        // Don't emit trivial focus-only lines, scroll-only runs, etc.
        if (event.type === 'focus') return; // skip focus events entirely in the output
        stepsList.push(`   - ${action}`);
      });
    }
  });

  const stepsSection = [
    '# Steps',
    stepsList.length > 0 ? stepsList.join('\n') : 'No steps recorded.'
  ].join('\n');

  const defaultVerification = 'Verify the task completed successfully.';
  const verificationSection = [
    '# Verification',
    inferVerificationText(segments, defaultVerification)
  ].join('\n');

  // 5. Compact metadata — just selectors and values, no screenshots
  let allEvents = [];
  segments.forEach((segment) => {
    if (segment.events) {
      segment.events.forEach(e => {
        const { screenshot, ...cleanEvent } = e;
        allEvents.push(cleanEvent);
      });
    }
  });

  const metadataSection = [
    '# Target Events (Metadata)',
    '```json',
    JSON.stringify(allEvents, null, 2),
    '```'
  ].join('\n');

  const parts = [
    frontmatter,
    whenToUseSection
  ];

  if (inputsSection) {
    parts.push(inputsSection);
  }

  parts.push(securitySection);
  parts.push(stepsSection);
  parts.push(verificationSection);
  parts.push(metadataSection);

  return parts.join('\n\n') + '\n';
}

// Export skills handler — generates skill draft, sends to Gemini for refinement, shows preview modal
window.exportSkills = function() {
  const confirmedSegments = window.reviewState.segments.filter(s => s.confirmed);
  
  if (confirmedSegments.length === 0) {
    alert("Please approve at least one segment before exporting.");
    return;
  }

  // Read from new input fields (fallback to reviewState)
  const skillNameEl = document.getElementById('skill-name-input');
  const skillDescEl = document.getElementById('skill-desc-input');
  const skillName = (skillNameEl && skillNameEl.value.trim()) || window.reviewState.skillName || 'unnamed-skill';
  const skillDescription = (skillDescEl && skillDescEl.value.trim()) || window.reviewState.skillDescription || 'Recorded workflow';
  window.reviewState.skillName = skillName;
  window.reviewState.skillDescription = skillDescription;

  // Generate the draft skill markdown
  const draftMarkdown = clientGenerateSkillMarkdown(confirmedSegments, skillName, skillDescription);

  // Function to trigger the actual file download
  function downloadSkillMarkdown(markdown) {
    let extractedName = skillName;
    const nameMatch = markdown.match(/^\s*name:\s*(.+)$/m);
    if (nameMatch && nameMatch[1]) {
      extractedName = nameMatch[1].replace(/['"]/g, '').trim();
    }

    let baseName = extractedName.replace(/\s+/g, '-').replace(/[^a-zA-Z0-9\-_]/g, '');
    if (!baseName) baseName = 'unnamed-skill';

    const files = [
      { name: `${baseName}/SKILL.md`, data: new TextEncoder().encode(markdown) }
    ];

    try {
      const zipData = createZip(files);
      const zipBlob = new Blob([zipData], { type: 'application/zip' });
      const url = URL.createObjectURL(zipBlob);
      const filename = `${baseName}.zip`;

      if (typeof chrome !== 'undefined' && chrome.downloads && chrome.downloads.download) {
        chrome.downloads.download({
          url: url,
          filename: filename,
          saveAs: false
        }, () => {
          URL.revokeObjectURL(url);
          window.showExportSuccessBanner();
        });
      } else {
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        window.showExportSuccessBanner();
      }
    } catch (zipErr) {
      console.error('[SkillTracer] Failed to create or download ZIP:', zipErr);
      window.showExportSuccessBanner();
    }
  }

  // Show the refinement preview modal
  function showRefineModal(markdown, title) {
    const modal = document.getElementById('refine-modal');
    const preview = document.getElementById('refine-preview');
    const titleEl = document.getElementById('refine-modal-title');
    if (!modal || !preview) {
      downloadSkillMarkdown(markdown);
      return;
    }
    if (titleEl) titleEl.textContent = title || '✨ Gemini-Refined SKILL.md Preview';
    
    // Show voice-refine-notice if voice narration transcript is available
    const voiceNotice = document.getElementById('voice-refine-notice');
    if (voiceNotice) {
      if (window.reviewState.voiceTranscript) {
        voiceNotice.style.display = 'flex';
      } else {
        voiceNotice.style.display = 'none';
      }
    }

    preview.value = markdown;
    modal.style.display = 'flex';
    // Close button
    const closeBtn = document.getElementById('refine-modal-close');
    if (closeBtn) {
      closeBtn.onclick = () => { modal.style.display = 'none'; };
    }
    // Download button
    const downloadBtn = document.getElementById('refine-download-btn');
    if (downloadBtn) {
      downloadBtn.onclick = () => {
        modal.style.display = 'none';
        downloadSkillMarkdown(preview.value);
      };
    }
    // Regenerate button
    const regenBtn = document.getElementById('refine-regenerate-btn');
    if (regenBtn) {
      regenBtn.onclick = () => {
        if (!window.wsClient || window.wsClient.readyState !== WebSocket.OPEN) {
          // Attempt to reconnect if dead
          window.initWebSocket();
          setTimeout(() => {
            if (window.wsClient && window.wsClient.readyState === WebSocket.OPEN) {
              if (titleEl) titleEl.textContent = '⏳ Re-refining with Gemini...';
              preview.value = '⏳ Waiting for Gemini to refine your skill...';
              triggerGeminiRefinement(draftMarkdown, skillName, skillDescription);
            } else {
              alert("Cannot connect to local server. Please ensure SkillTracer background server is running.");
            }
          }, 800);
          return;
        }
        
        if (titleEl) titleEl.textContent = '⏳ Re-refining with Gemini...';
        preview.value = '⏳ Waiting for Gemini to refine your skill...';
        triggerGeminiRefinement(draftMarkdown, skillName, skillDescription);
      };
    }
  }

  // Try Gemini refinement via WebSocket, fallback to draft preview
  function triggerGeminiRefinement(draft, name, desc) {
    const apiKeyEl = document.getElementById('llm-api-key');
    const modelEl = document.getElementById('llm-model-select');
    const apiKey = (apiKeyEl && apiKeyEl.value.trim()) || '';
    const model = (modelEl && modelEl.value) || '';

    let provider = 'Gemini';
    if (apiKey.startsWith('sk-ant-')) provider = 'Anthropic';
    else if (apiKey.startsWith('sk-or-')) provider = 'OpenRouter';
    else if (apiKey.startsWith('sk-')) provider = 'OpenAI';

    if (window.wsClient && window.wsClient.readyState === WebSocket.OPEN) {
      // Request refinement from server
      const reqId = Date.now();
      window.reviewState._pendingRefineId = reqId;
      window.wsClient.send(JSON.stringify({
        jsonrpc: '2.0',
        method: 'refine_skill',
        params: { draftMarkdown: draft, skillName: name, skillDescription: desc, llmApiKey: apiKey, llmProvider: provider, llmModel: model, voiceTranscript: window.reviewState.voiceTranscript || '' },
        id: reqId
      }));
    } else {
      // No WS — show draft with note
      showRefineModal(draft, '📝 SKILL.md Preview (offline — AI not available)');
    }
  }

  // Dispatch event to WS to also deploy via Node FS
  if (window.wsClient && window.wsClient.readyState === 1) {
    chrome.storage.local.get(['lastRecordedAudio'], (result) => {
      window.wsClient.send(JSON.stringify({
        jsonrpc: '2.0',
        id: Date.now(),
        method: 'export_skills',
        params: {
          segments: confirmedSegments,
          skillName: skillName,
          skillDescription: skillDescription,
          lastRecordedAudio: result.lastRecordedAudio || null,
          options: {
            skillName: skillName,
            description: skillDescription,
            browser_session: { mode: 'headful-preferred', requires_confirmation_gates: true }
          }
        }
      }));
    });
  }

  // Show loading in modal while we refine
  const modal = document.getElementById('refine-modal');
  const preview = document.getElementById('refine-preview');
  const titleEl = document.getElementById('refine-modal-title');
  if (modal && preview) {
    if (titleEl) titleEl.textContent = '⏳ Gemini is refining your skill...';
    preview.value = '⏳ Generating AI-refined skill. This takes a few seconds...';
    modal.style.display = 'flex';
    const closeBtn = document.getElementById('refine-modal-close');
    if (closeBtn) closeBtn.onclick = () => { modal.style.display = 'none'; };
    const downloadBtn = document.getElementById('refine-download-btn');
    if (downloadBtn) downloadBtn.onclick = () => { modal.style.display = 'none'; downloadSkillMarkdown(preview.value); };
    const regenBtn = document.getElementById('refine-regenerate-btn');
    if (regenBtn) regenBtn.onclick = () => {
      if (!window.wsClient || window.wsClient.readyState !== WebSocket.OPEN) {
        window.initWebSocket();
        setTimeout(() => {
          if (window.wsClient && window.wsClient.readyState === WebSocket.OPEN) {
            if (titleEl) titleEl.textContent = '⏳ Re-refining with Gemini...';
            preview.value = '⏳ Waiting for Gemini to refine your skill...';
            triggerGeminiRefinement(draftMarkdown, skillName, skillDescription);
          } else {
            alert("Cannot connect to local server. Please ensure SkillTracer background server is running.");
          }
        }, 800);
        return;
      }
      if (titleEl) titleEl.textContent = '⏳ Re-refining with Gemini...';
      preview.value = '⏳ Waiting for Gemini to refine your skill...';
      triggerGeminiRefinement(draftMarkdown, skillName, skillDescription);
    };
  }

  // Kick off refinement
  triggerGeminiRefinement(draftMarkdown, skillName, skillDescription);

  // Save pending refine handler on wsClient
  window.reviewState._onRefineResult = showRefineModal;
};

// Store the download function on window so WS response handler can access it
window._downloadSkillMarkdown = function(markdown, skillName) {
  let extractedName = skillName || 'skill';
  const nameMatch = markdown.match(/^\s*name:\s*(.+)$/m);
  if (nameMatch && nameMatch[1]) {
    extractedName = nameMatch[1].replace(/['"]/g, '').trim();
  }

  let baseName = extractedName.replace(/\s+/g, '-').replace(/[^a-zA-Z0-9\-_]/g, '');
  if (!baseName) baseName = 'skill';

  const files = [
    { name: `${baseName}/SKILL.md`, data: new TextEncoder().encode(markdown) }
  ];

  try {
    const zipData = createZip(files);
    const zipBlob = new Blob([zipData], { type: 'application/zip' });
    const url = URL.createObjectURL(zipBlob);
    const filename = `${baseName}.zip`;

    if (typeof chrome !== 'undefined' && chrome.downloads && chrome.downloads.download) {
      chrome.downloads.download({
        url: url,
        filename: filename,
        saveAs: false
      }, () => {
        URL.revokeObjectURL(url);
      });
    } else {
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }
  } catch (zipErr) {
    console.error('[SkillTracer] Failed to create or download ZIP:', zipErr);
  }
};

window.showExportSuccessBanner = function() {
  const alertBanner = document.getElementById("alert-banner");
  if (alertBanner) {
    alertBanner.style.display = "block";
    // Scroll to top to see banner
    try {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e) {
      // Ignore JSDOM "Not implemented" errors during testing
    }
    setTimeout(() => {
      alertBanner.style.display = "none";
    }, 5000);
  }
};

// Automatically initialize when loaded (in browser context)
if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  document.addEventListener("DOMContentLoaded", window.initReview);
}

// WebSocket client connection for auth handshake and confirmation gates
window.initWebSocket = function(port) {
  port = port || 8080;
  // Only connect in browser context (not JSDOM)
  if (typeof WebSocket === 'undefined') return null;
  const ws = new WebSocket('ws://127.0.0.1:' + port + '?role=client');
  window.wsClient = ws;
  ws.onopen = function() {
    console.log('[SkillTracer] WS connected');
    
    // Check if audio exists in storage and trigger transcription
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      chrome.storage.local.get(['lastRecordedAudio', 'llmApiKey'], (result) => {
        if (result.lastRecordedAudio) {
          const cardEl = document.getElementById("voice-transcript-card");
          const statusEl = document.getElementById("voice-transcript-status");
          const textEl = document.getElementById("voice-transcript-text");
          if (cardEl) cardEl.style.display = "flex";
          if (statusEl) statusEl.textContent = "Transcribing voice recording...";
          if (textEl) textEl.textContent = "Processing audio...";
          
          const apiKey = result.llmApiKey || '';
          let provider = 'Gemini';
          if (apiKey.startsWith('sk-ant-')) provider = 'Anthropic';
          else if (apiKey.startsWith('sk-or-')) provider = 'OpenRouter';
          else if (apiKey.startsWith('sk-')) provider = 'OpenAI';

          ws.send(JSON.stringify({
            jsonrpc: '2.0',
            method: 'transcribe_audio',
            params: {
              audioBase64: result.lastRecordedAudio,
              llmApiKey: apiKey,
              llmProvider: provider
            },
            id: Date.now()
          }));
        }
      });
    }

    // Automatically trigger AI description if segments are generic
    setTimeout(() => {
      const segments = window.reviewState.segments || [];
      const hasGeneric = segments.some(s => !s.description || s.description.startsWith('Perform actions on') || s.description === 'Perform action sequence');
      if (hasGeneric) {
        const aiDescribeBtn = document.getElementById("ai-describe-btn");
        if (aiDescribeBtn && !aiDescribeBtn.disabled) {
          console.log('[SkillTracer] Generic segments detected. Auto-triggering Gemini VLM descriptions...');
          aiDescribeBtn.click();
        }
      }
    }, 800);
  };
  ws.onmessage = function(event) {
    let data;
    try { data = JSON.parse(event.data); } catch(e) { return; }
    if (data.method === 'request_auth') {
      window.handleAuthRequest(data.params.auth_url, data.id, ws);
    } else if (data.method === 'request_confirmation') {
      window.handleConfirmationRequest(data.params.action, data.params.selector, data.id, ws);
    } else if (data.result && data.result.transcript !== undefined) {
      // Handle transcribe_audio response
      const transcript = data.result.transcript;
      window.reviewState.voiceTranscript = transcript;
      
      const statusEl = document.getElementById("voice-transcript-status");
      const textEl = document.getElementById("voice-transcript-text");
      if (statusEl) statusEl.textContent = "✓ Transcribed successfully!";
      if (textEl) {
        textEl.textContent = transcript || "(Spoken instructions were empty or silent)";
      }
    } else if (data.result && data.result.refinedMarkdown) {
      // Handle refine_skill response — show refined skill in preview modal
      const refinedMarkdown = data.result.refinedMarkdown;
      const onRefineResult = window.reviewState._onRefineResult;
      if (onRefineResult) {
        onRefineResult(refinedMarkdown, '✨ Gemini-Refined SKILL.md — Ready to Download');
      } else {
        // Fallback: update the preview textarea directly if visible
        const preview = document.getElementById('refine-preview');
        const titleEl = document.getElementById('refine-modal-title');
        if (preview) preview.value = refinedMarkdown;
        if (titleEl) titleEl.textContent = '✨ Gemini-Refined SKILL.md — Ready to Download';
      }
    } else if (data.result && data.result.segments) {
      // Handle generate_ai_descriptions response
      window.reviewState.segments = data.result.segments;
      window.renderSegments();
      const aiDescribeBtn = document.getElementById("ai-describe-btn");
      if (aiDescribeBtn) {
        aiDescribeBtn.disabled = false;
        aiDescribeBtn.innerText = "✨ Auto-Describe with Gemini";
      }
      // Don't block with alert — show subtle banner instead
      const alertBanner = document.getElementById("alert-banner");
      if (alertBanner) {
        alertBanner.textContent = "✨ Segment descriptions generated by Gemini 2.5 Flash!";
        alertBanner.style.display = "block";
        setTimeout(() => { alertBanner.style.display = "none"; alertBanner.textContent = "✓ Skills successfully exported! Check your configured directory."; }, 4000);
      }
    } else if (data.error && data.error.message) {
      // Handle errors from both describe and refine calls
      const aiDescribeBtn = document.getElementById("ai-describe-btn");
      if (aiDescribeBtn) {
        aiDescribeBtn.disabled = false;
        aiDescribeBtn.innerText = "✨ Auto-Describe with Gemini";
      }
      // If we were waiting for a refine result, show draft in modal with error note
      const preview = document.getElementById('refine-preview');
      const titleEl = document.getElementById('refine-modal-title');
      if (preview && preview.value.includes('⏳')) {
        if (titleEl) titleEl.textContent = '📝 SKILL.md Preview (Gemini refinement failed)';
        // Keep whatever draft was shown but update label
        const onRefineResult = window.reviewState._onRefineResult;
        // The draft is already in the textarea from the loading state
        if (!preview.value || preview.value.includes('⏳')) {
          preview.value = '# Error\nGemini refinement failed: ' + data.error.message + '\n\nPlease check your API key and try again.';
        }
      } else {
        alert("AI Description failed: " + data.error.message);
      }
    }
  };
  ws.onerror = function(err) { console.warn('[SkillTracer] WS error:', err); };
  return ws;
};

window.showModal = function(el) { if (el) el.classList.add('active'); };
window.hideModal = function(el) { if (el) el.classList.remove('active'); };

window.handleAuthRequest = function(authUrl, requestId, ws) {
  const modal = document.getElementById('auth-modal');
  const urlEl = document.getElementById('auth-modal-url');
  const btn = document.getElementById('auth-confirm-btn');
  if (!modal) return;
  if (urlEl) urlEl.textContent = authUrl || '';
  window.showModal(modal);
  btn.onclick = function() {
    window.hideModal(modal);
    if (ws && ws.readyState === 1) {
      ws.send(JSON.stringify({ jsonrpc: '2.0', id: requestId, method: 'auth_complete', params: { status: 'ok' } }));
    }
  };
};

window.handleConfirmationRequest = function(action, selector, requestId, ws) {
  const modal = document.getElementById('confirm-modal');
  const actionEl = document.getElementById('confirm-action');
  const selectorEl = document.getElementById('confirm-selector');
  const approveBtn = document.getElementById('confirm-approve-btn');
  const rejectBtn = document.getElementById('confirm-reject-btn');
  if (!modal) return;
  if (actionEl) actionEl.textContent = action || '';
  if (selectorEl) selectorEl.textContent = selector || '';
  window.showModal(modal);
  approveBtn.onclick = function() {
    window.hideModal(modal);
    if (ws && ws.readyState === 1) {
      ws.send(JSON.stringify({ jsonrpc: '2.0', id: requestId, method: 'confirmation_response', params: { approved: true } }));
    }
  };
  rejectBtn.onclick = function() {
    window.hideModal(modal);
    if (ws && ws.readyState === 1) {
      ws.send(JSON.stringify({ jsonrpc: '2.0', id: requestId, method: 'confirmation_response', params: { approved: false } }));
    }
  };
};
