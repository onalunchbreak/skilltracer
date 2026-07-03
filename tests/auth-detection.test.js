'use strict';

const { checkAuth } = require('../src/auth/detector');

// ---------------------------------------------------------------------------
// Helper factories for mock Playwright page objects
// ---------------------------------------------------------------------------

function makePage({ el = null, url = 'https://app.example.com/dashboard', cookies = [] } = {}) {
  return {
    $: jest.fn().mockResolvedValue(el),
    url: jest.fn().mockReturnValue(url),
    context: jest.fn().mockReturnValue({
      cookies: jest.fn().mockResolvedValue(cookies),
    }),
  };
}

// ---------------------------------------------------------------------------
// element_absent
// ---------------------------------------------------------------------------
describe('checkAuth — element_absent', () => {
  test('returns true when selector is NOT found (el = null)', async () => {
    const page = makePage({ el: null });
    const result = await checkAuth('element_absent[.login-btn]', page);
    expect(result).toBe(true);
    expect(page.$).toHaveBeenCalledWith('.login-btn');
  });

  test('returns false when selector IS found (el = element)', async () => {
    const page = makePage({ el: { tagName: 'BUTTON' } });
    const result = await checkAuth('element_absent[.login-btn]', page);
    expect(result).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// element_present
// ---------------------------------------------------------------------------
describe('checkAuth — element_present', () => {
  test('returns true when selector IS found (el = element)', async () => {
    const page = makePage({ el: { tagName: 'NAV' } });
    const result = await checkAuth('element_present[#user-menu]', page);
    expect(result).toBe(true);
    expect(page.$).toHaveBeenCalledWith('#user-menu');
  });

  test('returns false when selector is NOT found (el = null)', async () => {
    const page = makePage({ el: null });
    const result = await checkAuth('element_present[#user-menu]', page);
    expect(result).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// url_not_contains
// ---------------------------------------------------------------------------
describe('checkAuth — url_not_contains', () => {
  test('returns true when URL does NOT contain the pattern', async () => {
    const page = makePage({ url: 'https://app.example.com/dashboard' });
    const result = await checkAuth('url_not_contains[/login]', page);
    expect(result).toBe(true);
    expect(page.url).toHaveBeenCalled();
  });

  test('returns false when URL DOES contain the pattern', async () => {
    const page = makePage({ url: 'https://app.example.com/login?redirect=/dashboard' });
    const result = await checkAuth('url_not_contains[/login]', page);
    expect(result).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// url_contains
// ---------------------------------------------------------------------------
describe('checkAuth — url_contains', () => {
  test('returns true when URL DOES contain the pattern', async () => {
    const page = makePage({ url: 'https://app.example.com/dashboard' });
    const result = await checkAuth('url_contains[dashboard]', page);
    expect(result).toBe(true);
  });

  test('returns false when URL does NOT contain the pattern', async () => {
    const page = makePage({ url: 'https://app.example.com/login' });
    const result = await checkAuth('url_contains[dashboard]', page);
    expect(result).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// cookie_exists
// ---------------------------------------------------------------------------
describe('checkAuth — cookie_exists', () => {
  test('returns true when cookie with given name exists', async () => {
    const page = makePage({ cookies: [{ name: 'session_id', value: 'abc123' }] });
    const result = await checkAuth('cookie_exists[session_id]', page);
    expect(result).toBe(true);
  });

  test('returns false when cookie with given name does NOT exist', async () => {
    const page = makePage({ cookies: [{ name: 'other_cookie', value: 'xyz' }] });
    const result = await checkAuth('cookie_exists[session_id]', page);
    expect(result).toBe(false);
  });

  test('returns false when cookies array is empty', async () => {
    const page = makePage({ cookies: [] });
    const result = await checkAuth('cookie_exists[session_id]', page);
    expect(result).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Compound AND rules
// ---------------------------------------------------------------------------
describe('checkAuth — compound AND rules', () => {
  test('returns true when ALL sub-rules pass', async () => {
    // element_absent: el=null → true  AND  url_not_contains: no /login → true
    const page = makePage({ el: null, url: 'https://app.example.com/dashboard' });
    const rule = 'element_absent[.login-btn] AND url_not_contains[/login]';
    const result = await checkAuth(rule, page);
    expect(result).toBe(true);
  });

  test('returns false when at least one sub-rule fails', async () => {
    // element_absent: el=null → true  AND  url_not_contains: contains /login → false
    const page = makePage({ el: null, url: 'https://app.example.com/login' });
    const rule = 'element_absent[.login-btn] AND url_not_contains[/login]';
    const result = await checkAuth(rule, page);
    expect(result).toBe(false);
  });

  test('returns false when the first sub-rule fails (short-circuits)', async () => {
    // element_present: el=null → false → should not check second rule
    const page = makePage({ el: null, url: 'https://app.example.com/dashboard' });
    const rule = 'element_present[#user-menu] AND url_not_contains[/login]';
    const result = await checkAuth(rule, page);
    expect(result).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// null / undefined / 'none' rule
// ---------------------------------------------------------------------------
describe('checkAuth — null/undefined/none rule', () => {
  test('returns true when rule is null', async () => {
    const page = makePage();
    expect(await checkAuth(null, page)).toBe(true);
  });

  test('returns true when rule is undefined', async () => {
    const page = makePage();
    expect(await checkAuth(undefined, page)).toBe(true);
  });

  test('returns true when rule is the string "none"', async () => {
    const page = makePage();
    expect(await checkAuth('none', page)).toBe(true);
  });

  test('returns true when rule is empty string', async () => {
    const page = makePage();
    expect(await checkAuth('', page)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Error handling
// ---------------------------------------------------------------------------
describe('checkAuth — error handling', () => {
  test('returns false when page.$ throws', async () => {
    const page = {
      $: jest.fn().mockRejectedValue(new Error('DOM not ready')),
      url: jest.fn().mockReturnValue('https://app.example.com'),
      context: jest.fn().mockReturnValue({ cookies: jest.fn().mockResolvedValue([]) }),
    };
    const result = await checkAuth('element_absent[.login-btn]', page);
    expect(result).toBe(false);
  });

  test('returns false when page.context().cookies() throws', async () => {
    const page = {
      $: jest.fn().mockResolvedValue(null),
      url: jest.fn().mockReturnValue('https://app.example.com'),
      context: jest.fn().mockReturnValue({
        cookies: jest.fn().mockRejectedValue(new Error('Context closed')),
      }),
    };
    const result = await checkAuth('cookie_exists[session_id]', page);
    expect(result).toBe(false);
  });

  test('returns false for unknown rule type', async () => {
    const page = makePage();
    const result = await checkAuth('unknown_rule[something]', page);
    expect(result).toBe(false);
  });
});
