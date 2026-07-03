'use strict';

let timerInterval = null;
let currentStatus = 'idle';
let recordingStartTime = null;
let finalDuration = '—';
let finalEventCount = 0;
let isInitialLoad = true;
let viewingDraft = false;

// Format ms → mm:ss
function formatTime(ms) {
  if (!ms || ms < 0) return '00:00';
  const s = Math.floor(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

// Show one state view, hide the others
function showStateView(name) {
  ['state-idle', 'state-recording', 'state-done'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.style.display = id === name ? 'flex' : 'none';
  });
}

// Update the full UI from a state object
function updateUI(state) {
  if (!state) return;
  
  if (isInitialLoad) {
    isInitialLoad = false;
    if (state.status === 'ready') {
      viewingDraft = true;
    }
  }

  currentStatus = viewingDraft ? 'idle' : (state.status || 'idle');
  
  const draftBanner = document.getElementById('draft-banner');
  if (draftBanner) {
    draftBanner.style.display = viewingDraft ? 'flex' : 'none';
  }

  const recordBtn = document.getElementById('record-btn');
  const reviewBtn = document.getElementById('review-btn');
  const discardBtn = document.getElementById('discard-btn');
  const overlay = document.getElementById('processing-overlay');

  // Hide overlay by default
  if (overlay) overlay.classList.remove('active');
  const eventCount  = document.getElementById('event-count');
  const durationEl  = document.getElementById('duration');

  // Stop any running timer
  if (currentStatus !== 'recording' && timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }

  if (currentStatus === 'idle') {
    showStateView('state-idle');

    recordBtn.className = 'btn-cta btn-start';
    recordBtn.innerHTML = '<span class="btn-icon-record"></span> Start recording';
    recordBtn.disabled = false;
    reviewBtn.style.display = 'none';
    discardBtn.style.display = 'none';

  } else if (currentStatus === 'recording') {
    showStateView('state-recording');
    recordingStartTime = state.startTime || Date.now();

    recordBtn.className = 'btn-cta btn-stop';
    recordBtn.innerHTML = '■ Stop recording';
    recordBtn.disabled = false;
    reviewBtn.style.display = 'none';
    discardBtn.style.display = 'none';

    if (eventCount) eventCount.textContent = state.eventCount || 0;

    // Tick the live timer
    if (!timerInterval) {
      const tick = () => {
        if (durationEl) durationEl.textContent = formatTime(Date.now() - recordingStartTime);
      };
      tick();
      timerInterval = setInterval(tick, 1000);
    }

  } else if (currentStatus === 'processing') {
    showStateView('state-recording'); // keep recording view while processing

    // Show the blur overlay
    if (overlay) overlay.classList.add('active');

    recordBtn.className = 'btn-cta btn-start';
    recordBtn.disabled = true;
    recordBtn.innerHTML = 'Stop recording';
    reviewBtn.style.display = 'none';
    discardBtn.style.display = 'none';

  } else if (currentStatus === 'ready') {
    // Capture final counts for done screen
    finalEventCount = state.eventCount || finalEventCount;
    if (state.endTime && state.startTime) {
      finalDuration = formatTime(state.endTime - state.startTime);
    } else if (recordingStartTime) {
      finalDuration = formatTime(Date.now() - recordingStartTime);
    }

    showStateView('state-done');

    const doneCount = document.getElementById('done-event-count');
    const doneDur   = document.getElementById('done-duration');
    if (doneCount) doneCount.textContent = finalEventCount;
    if (doneDur)   doneDur.textContent   = finalDuration;

    recordBtn.className = 'btn-cta btn-start';
    recordBtn.innerHTML = '<span class="btn-icon-record"></span> Record another';
    recordBtn.disabled = false;
    reviewBtn.style.display = 'flex';
    discardBtn.style.display = 'flex';
  }
}

// Safe chrome.runtime.sendMessage wrapper
function safeSendMessage(message, callback) {
  if (typeof chrome === 'undefined' || !chrome.runtime || !chrome.runtime.sendMessage) {
    if (callback) callback(null);
    return;
  }
  try {
    chrome.runtime.sendMessage(message, (response) => {
      const err = chrome.runtime.lastError; // mark as handled
      if (callback) callback(response, err);
    });
  } catch (e) {
    if (callback) callback(null, e);
  }
}

// Fetch current state on open
function checkState() {
  safeSendMessage({ type: 'GET_STATE' }, (response, err) => {
    if (!err && response) {
      finalEventCount = response.eventCount || 0;
      updateUI(response);
    }
  });
}

// ── Event listeners ──────────────────────────────────────────────

document.getElementById('record-btn').addEventListener('click', () => {
  if (currentStatus === 'idle' || currentStatus === 'ready') {
    function startCountdownAndRecording() {
      const countdownOverlay = document.getElementById('countdown-overlay');
      const countdownNum = document.getElementById('countdown-number');
      
      if (countdownOverlay && countdownNum) {
        // Start 3-second countdown
        let count = 3;
        countdownNum.textContent = count;
        countdownOverlay.classList.add('active');
        
        const interval = setInterval(() => {
          count--;
          if (count > 0) {
            // Force a tiny reflow trick to restart CSS animation per number
            countdownNum.style.animation = 'none';
            countdownNum.offsetHeight; /* trigger reflow */
            countdownNum.style.animation = null; 
            countdownNum.textContent = count;
          } else {
            clearInterval(interval);
            countdownOverlay.classList.remove('active');
            safeSendMessage({ type: 'START_RECORDING' }, (response, err) => {
              if (!err && response) updateUI(response);
            });
          }
        }, 1000);
      } else {
        // Fallback
        safeSendMessage({ type: 'START_RECORDING' }, (response, err) => {
          if (!err && response) updateUI(response);
        });
      }
    }

    if (chrome.storage && chrome.storage.local) {
      chrome.storage.local.get(['micPermissionGranted'], (result) => {
        if (result.micPermissionGranted) {
          startCountdownAndRecording();
        } else {
          chrome.tabs.create({ url: chrome.runtime.getURL('permission.html') });
        }
      });
    } else {
      chrome.tabs.create({ url: chrome.runtime.getURL('permission.html') });
    }
  } else if (currentStatus === 'recording') {
    safeSendMessage({ type: 'STOP_RECORDING' }, (response, err) => {
      if (!err && response) updateUI(response);
    });
  }
});

document.getElementById('review-btn').addEventListener('click', () => {
  safeSendMessage({ type: 'OPEN_REVIEW' });
  if (typeof window !== 'undefined') window.close();
});

document.getElementById('discard-btn').addEventListener('click', () => {
  safeSendMessage({ type: 'DISCARD_SESSION' }, () => {
    updateUI({ status: 'idle', eventCount: 0 });
  });
});

document.getElementById('draft-resume-btn')?.addEventListener('click', () => {
  viewingDraft = false;
  checkState();
});

document.getElementById('draft-discard-btn')?.addEventListener('click', () => {
  safeSendMessage({ type: 'DISCARD_SESSION' }, () => {
    viewingDraft = false;
    updateUI({ status: 'idle', eventCount: 0 });
  });
});

// Close panel (works in side panel context)
document.getElementById('close-btn').addEventListener('click', () => {
  if (typeof window !== 'undefined') window.close();
});

// Keep in sync with background state changes
if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
  chrome.runtime.onMessage.addListener((message) => {
    if (message && message.type === 'STATE_UPDATE') {
      if (message.state) {
        finalEventCount = message.state.eventCount || finalEventCount;
        updateUI(message.state);
      }
      // Update live event count if recording
      const eventCount = document.getElementById('event-count');
      if (currentStatus === 'recording' && eventCount && message.state) {
        eventCount.textContent = message.state.eventCount || 0;
      }
    }
  });
}

// Initialize
document.addEventListener('DOMContentLoaded', checkState);
