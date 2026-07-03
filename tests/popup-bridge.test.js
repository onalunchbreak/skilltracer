/**
 * @jest-environment jsdom
 */

'use strict';

// Mock chrome APIs
let mockOnMessageListeners = [];
let localState = {};

global.chrome = {
  storage: {
    local: {
      get: jest.fn((keys, callback) => callback(localState)),
      set: jest.fn((data, callback) => {
        localState = { ...localState, ...data };
        if (callback) callback();
      })
    }
  },
  runtime: {
    getURL: jest.fn((path) => `chrome-extension://mock-id/${path}`),
    sendMessage: jest.fn((msg, callback) => {
      // Simulate sending to background listener
      let sendResponseCalled = false;
      const sendResponse = (response) => {
        sendResponseCalled = true;
        if (callback) {
          Promise.resolve().then(() => callback(response));
        }
      };
      
      mockOnMessageListeners.forEach((listener) => {
        listener(msg, {}, sendResponse);
      });
    }),
    onMessage: {
      addListener: jest.fn((listener) => {
        mockOnMessageListeners.push(listener);
      }),
      removeListener: jest.fn((listener) => {
        mockOnMessageListeners = mockOnMessageListeners.filter(l => l !== listener);
      })
    }
  },
  tabs: {
    create: jest.fn()
  }
};

describe('SkillTracer Popup & Background Bridge State Machine', () => {
  beforeEach(() => {
    mockOnMessageListeners = [];
    localState = {};
    jest.clearAllMocks();
    jest.resetModules();
    jest.useFakeTimers();
    
    // Load background script to register listeners
    require('../src/extension/background.js');
  });

  test('GET_STATE returns initial idle state', (done) => {
    chrome.runtime.sendMessage({ type: 'GET_STATE' }, (response) => {
      expect(response.status).toBe('idle');
      expect(response.eventCount).toBe(0);
      expect(response.startTime).toBeNull();
      expect(response.sessionId).toBeNull();
      done();
    });
  });

  test('START_RECORDING sets state to recording and generates session ID', (done) => {
    chrome.runtime.sendMessage({ type: 'START_RECORDING' }, (response) => {
      expect(response.status).toBe('recording');
      expect(response.eventCount).toBe(0);
      expect(response.startTime).not.toBeNull();
      expect(response.sessionId).not.toBeNull();
      
      // Verify GET_STATE matches
      chrome.runtime.sendMessage({ type: 'GET_STATE' }, (getStateRes) => {
        expect(getStateRes.status).toBe('recording');
        expect(getStateRes.sessionId).toBe(response.sessionId);
        done();
      });
    });
  });

  test('EVENT_CAPTURED accumulates browser events when recording', (done) => {
    chrome.runtime.sendMessage({ type: 'START_RECORDING' }, () => {
      // Simulate content script sending event
      const eventData = { source: 'browser', type: 'click', selector: 'button#btn', timestamp: Date.now() };
      chrome.runtime.sendMessage(eventData);

      chrome.runtime.sendMessage({ type: 'GET_STATE' }, (response) => {
        expect(response.eventCount).toBe(1);

        chrome.runtime.sendMessage({ type: 'GET_EVENTS' }, (eventsResponse) => {
          expect(eventsResponse.events.length).toBe(1);
          expect(eventsResponse.events[0].selector).toBe('button#btn');
          done();
        });
      });
    });
  });

  test('EVENT_CAPTURED ignores browser events when not recording', (done) => {
    const eventData = { source: 'browser', type: 'click', selector: 'button#btn', timestamp: Date.now() };
    chrome.runtime.sendMessage(eventData);

    chrome.runtime.sendMessage({ type: 'GET_STATE' }, (response) => {
      expect(response.eventCount).toBe(0);
      done();
    });
  });

  test('STOP_RECORDING transitions state to processing then ready', (done) => {
    chrome.runtime.sendMessage({ type: 'START_RECORDING' }, () => {
      chrome.runtime.sendMessage({ type: 'STOP_RECORDING' }, (stopResponse) => {
        expect(stopResponse.status).toBe('processing');
        
        // Fast-forward processing timer
        jest.advanceTimersByTime(500);

        chrome.runtime.sendMessage({ type: 'GET_STATE' }, (getStateRes) => {
          expect(getStateRes.status).toBe('ready');
          done();
        });
      });
    });
  });

  test('OPEN_REVIEW creates a new chrome tab with sessionId parameter', (done) => {
    chrome.runtime.sendMessage({ type: 'START_RECORDING' }, (startRes) => {
      const sessId = startRes.sessionId;
      chrome.runtime.sendMessage({ type: 'OPEN_REVIEW' }, () => {
        expect(chrome.tabs.create).toHaveBeenCalledWith({
          url: expect.stringContaining(`review.html?sessionId=${sessId}`)
        });
        done();
      });
    });
  });
});
