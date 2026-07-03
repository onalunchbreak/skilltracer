const { generateSkillMarkdown } = require('../src/exporter/skill');

describe('SkillExporter Module', () => {
  const mockSegments = [
    {
      id: 'seg-1',
      description: 'First segment description',
      events: [
        { type: 'click', selector: 'button#submit', timestamp: 1000 },
        { type: 'change', selector: 'input#name', value: 'Alice', timestamp: 2000 },
        { type: 'nav', url: 'https://example.com/page', timestamp: 3000 }
      ]
    },
    {
      id: 'seg-2',
      description: 'Second segment description',
      events: [
        { type: 'focus', selector: 'input#email', timestamp: 4000 },
        { type: 'scroll', timestamp: 5000 }
      ]
    }
  ];

  const defaultOptions = {
    name: 'test-skill',
    description: 'A test description for the exporter',
    browser_session: {
      mode: 'headful-preferred',
      auth_detection: 'element_absent[.login-form]',
      auth_url: 'https://example.com/login',
      session_domains: ['example.com', 'sso.example.com'],
      requires_confirmation_gates: true
    },
    verification: 'Confirm the dashboard is loaded successfully.'
  };

  test('generates standard SKILL.md structure with frontmatter, when to use, steps, and verification', () => {
    const output = generateSkillMarkdown(mockSegments, defaultOptions);

    // Verify sections exist
    expect(output).toContain('---');
    expect(output).toContain('name: test-skill');
    expect(output).toContain('description: A test description for the exporter');
    expect(output).toContain('browser_session:');
    expect(output).toContain('mode: headful-preferred');
    expect(output).toContain('auth_detection: element_absent[.login-form]');
    expect(output).toContain('auth_fallback: wait-for-user');
    expect(output).toContain('auth_url: https://example.com/login');
    expect(output).toContain('session_domains:');
    expect(output).toContain('- example.com');
    expect(output).toContain('- sso.example.com');
    expect(output).toContain('requires_confirmation_gates: true');
    expect(output).toContain('# When to use');
    expect(output).toContain('# Steps');
    expect(output).toContain('# Verification');
  });

  test('maps events to steps correctly', () => {
    const output = generateSkillMarkdown(mockSegments, defaultOptions);

    expect(output).toContain('1.');
    expect(output).toContain('First segment description');
    // Semantic ID extraction: button#submit -> "Submit"; click with no value -> "Click Submit"
    expect(output).toContain('   - Click Submit');
    // input#name -> ID "Name" -> Enter <NAME> into Name
    expect(output).toContain('   - Enter <NAME> into Name');
    // nav events now show hostname+path without backticks
    expect(output).toContain('   - Navigate to example.com/page');
    expect(output).toContain('2.');
    expect(output).toContain('Second segment description');
    // Focus events are now filtered out (they're noise in the skill output)
    // Scroll the page is still in output
    expect(output).toContain('   - Scroll the page');
    expect(output).toContain('# Target Events (Metadata)');
    expect(output).toContain('button#submit');
  });

  test('handles simplified headful mode mapping', () => {
    const options = {
      ...defaultOptions,
      browser_session: {
        ...defaultOptions.browser_session,
        mode: 'headful'
      }
    };
    const output = generateSkillMarkdown(mockSegments, options);
    expect(output).toContain('mode: headful-preferred');
  });

  test('correctly uses options object parameters flat or nested', () => {
    const flatOptions = {
      name: 'flat-skill',
      description: 'Flat description',
      mode: 'headless-only',
      auth_detection: 'cookie_exists[session_id]',
      auth_url: 'https://auth.com',
      session_domains: ['auth.com'],
      requires_confirmation_gates: false,
      verification: 'Done.'
    };

    const output = generateSkillMarkdown(mockSegments, flatOptions);
    expect(output).toContain('name: flat-skill');
    expect(output).toContain('description: Flat description');
    expect(output).toContain('mode: headless-only');
    expect(output).toContain('auth_detection: cookie_exists[session_id]');
    expect(output).toContain('auth_url: https://auth.com');
    expect(output).toContain('session_domains:');
    expect(output).toContain('- auth.com');
    expect(output).toContain('requires_confirmation_gates: false');
    expect(output).toContain('Done.');
  });

  test('uses sessionData name and description when not provided in options', () => {
    const sessionObj = {
      name: 'session-skill',
      description: 'Session description',
      segments: mockSegments
    };

    const output = generateSkillMarkdown(sessionObj, {});
    expect(output).toContain('name: session-skill');
    expect(output).toContain('description: Session description');
  });

  test('handles empty sessionData or segments gracefully', () => {
    const output = generateSkillMarkdown([], defaultOptions);
    expect(output).toContain('No steps recorded.');
  });

  test('handles empty session_domains representation', () => {
    // Note: even with empty session_domains in options, the exporter now auto-detects
    // domains from event URLs. mockSegments has events with example.com URLs.
    // So we verify session_domains section is present (may or may not be empty depending on events)
    const optionsWithoutDomains = {
      ...defaultOptions,
      browser_session: {
        ...defaultOptions.browser_session,
        session_domains: []
      }
    };
    // Use segments with no URLs to get empty domains
    const segmentsNoUrl = [{ id: 'seg-1', description: 'Test', events: [{ type: 'click', selector: 'button', timestamp: 1000 }] }];
    const output = generateSkillMarkdown(segmentsNoUrl, optionsWithoutDomains);
    expect(output).toContain('session_domains: []');
  });

  test('verifies correct auth_fallback value of wait-for-user', () => {
    const optionsWithCustomFallback = {
      ...defaultOptions,
      browser_session: {
        ...defaultOptions.browser_session,
        auth_fallback: 'skip-auth' // Should be overridden to wait-for-user
      }
    };
    const output = generateSkillMarkdown(mockSegments, optionsWithCustomFallback);
    expect(output).toContain('auth_fallback: wait-for-user');
  });
});
