import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const skillRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(skillRoot, '..');

const staleRootExamples = [
  'examples/rag-pipeline.html',
  'examples/sequence-cache-miss.html',
  'examples/workflow-agent-tool-call.html',
];

function assertOfflineFonts(artifact, label) {
  const externalLinks = [...artifact.matchAll(/<link\b[^>]*\bhref=(['"])(https?:\/\/.*?)\1/gi)]
    .map(match => match[2]);
  assert.deepEqual(externalLinks, [], `${label}: external link URL`);
  assert.doesNotMatch(
    artifact,
    /(?:@import\s+(?:url\()?|src\s*:\s*url\()\s*['"]?https?:\/\//i,
    `${label}: remote CSS font source`,
  );
  assert.doesNotMatch(
    artifact,
    /https:\/\/fonts\.(?:googleapis|gstatic)\.com/i,
    `${label}: Google Fonts URL`,
  );
  assert.match(
    artifact,
    /font-family:\s*'JetBrains Mono',\s*ui-monospace,\s*SFMono-Regular,\s*Menlo,\s*Consolas/,
    `${label}: local and system fallback stack`,
  );
}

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

    assertOfflineFonts(artifact, 'normal generated artifact');
    assert.match(
      artifact,
      /src:\s*local\('JetBrains Mono'\),\s*local\('JetBrainsMono-Regular'\)/,
      'normal generated artifact: local JetBrains Mono source',
    );
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});

test('README-linked artifacts and retained stale root examples stay offline', () => {
  const readmes = ['README.md', 'README_EN.md', 'README_ZH.md'];
  const publicArtifacts = new Set(staleRootExamples);

  for (const readme of readmes) {
    const content = fs.readFileSync(path.join(repoRoot, readme), 'utf8');
    for (const match of content.matchAll(/\]\((examples\/[^)#?]+\.html)(?:[?#][^)]*)?\)/g)) {
      publicArtifacts.add(match[1]);
    }
  }

  for (const relative of [...publicArtifacts].sort()) {
    const artifactPath = path.join(repoRoot, relative);
    assert.equal(fs.existsSync(artifactPath), true, `${relative}: linked artifact missing`);
    assertOfflineFonts(fs.readFileSync(artifactPath, 'utf8'), relative);
  }
});
