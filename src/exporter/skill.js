/**
 * SKILL.md Exporter Module for SkillTracer
 */



// Extract a human-readable field label from a CSS selector
function extractFieldLabelFromSelector(selector) {
  if (!selector) return null;
  // Try meaningful IDs (skip generic ones)
  const idMatch = selector.match(/#([a-zA-Z][\w\-]+)/);
  if (idMatch) {
    const id = idMatch[1];
    if (!['content', 'main', 'root', 'app', 'body', 'page', 'wrapper', 'container'].includes(id)) {
      const readable = id.replace(/[-_]/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
      return readable.charAt(0).toUpperCase() + readable.slice(1);
    }
  }
  // Try name attribute
  const nameMatch = selector.match(/\[name=["']?([\w\-]+)["']?\]/);
  if (nameMatch) {
    const name = nameMatch[1].replace(/[-_]/g, ' ');
    return name.charAt(0).toUpperCase() + name.slice(1);
  }
  // Try aria-label
  const ariaMatch = selector.match(/\[aria-label=["']?([^"'\]]+)["']?\]/);
  if (ariaMatch) return ariaMatch[1];
  // Extract last tag from selector chain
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

// Filter noise events: remove focus events before clicks and deduplicate scrolls
function filterSkillEvents(events) {
  if (!events || events.length === 0) return [];
  const filtered = [];
  for (let i = 0; i < events.length; i++) {
    const e = events[i];
    const next = events[i + 1];
    // Skip focus events immediately before click/change
    if (e.type === 'focus' && next && (next.type === 'click' || next.type === 'change' || next.type === 'input')) {
      const sameElement = e.selector && next.selector && (
        e.selector === next.selector ||
        next.selector.startsWith(e.selector.split('>')[0]) ||
        e.selector.includes(next.selector.split('>').pop().trim())
      );
      if (sameElement || !e.selector) continue;
    }
    // Skip consecutive scrolls that don't move much
    if (e.type === 'scroll' && filtered.length > 0 && filtered[filtered.length - 1].type === 'scroll') {
      const prevVal = filtered[filtered.length - 1].value || '0,0';
      const currVal = e.value || '0,0';
      const prevY = parseInt((prevVal.split(',')[1] || '0'), 10);
      const currY = parseInt((currVal.split(',')[1] || '0'), 10);
      if (Math.abs(currY - prevY) < 300) continue;
    }
    filtered.push(e);
  }
  return filtered;
}
function getParameterName(event) {
  const selector = (event.selector || '').toLowerCase();
  
  if (selector.includes('email')) return 'EMAIL';
  if (selector.includes('password')) return 'PASSWORD';
  if (selector.includes('username') || selector.includes('user-name')) return 'USERNAME';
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
  if (!event) return 'Perform action';

  const type = event.type;
  let selector = event.selector || '';
  let value = event.value || '';
  const selectorLower = selector.toLowerCase();

  // Semantic label extraction — ID-based, then keyword fallback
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
      path = urlObj.pathname && urlObj.pathname !== '/' ? `${urlObj.hostname}${urlObj.pathname}` : urlObj.hostname;
    } catch (e) { /* keep raw url */ }
    return `Navigate to ${path}`;
  }

  if (type === 'click') {
    if (value && value.trim().length > 0 && value.trim().length < 60) {
      const trimmed = value.trim();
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
    return `Scroll the page`;
  }

  return `${type.charAt(0).toUpperCase() + type.slice(1)} ${fieldName}`;
}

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


/**
 * Generates a standard SKILL.md markdown string based on segmented session data and options.
 * 
 * @param {Array|Object} sessionData - Array of segments, or an object containing segments array, name, and description.
 * @param {Object} options - Configuration options for the skill.
 * @returns {string} Fully formatted SKILL.md content.
 */
function generateSkillMarkdown(sessionData, options = {}) {
  let segments = [];
  let name = 'unnamed-skill';
  let description = 'No description provided';

  // Parse sessionData
  if (Array.isArray(sessionData)) {
    segments = sessionData;
  } else if (sessionData && typeof sessionData === 'object') {
    segments = sessionData.segments || [];
    name = sessionData.name || name;
    description = sessionData.description || description;
  }

  // Override metadata from options if provided
  name = options.name || options.skillName || name;
  description = options.description || description;

  // Parse browser session options
  const bs = options.browser_session || {};
  let mode = bs.mode || options.mode || 'headful-preferred';
  
  // Map simplified 'headful' to 'headful-preferred'
  if (mode === 'headful') {
    mode = 'headful-preferred';
  }

  const auth_detection = bs.auth_detection || options.auth_detection || '';
  const auth_fallback = 'wait-for-user'; // Always wait-for-user per requirements
  const auth_url = bs.auth_url || options.auth_url || '';
  const session_domains = bs.session_domains || options.session_domains || [];

  let requires_confirmation_gates = true;
  if (bs.requires_confirmation_gates !== undefined) {
    requires_confirmation_gates = bs.requires_confirmation_gates;
  } else if (options.requires_confirmation_gates !== undefined) {
    requires_confirmation_gates = options.requires_confirmation_gates;
  }

  // Auto-detect auth details if not provided
  // Auto-detect auth and session domains from events
  let inferredAuthUrl = auth_url;
  let inferredAuthDetection = auth_detection;
  let inferredDomains = [...session_domains];

  // Collect ALL visited domains (not just login page)
  const visitedDomains = new Set(inferredDomains);
  segments.forEach(seg => {
    if (seg.events) {
      seg.events.forEach(e => {
        if (e.url) {
          try { visitedDomains.add(new URL(e.url).hostname); } catch(ex) {}
        }
      });
    }
  });
  inferredDomains = [...visitedDomains].filter(d => d && d.length > 0);

  let passwordEvent = null;
  segments.forEach(seg => {
    if (seg.events) {
      const found = seg.events.find(e => (e.selector || '').toLowerCase().includes('password'));
      if (found) passwordEvent = found;
    }
  });

  if (passwordEvent) {
    if (!inferredAuthUrl && passwordEvent.url) {
      inferredAuthUrl = passwordEvent.url;
    }
    if (!inferredAuthDetection && passwordEvent.selector) {
      inferredAuthDetection = `element_absent[${passwordEvent.selector}]`;
    }
  }

  // Format domains for YAML
  let domainsYaml = ' []';
  if (Array.isArray(inferredDomains) && inferredDomains.length > 0) {
    domainsYaml = '\n' + inferredDomains.map(d => `    - ${d}`).join('\n');
  }

  // 1. Frontmatter
  const frontmatter = [
    '---',
    `name: ${name}`,
    `description: ${description}`,
    'browser_session:',
    `  mode: ${mode}`,
    `  auth_detection: ${inferredAuthDetection}`,
    `  auth_fallback: ${auth_fallback}`,
    `  auth_url: ${inferredAuthUrl}`,
    `  session_domains:${domainsYaml}`,
    `  requires_confirmation_gates: ${requires_confirmation_gates}`,
    '---'
  ].join('\n');

  // 2. When to Use
  const whenToUseText = options.when_to_use || `Use this skill when the user asks to: ${description}\nTrigger phrases: "${name}", "${description.split(' ').slice(0, 5).join(' ')}"`;
  const whenToUseSection = [
    '# When to use',
    whenToUseText
  ].join('\n');

  // Scan segments for parameters to enter
  const inferredInputs = {};
  segments.forEach(seg => {
    if (seg.events) {
      seg.events.forEach(event => {
        if (event.type === 'change' || event.type === 'input') {
          const param = getParameterName(event);
          const descName = getFriendlyEventDescription({ ...event, type: 'focus' }).replace('Focus on ', '');
          inferredInputs[param] = `${param} value to enter into ${descName}`;
        }
      });
    }
  });

  let inputsSection = '';
  const userInputs = options.inputs || (sessionData && sessionData.inputs) || [];
  const allInputs = [...userInputs];
  
  Object.keys(inferredInputs).forEach(param => {
    const formatted = `\`${param}\`: ${inferredInputs[param]}`;
    if (!allInputs.some(i => i.startsWith(`\`${param}\``) || i.startsWith(param))) {
      allInputs.push(formatted);
    }
  });

  if (allInputs.length > 0) {
    inputsSection = '\n# Inputs (variable per run)\n' + allInputs.map(i => `- ${i}`).join('\n') + '\n';
  }

  // 4. Browser Session & Security Gates Section
  let securitySection = '';
  if (inferredDomains && inferredDomains.length > 0) {
    const domainsStr = inferredDomains.join(', ');
    securitySection = [
      '# Browser Session & Security Gates',
      `This skill requires an authenticated session on ${domainsStr}.`,
      `- **Preferred:** Run in the user's existing headful browser window using the scoped \`chrome.debugger\` extension session (minimizes attack surface).`,
      `- **Fallback:** If headless mode is used, the agent navigates to the auth URL, pauses, pops up a headful window for manual login, and resumes after auth succeeds.`,
      `- **Safety Gates:** All write actions (clicks on submit/delete, form inputs) are subject to confirmation gates for the first 3 runs. An execution audit log is printed to the console.`
    ].join('\n');
  } else {
    securitySection = [
      '# Browser Session & Security Gates',
      `This skill requires a browser session.`,
      `- **Preferred:** Run in the user's existing headful browser window using the scoped \`chrome.debugger\` extension session (minimizes attack surface).`,
      `- **Fallback:** If headless mode is used, the agent navigates to the auth URL, pauses, pops up a headful window for manual login, and resumes after auth succeeds.`,
      `- **Safety Gates:** All write actions (clicks on submit/delete, form inputs) are subject to confirmation gates for the first 3 runs. An execution audit log is printed to the console.`
    ].join('\n');
  }

  // 5. Steps (Instructions)
  let stepsList = [];
  let globalStepIndex = 1;

  segments.forEach((segment) => {
    const desc = segment.description || `Perform action sequence`;
    stepsList.push(`${globalStepIndex++}. **${desc}**`);
    if (segment.events && segment.events.length > 0) {
      const cleanEvents = filterSkillEvents(segment.events);
      cleanEvents.forEach((event) => {
        if (event.type === 'focus') return; // skip focus events in output
        stepsList.push(`   - ${getFriendlyEventDescription(event, true)}`);
      });
    }
  });

  const stepsSection = [
    '# Steps',
    stepsList.length > 0 ? stepsList.join('\n') : 'No steps recorded.'
  ].join('\n');

  // 6. Verification Block
  const defaultVerification = 'Verify the task completed successfully.';
  const verificationText = options.verification || 
                           options.expected_state_description || 
                           (options.verificationBlock && options.verificationBlock.expected_state_description) ||
                           inferVerificationText(segments, defaultVerification);

  const verificationSection = [
    '# Verification',
    verificationText
  ].join('\n');

  // 7. Compact metadata — strip screenshots to keep file lean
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

  // Assemble full document
  const parts = [
    frontmatter,
    whenToUseSection
  ];

  if (inputsSection) {
    parts.push(inputsSection.trim());
  }

  parts.push(securitySection);
  parts.push(stepsSection);
  parts.push(verificationSection);
  parts.push(metadataSection);

  return parts.join('\n\n') + '\n';
}

module.exports = {
  generateSkillMarkdown
};
