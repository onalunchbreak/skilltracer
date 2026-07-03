'use strict';

const fs = require('fs');
const path = require('path');

/**
 * Creates an audit logger instance that writes entries to console and
 * optionally to a local log file.
 *
 * @param {Object} options
 * @param {string} options.skillName   - Name of the skill being replayed
 * @param {string} options.sessionId   - Unique session identifier
 * @param {boolean} options.logToFile  - Whether to write log entries to a file
 * @param {string} options.logDir      - Directory to write log files into
 * @returns {AuditLogger} - logger instance
 */
function createAuditLogger(options = {}) {
  const {
    skillName = 'unknown',
    sessionId = '',
    logToFile = false,
    logDir = './logs',
  } = options;

  /** @type {string[]} */
  const entries = [];

  /**
   * Returns a formatted ISO timestamp string.
   * @returns {string}
   */
  function timestamp() {
    return new Date().toISOString();
  }

  /**
   * Appends a formatted log line to the in-memory store and prints it.
   * @param {string} line
   */
  function record(line) {
    entries.push(line);
    console.log(line);
  }

  /**
   * Logs a write action step.
   * Format: [SkillTracer Audit] [timestamp] [skillName] STEP: action=... selector=... value=...
   *
   * @param {Object} step
   * @param {string} step.action   - e.g. 'click' | 'input' | 'nav'
   * @param {string} [step.selector]
   * @param {string} [step.value]
   */
  function logAction(step = {}) {
    const { action = '', selector = '', value = '' } = step;
    const line =
      `[SkillTracer Audit] [${timestamp()}] [${skillName}] STEP: ` +
      `action=${action} selector=${selector} value=${value}`;
    record(line);
  }

  /**
   * Logs a confirmation decision for a pending action step.
   * Format: [SkillTracer Audit] [timestamp] [skillName] CONFIRMATION: action=... approved=true|false
   *
   * @param {Object} step
   * @param {string} step.action
   * @param {boolean} approved
   */
  function logConfirmation(step = {}, approved) {
    const { action = '' } = step;
    const line =
      `[SkillTracer Audit] [${timestamp()}] [${skillName}] CONFIRMATION: ` +
      `action=${action} approved=${approved}`;
    record(line);
  }

  /**
   * Logs an authentication lifecycle event.
   * Format: [SkillTracer Audit] [timestamp] [skillName] AUTH: event=...
   *
   * @param {string} event - 'auth_start' | 'auth_complete' | 'auth_timeout'
   */
  function logAuthEvent(event) {
    const line =
      `[SkillTracer Audit] [${timestamp()}] [${skillName}] AUTH: ` +
      `event=${event}`;
    record(line);
  }

  /**
   * Logs an error.
   * Format: [SkillTracer Audit] [timestamp] [skillName] ERROR: message=...
   *
   * @param {Error|string} error
   */
  function logError(error) {
    const message = error instanceof Error ? error.message : String(error);
    const line =
      `[SkillTracer Audit] [${timestamp()}] [${skillName}] ERROR: ` +
      `message=${message}`;
    record(line);
  }

  /**
   * Returns the array of all logged entries in order.
   * @returns {string[]}
   */
  function getLog() {
    return [...entries];
  }

  /**
   * If logToFile is enabled, writes all accumulated log entries to
   * logDir/skilltrace-audit-{date}.log.
   */
  function flush() {
    if (!logToFile) return;

    const date = new Date().toISOString().slice(0, 10); // YYYY-MM-DD
    const filename = `skilltrace-audit-${date}.log`;
    const filePath = path.join(logDir, filename);

    if (!fs.existsSync(logDir)) {
      fs.mkdirSync(logDir, { recursive: true });
    }

    fs.writeFileSync(filePath, entries.join('\n') + '\n', 'utf8');
  }

  return {
    logAction,
    logConfirmation,
    logAuthEvent,
    logError,
    getLog,
    flush,
  };
}

module.exports = { createAuditLogger };
