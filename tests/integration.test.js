'use strict';

const { runPipeline } = require('../src/orchestrator');
const { detectRuntimes } = require('../src/exporter/deploy');
const { checkAuth } = require('../src/auth/detector');
const { createAuditLogger } = require('../src/replay/auditLog');

describe('SkillTracer End-to-End Pipeline Integration', () => {
  const mockEvents = [
    { type: 'nav', timestamp: 1000, url: 'https://app.example.com/login' },
    { type: 'click', timestamp: 2000, selector: 'input#email', url: 'https://app.example.com/login' },
    { type: 'change', timestamp: 3000, selector: 'input#email', value: 'user@example.com', url: 'https://app.example.com/login' },
    { type: 'click', timestamp: 4000, selector: 'button.submit', url: 'https://app.example.com/login' },
    // idle gap > 5s
    { type: 'nav', timestamp: 12000, url: 'https://app.example.com/dashboard' },
    { type: 'click', timestamp: 13000, selector: 'button#new-expense', url: 'https://app.example.com/dashboard' },
    { type: 'change', timestamp: 14000, selector: 'input#amount', value: '250.00', url: 'https://app.example.com/new-expense' },
    { type: 'click', timestamp: 15000, selector: 'button#submit-expense', url: 'https://app.example.com/new-expense' },
  ];

  const mockSession = { events: mockEvents, sessionId: 'test-session-001' };

  test('pipeline segments events into correct number of segments', async () => {
    const result = await runPipeline(mockSession, { skillName: 'file-expense' });
    expect(result.segments.length).toBeGreaterThanOrEqual(2);
  });

  test('pipeline returns valid SKILL.md string', async () => {
    const result = await runPipeline(mockSession, { skillName: 'file-expense' });
    expect(result.skillMarkdown).toContain('---');
    expect(result.skillMarkdown).toContain('name:');
    expect(result.skillMarkdown).toContain('# Steps');
  });

  test('pipeline without geminiApiKey skips VLM and leaves descriptions empty', async () => {
    const result = await runPipeline(mockSession, { skillName: 'no-vlm-skill' });
    result.segments.forEach(seg => {
      expect(seg.description).toBe('');
    });
  });

  test('auth detector returns true for null rule (no auth check)', async () => {
    const mockPage = { $: jest.fn(), url: jest.fn(), context: jest.fn() };
    const result = await checkAuth(null, mockPage);
    expect(result).toBe(true);
  });

  test('audit logger captures full action sequence', () => {
    const logger = createAuditLogger({ skillName: 'file-expense', sessionId: 'test-001' });
    logger.logAction({ type: 'click', selector: 'button#submit' });
    logger.logConfirmation({ type: 'click', selector: 'button#submit' }, true);
    logger.logAuthEvent('auth_start');
    const log = logger.getLog();
    expect(log.length).toBe(3);
    expect(log[0]).toContain('STEP');
    expect(log[1]).toContain('CONFIRMATION');
    expect(log[2]).toContain('AUTH');
  });

  test('detectRuntimes returns object with expected runtime keys', () => {
    const runtimes = detectRuntimes();
    expect(runtimes).toHaveProperty('antigravity');
    expect(runtimes).toHaveProperty('opencode');
    expect(runtimes).toHaveProperty('codex');
    expect(runtimes).toHaveProperty('claudeCode');
    expect(runtimes).toHaveProperty('goose');
    expect(runtimes).toHaveProperty('paths');
  });
});
