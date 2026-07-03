'use strict';

/**
 * Parses and evaluates an auth_detection rule string against a Playwright page.
 * Returns true if authenticated, false otherwise.
 *
 * Supported rule types:
 *   element_absent[selector]   — authenticated if selector NOT found in DOM
 *   element_present[selector]  — authenticated if selector IS found in DOM
 *   url_not_contains[pattern]  — authenticated if current URL does NOT contain pattern
 *   url_contains[pattern]      — authenticated if current URL DOES contain pattern
 *   cookie_exists[name]        — authenticated if cookie with given name exists
 *   compound rules: multiple rules joined by " AND " — all must pass
 *
 * @param {string} rule - The auth_detection rule string from SKILL.md frontmatter
 * @param {object} page - A Playwright page object (or mock implementing page.$, page.url,
 *                        page.context().cookies())
 * @returns {Promise<boolean>} - true = authenticated, false = not authenticated
 */
async function checkAuth(rule, page) {
  // No rule provided — assume authenticated
  if (!rule || rule === 'none') {
    return true;
  }

  // Compound rule: split on " AND " and evaluate each sub-rule
  const parts = rule.split(' AND ').map((s) => s.trim());
  if (parts.length > 1) {
    for (const part of parts) {
      const result = await checkAuth(part, page);
      if (!result) return false;
    }
    return true;
  }

  // Single rule evaluation
  const singleRule = parts[0];

  try {
    // element_absent[selector] — authenticated if selector NOT found in DOM
    const elementAbsentMatch = singleRule.match(/^element_absent\[(.+)\]$/);
    if (elementAbsentMatch) {
      const selector = elementAbsentMatch[1];
      const el = await page.$(selector);
      return el === null;
    }

    // element_present[selector] — authenticated if selector IS found in DOM
    const elementPresentMatch = singleRule.match(/^element_present\[(.+)\]$/);
    if (elementPresentMatch) {
      const selector = elementPresentMatch[1];
      const el = await page.$(selector);
      return el !== null;
    }

    // url_not_contains[pattern] — authenticated if URL does NOT contain pattern
    const urlNotContainsMatch = singleRule.match(/^url_not_contains\[(.+)\]$/);
    if (urlNotContainsMatch) {
      const pattern = urlNotContainsMatch[1];
      const url = page.url();
      return !url.includes(pattern);
    }

    // url_contains[pattern] — authenticated if URL DOES contain pattern
    const urlContainsMatch = singleRule.match(/^url_contains\[(.+)\]$/);
    if (urlContainsMatch) {
      const pattern = urlContainsMatch[1];
      const url = page.url();
      return url.includes(pattern);
    }

    // cookie_exists[name] — authenticated if cookie with given name exists
    const cookieExistsMatch = singleRule.match(/^cookie_exists\[(.+)\]$/);
    if (cookieExistsMatch) {
      const cookieName = cookieExistsMatch[1];
      const cookies = await page.context().cookies();
      return cookies.some((c) => c.name === cookieName);
    }

    // Unknown rule type — default to false (safe fallback)
    console.warn(`[SkillTracer] Unknown auth_detection rule type: "${singleRule}"`);
    return false;
  } catch (err) {
    // Any Playwright call throws — treat as not authenticated
    return false;
  }
}

module.exports = { checkAuth };
