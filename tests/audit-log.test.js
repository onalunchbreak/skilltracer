'use strict';

const fs = require('fs');
const path = require('path');
const { createAuditLogger } = require('../src/replay/auditLog');

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Strip the dynamic timestamp from an audit line for comparison. */
function stripTimestamp(line) {
  // Replace ISO-8601 timestamp with a placeholder so assertions are stable.
  return line.replace(/\[\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d+Z\]/, '[TIMESTAMP]');
}

// Spy on console.log before each test to avoid noise and capture output.
let consoleSpy;
beforeEach(() => {
  consoleSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  consoleSpy.mockRestore();
});

// ---------------------------------------------------------------------------
// logAction
// ---------------------------------------------------------------------------
describe('AuditLogger — logAction', () => {
  test('outputs correct format with all fields', () => {
    const logger = createAuditLogger({ skillName: 'my-skill' });
    logger.logAction({ action: 'click', selector: '#submit', value: '' });

    expect(consoleSpy).toHaveBeenCalledTimes(1);
    const line = consoleSpy.mock.calls[0][0];
    expect(stripTimestamp(line)).toBe(
      '[SkillTracer Audit] [TIMESTAMP] [my-skill] STEP: action=click selector=#submit value='
    );
  });

  test('outputs correct format for input action with value', () => {
    const logger = createAuditLogger({ skillName: 'login-skill' });
    logger.logAction({ action: 'input', selector: '#email', value: 'user@example.com' });

    const line = consoleSpy.mock.calls[0][0];
    expect(stripTimestamp(line)).toBe(
      '[SkillTracer Audit] [TIMESTAMP] [login-skill] STEP: action=input selector=#email value=user@example.com'
    );
  });

  test('outputs correct format for nav action', () => {
    const logger = createAuditLogger({ skillName: 'nav-skill' });
    logger.logAction({ action: 'nav', selector: '', value: 'https://example.com' });

    const line = consoleSpy.mock.calls[0][0];
    expect(stripTimestamp(line)).toBe(
      '[SkillTracer Audit] [TIMESTAMP] [nav-skill] STEP: action=nav selector= value=https://example.com'
    );
  });
});

// ---------------------------------------------------------------------------
// logConfirmation
// ---------------------------------------------------------------------------
describe('AuditLogger — logConfirmation', () => {
  test('outputs correct format when approved=true', () => {
    const logger = createAuditLogger({ skillName: 'confirm-skill' });
    logger.logConfirmation({ action: 'click' }, true);

    const line = consoleSpy.mock.calls[0][0];
    expect(stripTimestamp(line)).toBe(
      '[SkillTracer Audit] [TIMESTAMP] [confirm-skill] CONFIRMATION: action=click approved=true'
    );
  });

  test('outputs correct format when approved=false', () => {
    const logger = createAuditLogger({ skillName: 'confirm-skill' });
    logger.logConfirmation({ action: 'input' }, false);

    const line = consoleSpy.mock.calls[0][0];
    expect(stripTimestamp(line)).toBe(
      '[SkillTracer Audit] [TIMESTAMP] [confirm-skill] CONFIRMATION: action=input approved=false'
    );
  });
});

// ---------------------------------------------------------------------------
// logAuthEvent
// ---------------------------------------------------------------------------
describe('AuditLogger — logAuthEvent', () => {
  const events = ['auth_start', 'auth_complete', 'auth_timeout'];

  events.forEach((event) => {
    test(`outputs correct format for event=${event}`, () => {
      const logger = createAuditLogger({ skillName: 'auth-skill' });
      logger.logAuthEvent(event);

      const line = consoleSpy.mock.calls[0][0];
      expect(stripTimestamp(line)).toBe(
        `[SkillTracer Audit] [TIMESTAMP] [auth-skill] AUTH: event=${event}`
      );
    });
  });
});

// ---------------------------------------------------------------------------
// logError
// ---------------------------------------------------------------------------
describe('AuditLogger — logError', () => {
  test('outputs correct format for Error object', () => {
    const logger = createAuditLogger({ skillName: 'error-skill' });
    logger.logError(new Error('something went wrong'));

    const line = consoleSpy.mock.calls[0][0];
    expect(stripTimestamp(line)).toBe(
      '[SkillTracer Audit] [TIMESTAMP] [error-skill] ERROR: message=something went wrong'
    );
  });

  test('outputs correct format for string error', () => {
    const logger = createAuditLogger({ skillName: 'error-skill' });
    logger.logError('timeout exceeded');

    const line = consoleSpy.mock.calls[0][0];
    expect(stripTimestamp(line)).toBe(
      '[SkillTracer Audit] [TIMESTAMP] [error-skill] ERROR: message=timeout exceeded'
    );
  });
});

// ---------------------------------------------------------------------------
// getLog
// ---------------------------------------------------------------------------
describe('AuditLogger — getLog', () => {
  test('returns empty array before any entries', () => {
    const logger = createAuditLogger({ skillName: 'demo' });
    expect(logger.getLog()).toEqual([]);
  });

  test('accumulates entries in insertion order', () => {
    const logger = createAuditLogger({ skillName: 'demo' });
    logger.logAction({ action: 'click', selector: '#a', value: '' });
    logger.logAuthEvent('auth_start');
    logger.logError('oops');

    const log = logger.getLog();
    expect(log).toHaveLength(3);
    expect(log[0]).toContain('STEP:');
    expect(log[1]).toContain('AUTH:');
    expect(log[2]).toContain('ERROR:');
  });

  test('getLog returns a copy — mutation does not affect internal state', () => {
    const logger = createAuditLogger({ skillName: 'demo' });
    logger.logAction({ action: 'nav', selector: '', value: 'https://x.com' });

    const log = logger.getLog();
    log.push('injected entry');

    expect(logger.getLog()).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// flush
// ---------------------------------------------------------------------------
describe('AuditLogger — flush', () => {
  let writeFileSyncSpy;
  let existsSyncSpy;
  let mkdirSyncSpy;

  beforeEach(() => {
    writeFileSyncSpy = jest.spyOn(fs, 'writeFileSync').mockImplementation(() => {});
    existsSyncSpy = jest.spyOn(fs, 'existsSync').mockReturnValue(true);
    mkdirSyncSpy = jest.spyOn(fs, 'mkdirSync').mockImplementation(() => {});
  });

  afterEach(() => {
    writeFileSyncSpy.mockRestore();
    existsSyncSpy.mockRestore();
    mkdirSyncSpy.mockRestore();
  });

  test('writes log to file when logToFile=true', () => {
    const logger = createAuditLogger({
      skillName: 'flush-skill',
      logToFile: true,
      logDir: '/tmp/skilltrace-logs',
    });

    logger.logAction({ action: 'click', selector: '#btn', value: '' });
    logger.logAuthEvent('auth_complete');
    logger.flush();

    expect(writeFileSyncSpy).toHaveBeenCalledTimes(1);

    const [filePath, content, encoding] = writeFileSyncSpy.mock.calls[0];

    // Filename should follow the pattern: skilltrace-audit-YYYY-MM-DD.log
    expect(path.basename(filePath)).toMatch(/^skilltrace-audit-\d{4}-\d{2}-\d{2}\.log$/);
    // Directory should be the one specified
    expect(path.dirname(filePath)).toBe('/tmp/skilltrace-logs');
    // Content should contain both log entries
    expect(content).toContain('STEP:');
    expect(content).toContain('AUTH:');
    expect(encoding).toBe('utf8');
  });

  test('does NOT write file when logToFile=false', () => {
    const logger = createAuditLogger({
      skillName: 'no-file',
      logToFile: false,
      logDir: '/tmp/skilltrace-logs',
    });

    logger.logAction({ action: 'click', selector: '#x', value: '' });
    logger.flush();

    expect(writeFileSyncSpy).not.toHaveBeenCalled();
  });

  test('creates logDir if it does not exist', () => {
    existsSyncSpy.mockReturnValue(false);

    const logger = createAuditLogger({
      skillName: 'mkdir-skill',
      logToFile: true,
      logDir: '/tmp/new-dir',
    });

    logger.logError('test error');
    logger.flush();

    expect(mkdirSyncSpy).toHaveBeenCalledWith('/tmp/new-dir', { recursive: true });
    expect(writeFileSyncSpy).toHaveBeenCalledTimes(1);
  });
});
