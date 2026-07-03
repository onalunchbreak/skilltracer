// Safe message sender to prevent "Unchecked runtime.lastError" in Chrome/Brave extensions
function safeSendMessage(message) {
  try {
    if (typeof chrome !== 'undefined' && chrome.runtime && typeof chrome.runtime.sendMessage === 'function') {
      const p = chrome.runtime.sendMessage(message);
      if (p && typeof p.catch === 'function') {
        p.catch(() => {
          // Silently catch orphaned content script connection errors
        });
      }
    }
  } catch (e) {
    // Suppress "Cannot read properties of undefined (reading 'sendMessage')" when extension reloads
  }
}

function getCssSelector(el) {
  if (!(el instanceof Element)) return '';
  let path = [];
  let current = el;
  while (current && current.nodeType === Node.ELEMENT_NODE) {
    if (current.tagName === 'BODY' || current.tagName === 'HTML') {
      break;
    }
    
    // Stop at the first element with a valid CSS-compatible ID
    if (current.id && !/^[0-9]/.test(current.id) && !current.id.includes(' ')) {
      path.unshift('#' + current.id);
      break;
    }
    
    let selector = current.nodeName.toLowerCase();
    if (current.className) {
      const classes = Array.from(current.classList)
        .filter(c => {
          const name = c.toLowerCase();
          return c.trim() !== '' && 
                 !name.startsWith('ng-') && 
                 !name.startsWith('v-') && 
                 !name.includes('invalid') && 
                 !name.includes('valid') && 
                 !name.includes('dirty') && 
                 !name.includes('pristine') && 
                 !name.includes('touched') && 
                 !name.includes('active') && 
                 !name.includes('focus') && 
                 !name.includes('error') && 
                 !name.includes('success');
        })
        .join('.');
      if (classes) selector += '.' + classes;
    }
    
    let sib = current, nth = 1;
    while (sib = sib.previousElementSibling) {
      if (sib.nodeName.toLowerCase() === current.nodeName.toLowerCase()) nth++;
    }
    if (nth > 1) selector += `:nth-of-type(${nth})`;
    
    path.unshift(selector);
    current = current.parentElement;
  }
  return path.join(' > ');
}

// Helper to enrich event data with semantic context (labels, placeholders, page titles)
function enrichEventData(el, eventData) {
  eventData.title = document.title || '';
  
  if (el) {
    // 1. Capture placeholder
    if (el.placeholder) {
      eventData.placeholder = el.placeholder;
    }
    
    // 2. Capture associated label text
    let labelText = '';
    if (el.id) {
      const label = document.querySelector(`label[for="${el.id}"]`);
      if (label) {
        labelText = label.innerText || label.textContent || '';
      }
    }
    if (!labelText) {
      const parentLabel = el.closest('label');
      if (parentLabel) {
        labelText = parentLabel.innerText || parentLabel.textContent || '';
      }
    }
    if (labelText) {
      // Clean up text value (remove input value if nested)
      let cleanLabel = labelText.trim();
      if (el.value && cleanLabel.endsWith(el.value)) {
        cleanLabel = cleanLabel.slice(0, -el.value.length).trim();
      }
      eventData.label = cleanLabel.replace(/\s+/g, ' ');
    }

    // 3. Capture aria-label or name attribute
    if (el.getAttribute('aria-label')) {
      eventData.ariaLabel = el.getAttribute('aria-label');
    }
    if (el.name) {
      eventData.nameAttribute = el.name;
    }
  }
  
  return eventData;
}

// Listening to click actions
document.addEventListener('click', (e) => {
  if (e.target.tagName === 'INPUT' && e.target.type === 'password') return;

  const eventData = {
    source: 'browser',
    type: 'click',
    timestamp: Date.now(),
    selector: getCssSelector(e.target),
    value: e.target.innerText || e.target.value || ''
  };

  enrichEventData(e.target, eventData);
  safeSendMessage(eventData);
}, true);

// Listening to inputs changes
document.addEventListener('change', (e) => {
  if (e.target.tagName === 'INPUT' && e.target.type === 'password') return;

  const eventData = {
    source: 'browser',
    type: 'change',
    timestamp: Date.now(),
    selector: getCssSelector(e.target),
    value: e.target.value
  };

  enrichEventData(e.target, eventData);
  safeSendMessage(eventData);
}, true);

// Capture focus actions globally
document.addEventListener('focus', (e) => {
  if (e.target.tagName === 'INPUT' && e.target.type === 'password') return;

  const eventData = {
    source: 'browser',
    type: 'focus',
    timestamp: Date.now(),
    selector: getCssSelector(e.target)
  };
  enrichEventData(e.target, eventData);
  safeSendMessage(eventData);
}, true);

// Throttle Scroll events to avoid event noise
let scrollTimeout;
window.addEventListener('scroll', () => {
  clearTimeout(scrollTimeout);
  scrollTimeout = setTimeout(() => {
    const eventData = {
      source: 'browser',
      type: 'scroll',
      timestamp: Date.now(),
      value: `${window.scrollX},${window.scrollY}`
    };
    enrichEventData(null, eventData);
    safeSendMessage(eventData);
  }, 150);
}, true);
