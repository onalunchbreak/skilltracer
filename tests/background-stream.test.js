const fs = require('fs');
const path = require('path');

// Mock chrome storage
global.chrome = {
  storage: {
    local: {
      set: jest.fn(),
      get: jest.fn((keys, cb) => cb({ isRecording: true })),
      onChanged: {
        addListener: jest.fn()
      }
    },
    onChanged: {
      addListener: jest.fn()
    }
  },
  runtime: {
    onMessage: {
      addListener: jest.fn()
    }
  }
};

const backgroundCode = fs.readFileSync(path.join(__dirname, '../src/extension/background.js'), 'utf8');

test('background worker accumulates events when recording is active', () => {
  let messageHandler;
  global.chrome.runtime.onMessage.addListener = (fn) => { messageHandler = fn; };

  eval(backgroundCode);

  // Send mock capture event
  messageHandler({ type: 'click', selector: '#test' });

  // Verify event added to internal memory
  expect(global.getAccumulatedEvents().length).toBe(1);
  expect(global.getAccumulatedEvents()[0].selector).toBe('#test');
});
