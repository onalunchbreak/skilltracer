'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

/**
 * Known agent runtime skill directory paths (relative to home directory).
 * @type {Record<string, string[]>}
 */
const RUNTIME_PATHS = {
  antigravity: ['.agents', 'skills'],
  opencode: ['.opencode', 'skills'],
  codex: ['.codex', 'skills'],
  claudeCode: ['.claude', 'skills'],
  goose: ['.config', 'goose', 'skills'],
};

/**
 * Resolves the absolute path for a given runtime's skill directory.
 * @param {string} runtime
 * @returns {string}
 */
function getRuntimeDir(runtime) {
  const parts = RUNTIME_PATHS[runtime];
  if (!parts) return null;
  return path.join(os.homedir(), ...parts);
}

/**
 * Sanitizes a skill name: replaces spaces with hyphens and ensures .md extension.
 * @param {string} skillName
 * @returns {string}
 */
function sanitizeSkillName(skillName) {
  let name = (skillName || 'skill').replace(/\s+/g, '-');
  if (!name.endsWith('.md')) {
    name = `${name}.md`;
  }
  return name;
}

/**
 * Detects which agent runtimes are installed on the current machine.
 * @returns {Object} - { antigravity: boolean, opencode: boolean, codex: boolean, claudeCode: boolean, goose: boolean, paths: { ... } }
 */
function detectRuntimes() {
  const result = {
    antigravity: false,
    opencode: false,
    codex: false,
    claudeCode: false,
    goose: false,
    paths: {},
  };

  for (const runtime of Object.keys(RUNTIME_PATHS)) {
    const dir = getRuntimeDir(runtime);
    result.paths[runtime] = dir;
    result[runtime] = fs.existsSync(dir);
  }

  return result;
}

/**
 * Deploys a SKILL.md string to the specified agent runtime skill directories.
 * @param {string} skillMarkdown - The SKILL.md content
 * @param {string} skillName - The skill name (used as filename, e.g., 'file-expense.md')
 * @param {string[]} targets - Array of runtime names to deploy to
 * @returns {Object} - { deployed: [{ runtime, path, success, error }] }
 */
function deploySkill(skillMarkdown, skillName, targets = []) {
  const sanitized = sanitizeSkillName(skillName);
  const deployed = [];

  for (const runtime of targets) {
    const dir = getRuntimeDir(runtime);

    if (!dir) {
      deployed.push({
        runtime,
        path: null,
        success: false,
        error: `Unknown runtime: ${runtime}`,
      });
      continue;
    }

    const filePath = path.join(dir, sanitized);

    try {
      // Create the directory if it doesn't exist
      fs.mkdirSync(dir, { recursive: true });

      // Write SKILL.md content
      fs.writeFileSync(filePath, skillMarkdown, 'utf8');

      deployed.push({
        runtime,
        path: filePath,
        success: true,
        error: null,
      });
    } catch (err) {
      deployed.push({
        runtime,
        path: filePath,
        success: false,
        error: err.message,
      });
    }
  }

  return { deployed };
}

module.exports = {
  detectRuntimes,
  deploySkill,
  sanitizeSkillName, // exported for testing convenience
};
