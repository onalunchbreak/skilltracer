const fs = require('fs');
const path = require('path');

test('manifest.json exists and is valid Manifest V3', () => {
  const manifestPath = path.join(__dirname, '../src/extension/manifest.json');
  expect(fs.existsSync(manifestPath)).toBe(true);
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  expect(manifest.manifest_version).toBe(3);
  expect(manifest.name).toBe('SkillTracer');
});
