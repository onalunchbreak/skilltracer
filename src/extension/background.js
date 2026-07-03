'use strict';

// ── Side Panel: open on toolbar icon click (no popup) ──────────────
if (typeof chrome !== 'undefined' && chrome.sidePanel) {
  // Tell Chrome: clicking the action button should open the side panel
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
}

if (typeof chrome !== 'undefined' && chrome.action) {
  // Force disable any floating popup so the onClicked listener can fire
  chrome.action.setPopup({ popup: '' });
  
  if (chrome.sidePanel) {
    chrome.action.onClicked.addListener((tab) => {
      chrome.sidePanel.open({ windowId: tab.windowId });
    });
  }
}

let state = {
  status: 'idle',
  events: [],
  startTime: null,
  endTime: null,
  sessionId: null
};

let activePopupPort = null;

// Load state from local storage on startup (just in case)
if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
  chrome.storage.local.get(['skilltracerState', 'isRecording'], (result) => {
    if (result && result.skilltracerState) {
      state = result.skilltracerState;
    }
    if (result && result.isRecording) {
      state.status = 'recording';
    }
  });
}

// Helper to broadcast state updates to popup
function broadcastStateUpdate() {
  if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
    try {
      chrome.runtime.sendMessage({
        type: 'STATE_UPDATE',
        state: {
          status: state.status,
          eventCount: state.events.length,
          startTime: state.startTime,
          endTime: state.endTime,
          sessionId: state.sessionId
        }
      }, () => {
        // Suppress Unchecked runtime.lastError
        const err = chrome.runtime.lastError;
      });
    } catch (e) {
      // Ignore
    }
  }
}

// (Port tracking removed as we now use simple sendMessage broadcasting)

// Expose state and functions for testing environment
if (typeof global !== 'undefined') {
  global.getSkilltracerState = () => state;
  global.setSkilltracerState = (newState) => { state = { ...state, ...newState }; };
  global.getAccumulatedEvents = () => state.events;
}

if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    // Handle events from content script
    const isControlCommand = message && message.type && [
      'GET_STATE', 'START_RECORDING', 'STOP_RECORDING', 'GET_EVENTS', 'OPEN_REVIEW', 'EXPORT_SKILLS', 'STATE_UPDATE', 'DISCARD_SESSION'
    ].includes(message.type);
    
    const isCaptureEvent = message && (message.source === 'browser' || !isControlCommand);

    if (isCaptureEvent) {
      if (state.status === 'recording') {
        if (typeof chrome !== 'undefined' && chrome.tabs && chrome.tabs.captureVisibleTab) {
          chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
            if (tabs && tabs[0] && tabs[0].url && !tabs[0].url.startsWith('chrome://') && !tabs[0].url.startsWith('about:')) {
              try {
                chrome.tabs.captureVisibleTab(tabs[0].windowId, { format: 'jpeg', quality: 40 }, (dataUrl) => {
                  if (chrome.runtime.lastError) {
                    state.events.push(message);
                  } else if (dataUrl) {
                    const base64 = dataUrl.split(',')[1];
                    message.screenshot = base64;
                    state.events.push(message);
                  } else {
                    state.events.push(message);
                  }
                  broadcastStateUpdate();
                });
              } catch (e) {
                state.events.push(message);
                broadcastStateUpdate();
              }
            } else {
              state.events.push(message);
              broadcastStateUpdate();
            }
          });
        } else {
          state.events.push(message);
          broadcastStateUpdate();
        }
      }
      return;
    }

    // Handle command messages from popup or review UI
    switch (message.type) {
      case 'GET_STATE':
        sendResponse({
          status: state.status,
          eventCount: state.events.length,
          startTime: state.startTime,
          endTime: state.endTime,
          sessionId: state.sessionId
        });
        break;

      case 'START_RECORDING':
        state.status = 'recording';
        state.events = [];
        state.startTime = Date.now();
        state.endTime = null;
        state.sessionId = 'session_' + Math.random().toString(36).substr(2, 9);
        
        if (chrome.storage && chrome.storage.local) {
          chrome.storage.local.set({ skilltracerState: state });
        }
        
        // Start audio recording via offscreen document asynchronously using promises
        if (chrome.offscreen) {
          chrome.offscreen.hasDocument()
            .then((hasDoc) => {
              if (!hasDoc) {
                return chrome.offscreen.createDocument({
                  url: 'offscreen.html',
                  reasons: ['USER_MEDIA'],
                  justification: 'Recording user voice for SkillTracer'
                }).then(() => {
                  return chrome.runtime.sendMessage({ type: 'START_AUDIO_RECORDING' });
                });
              } else {
                return chrome.runtime.sendMessage({ type: 'START_AUDIO_RECORDING' });
              }
            })
            .catch((e) => {
              console.error('[SkillTracer] Failed to start audio recording:', e);
            });
        }
        
        sendResponse({
          status: state.status,
          eventCount: 0,
          startTime: state.startTime,
          endTime: null,
          sessionId: state.sessionId
        });
        broadcastStateUpdate();
        break;

      case 'STOP_RECORDING':
        if (state.status === 'recording') {
          state.status = 'processing';
          state.endTime = Date.now();
          broadcastStateUpdate();

          // Send response immediately to satisfy status checks
          sendResponse({
            status: state.status,
            eventCount: state.events.length,
            startTime: state.startTime,
            endTime: state.endTime,
            sessionId: state.sessionId
          });

          // Stop audio recording in background separately using non-blocking promises
          if (chrome.offscreen) {
            chrome.offscreen.hasDocument()
              .then((hasDoc) => {
                if (hasDoc) {
                  return chrome.runtime.sendMessage({ type: 'STOP_AUDIO_RECORDING' })
                    .then((res) => {
                      if (res && res.success && res.audio) {
                        chrome.storage.local.set({ lastRecordedAudio: res.audio });
                      }
                      return chrome.offscreen.closeDocument();
                    });
                }
              })
              .catch((e) => {
                console.error('[SkillTracer] Failed to stop audio recording:', e);
              });
          }

          // Simulate UI processing delay for smooth transitions and tests
          setTimeout(() => {
            state.status = 'ready';
            if (chrome.storage && chrome.storage.local) {
              chrome.storage.local.set({
                skilltracerState: state,
                lastRecordedSession: state.events
              });
            }
            broadcastStateUpdate();
          }, 500);
          
          return; // Let the message channel close as sendResponse has been called
        } else {
          sendResponse({
            status: state.status,
            eventCount: state.events.length,
            startTime: state.startTime,
            endTime: state.endTime,
            sessionId: state.sessionId
          });
        }
        break;

      case 'GET_EVENTS':
        sendResponse({
          events: state.events,
          sessionId: state.sessionId
        });
        break;

      case 'DISCARD_SESSION':
        state = {
          status: 'idle',
          events: [],
          startTime: null,
          endTime: null,
          sessionId: null
        };
        if (chrome.storage && chrome.storage.local) {
          chrome.storage.local.set({ skilltracerState: state });
        }
        broadcastStateUpdate();
        sendResponse({ success: true });
        break;

      case 'OPEN_REVIEW':
        const reviewUrl = chrome.runtime.getURL('review.html') + (state.sessionId ? `?sessionId=${state.sessionId}` : '');
        chrome.tabs.create({ url: reviewUrl });
        sendResponse({ success: true });
        break;

      case 'MIC_PERMISSION_GRANTED':
        sendResponse({ success: true });
        break;

      case 'EXPORT_SKILLS':
        sendResponse({ success: true });
        break;

      default:
        sendResponse({ success: false, error: 'Unknown command' });
        break;
    }
  });
}

// Configure side panel behavior on startup/install
if (typeof chrome !== 'undefined' && chrome.sidePanel && chrome.sidePanel.setPanelBehavior) {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch((error) => {
    console.error('[SkillTracer] Failed to set side panel behavior:', error);
  });
}
