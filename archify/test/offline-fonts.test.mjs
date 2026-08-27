import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const skillRoot = path.resolve(__dirname, '..');

test('normal generated artifact uses local and system font fallbacks without external font requests', () => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'archify-offline-fonts-'));
  const output = path.join(scratch, 'architecture.html');

  try {
    const result = spawnSync(process.execPath, [
      path.join(skillRoot, 'renderers/architecture/render-architecture.mjs'),
      path.join(skillRoot, 'examples/web-app.architecture.json'),
      output,
    ], { encoding: 'utf8' });

    assert.equal(result.status, 0, result.stderr);
    const artifact = fs.readFileSync(output, 'utf8');

    const externalLinks = [...artifact.matchAll(/<link\b[^>]*\bhref=(['"])(https?:\/\/.*?)\1/gi)]
      .map(match => match[2]);
    assert.deepEqual(externalLinks, []);
    assert.doesNotMatch(artifact, /(?:@import\s+(?:url\()?|src\s*:\s*url\()\s*['"]?https?:\/\//i);
    assert.doesNotMatch(artifact, /https:\/\/fonts\.(?:googleapis|gstatic)\.com/i);
    assert.match(
      artifact,
      /font-family:\s*'JetBrains Mono',\s*ui-monospace,\s*SFMono-Regular,\s*Menlo,\s*Consolas/,
    );
    assert.match(
      artifact,
      /src:\s*local\('JetBrains Mono'\),\s*local\('JetBrainsMono-Regular'\)/,
    );
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});
