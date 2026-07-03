'use strict';

// ---------------------------------------------------------------------------
// Mock fs and os BEFORE requiring the module under test
// ---------------------------------------------------------------------------

jest.mock('fs');
jest.mock('os');

const fs = require('fs');
const os = require('os');

os.homedir.mockReturnValue('/home/testuser');

const { detectRuntimes, deploySkill, sanitizeSkillName } = require('../src/exporter/deploy');

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const RUNTIME_DIRS = {
  antigravity: '/home/testuser/.agents/skills',
  opencode:    '/home/testuser/.opencode/skills',
  codex:       '/home/testuser/.codex/skills',
  claudeCode:  '/home/testuser/.claude/skills',
  goose:       '/home/testuser/.config/goose/skills',
};

beforeEach(() => {
  jest.clearAllMocks();
  os.homedir.mockReturnValue('/home/testuser');
  fs.existsSync.mockReturnValue(false);
  fs.mkdirSync.mockImplementation(() => {});
  fs.writeFileSync.mockImplementation(() => {});
});

// ---------------------------------------------------------------------------
// detectRuntimes
// ---------------------------------------------------------------------------

describe('detectRuntimes', () => {
  test('returns false for all runtimes when no directories exist', () => {
    fs.existsSync.mockReturnValue(false);

    const result = detectRuntimes();

    expect(result.antigravity).toBe(false);
    expect(result.opencode).toBe(false);
    expect(result.codex).toBe(false);
    expect(result.claudeCode).toBe(false);
    expect(result.goose).toBe(false);
  });

  test('returns true only for directories that exist', () => {
    fs.existsSync.mockImplementation((dir) => {
      return dir === RUNTIME_DIRS.antigravity || dir === RUNTIME_DIRS.claudeCode;
    });

    const result = detectRuntimes();

    expect(result.antigravity).toBe(true);
    expect(result.opencode).toBe(false);
    expect(result.codex).toBe(false);
    expect(result.claudeCode).toBe(true);
    expect(result.goose).toBe(false);
  });

  test('returns correct absolute paths for each runtime', () => {
    const result = detectRuntimes();

    expect(result.paths.antigravity).toBe(RUNTIME_DIRS.antigravity);
    expect(result.paths.opencode).toBe(RUNTIME_DIRS.opencode);
    expect(result.paths.codex).toBe(RUNTIME_DIRS.codex);
    expect(result.paths.claudeCode).toBe(RUNTIME_DIRS.claudeCode);
    expect(result.paths.goose).toBe(RUNTIME_DIRS.goose);
  });

  test('returns true for all runtimes when all directories exist', () => {
    fs.existsSync.mockReturnValue(true);

    const result = detectRuntimes();

    expect(result.antigravity).toBe(true);
    expect(result.opencode).toBe(true);
    expect(result.codex).toBe(true);
    expect(result.claudeCode).toBe(true);
    expect(result.goose).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// deploySkill
// ---------------------------------------------------------------------------

describe('deploySkill', () => {
  test('creates directory if it does not exist', () => {
    deploySkill('# content', 'my-skill.md', ['antigravity']);

    expect(fs.mkdirSync).toHaveBeenCalledWith(`${RUNTIME_DIRS.antigravity}/my-skill`, { recursive: true });
  });

  test('writes SKILL.md file to the correct path', () => {
    const markdown = '# My Skill\nsome content\n';
    deploySkill(markdown, 'my-skill.md', ['antigravity']);

    expect(fs.writeFileSync).toHaveBeenCalledWith(
      `${RUNTIME_DIRS.antigravity}/my-skill/SKILL.md`,
      markdown,
      'utf8',
    );
  });

  test('reports success for a successful write', () => {
    const { deployed } = deploySkill('# content', 'my-skill.md', ['antigravity']);

    expect(deployed).toHaveLength(1);
    expect(deployed[0]).toMatchObject({
      runtime: 'antigravity',
      path: `${RUNTIME_DIRS.antigravity}/my-skill/SKILL.md`,
      success: true,
      error: null,
    });
  });

  test('deploys to multiple runtimes and reports each result', () => {
    const { deployed } = deploySkill('# content', 'skill.md', ['antigravity', 'codex']);

    expect(deployed).toHaveLength(2);
    expect(deployed[0].runtime).toBe('antigravity');
    expect(deployed[1].runtime).toBe('codex');
    expect(deployed.every((d) => d.success)).toBe(true);
  });

  test('catches errors and reports failure', () => {
    fs.writeFileSync.mockImplementationOnce(() => {
      throw new Error('Permission denied');
    });

    const { deployed } = deploySkill('# content', 'my-skill.md', ['antigravity']);

    expect(deployed[0].success).toBe(false);
    expect(deployed[0].error).toBe('Permission denied');
  });

  test('reports failure for unknown runtime', () => {
    const { deployed } = deploySkill('# content', 'my-skill.md', ['unknownRuntime']);

    expect(deployed[0].success).toBe(false);
    expect(deployed[0].error).toMatch(/Unknown runtime/);
  });

  test('continues deploying to other runtimes after one fails', () => {
    fs.writeFileSync
      .mockImplementationOnce(() => { throw new Error('Disk full'); })
      .mockImplementationOnce(() => {});

    const { deployed } = deploySkill('# content', 'skill.md', ['antigravity', 'codex']);

    expect(deployed[0].success).toBe(false);
    expect(deployed[1].success).toBe(true);
  });

  test('returns empty deployed array when targets is empty', () => {
    const { deployed } = deploySkill('# content', 'skill.md', []);
    expect(deployed).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// sanitizeSkillName
// ---------------------------------------------------------------------------

describe('sanitizeSkillName', () => {
  test('replaces spaces with hyphens', () => {
    expect(sanitizeSkillName('file expense report')).toBe('file-expense-report.md');
  });

  test('adds .md extension if missing', () => {
    expect(sanitizeSkillName('my-skill')).toBe('my-skill.md');
  });

  test('does not double-add .md extension', () => {
    expect(sanitizeSkillName('my-skill.md')).toBe('my-skill.md');
  });

  test('handles multiple spaces', () => {
    // \s+ collapses runs of whitespace to a single hyphen
    expect(sanitizeSkillName('upload  a  file')).toBe('upload-a-file.md');
  });

  test('handles skill names that are already sanitized', () => {
    expect(sanitizeSkillName('clean-name.md')).toBe('clean-name.md');
  });

  test('handles falsy input gracefully', () => {
    expect(sanitizeSkillName('')).toBe('skill.md');
    expect(sanitizeSkillName(null)).toBe('skill.md');
    expect(sanitizeSkillName(undefined)).toBe('skill.md');
  });

  test('uses sanitized name as filename in deploySkill', () => {
    deploySkill('# content', 'file expense', ['antigravity']);

    expect(fs.writeFileSync).toHaveBeenCalledWith(
      `${RUNTIME_DIRS.antigravity}/file-expense/SKILL.md`,
      '# content',
      'utf8',
    );
  });
});
