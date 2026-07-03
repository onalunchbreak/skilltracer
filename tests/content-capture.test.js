/**
 * @jest-environment jsdom
 */
const fs = require('fs');
const path = require('path');

// Mock chrome.runtime.sendMessage
global.chrome = {
  runtime: {
    sendMessage: jest.fn()
  }
};

// Load content script
const contentScriptCode = fs.readFileSync(path.join(__dirname, '../src/extension/content.js'), 'utf8');

test('captures click event and extracts CSS selector', () => {
  document.body.innerHTML = '<div class="container"><button id="submit-btn">Click Me</button></div>';
  
  // Inject content script code
  eval(contentScriptCode);

  const button = document.getElementById('submit-btn');
  button.click();

  expect(chrome.runtime.sendMessage).toHaveBeenCalledWith(
    expect.objectContaining({
      type: 'click',
      selector: 'div.container > button#submit-btn'
    })
  );
});

test('ignores click on password input', () => {
  chrome.runtime.sendMessage.mockClear();
  document.body.innerHTML = '<input type="password" id="pw-field" />';
  
  eval(contentScriptCode);

  const pwField = document.getElementById('pw-field');
  pwField.click();

  expect(chrome.runtime.sendMessage).not.toHaveBeenCalled();
});

test('captures focus event on elements', () => {
  chrome.runtime.sendMessage.mockClear();
  document.body.innerHTML = '<input id="input-field" type="text" />';
  
  eval(contentScriptCode);

  const input = document.getElementById('input-field');
  const event = new Event('focus');
  input.dispatchEvent(event);

  expect(chrome.runtime.sendMessage).toHaveBeenCalledWith(
    expect.objectContaining({
      type: 'focus',
      selector: 'input#input-field'
    })
  );
});

test('captures scroll event throttled', (done) => {
  chrome.runtime.sendMessage.mockClear();
  
  eval(contentScriptCode);

  const event = new Event('scroll');
  window.dispatchEvent(event);

  // Scroll is throttled by 150ms in content script
  setTimeout(() => {
    expect(chrome.runtime.sendMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'scroll'
      })
    );
    done();
  }, 250);
});

