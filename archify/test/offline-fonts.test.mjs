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
const publishedDocsRoot = new URL('https://tt-a1i.github.io/archify/');
const publishedUrlPattern = /https:\/\/tt-a1i\.github\.io\/archify\/[^\s"'<>)]*/g;
const readmeLinkedSiteShells = new Set([
  'docs/gallery.html',
  'docs/guide.html',
  'docs/index.html',
  'docs/start.html',
]);

function repositoryHtmlTarget(target) {
  const withoutTitle = target.trim().replace(/^<|>$/g, '');
  let relative;

  try {
    const url = new URL(withoutTitle);
    if (url.origin !== publishedDocsRoot.origin || !url.pathname.startsWith(publishedDocsRoot.pathname)) {
      return null;
    }
    const publishedPath = decodeURIComponent(url.pathname.slice(publishedDocsRoot.pathname.length));
    relative = publishedPath ? path.posix.join('docs', publishedPath) : 'docs/index.html';
  } catch {
    relative = withoutTitle.split(/[?#]/, 1)[0];
  }

  const normalized = path.posix.normalize(relative);
  if (!normalized.endsWith('.html') || path.posix.isAbsolute(normalized) || normalized.startsWith('../')) {
    return null;
  }
  return normalized;
}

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
  assert.doesNotMatch(
    artifact,
    /Google-Fonts <link> in the host document/i,
    `${label}: stale Google Fonts host-document claim`,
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

test('README page links stay classified and standalone artifacts stay offline', () => {
  const readmes = ['README.md', 'README_EN.md', 'README_ZH.md'];
  const publicArtifacts = new Set(staleRootExamples);
  const publishedPageLinks = [];

  for (const readme of readmes) {
    const content = fs.readFileSync(path.join(repoRoot, readme), 'utf8');
    const targets = [
      ...[...content.matchAll(/\]\(([^)\s]+)(?:\s+["'][^"']*["'])?\)/g)].map(match => match[1]),
      ...[...content.matchAll(/\bhref=(["'])(.*?)\1/gi)].map(match => match[2]),
    ];
    for (const target of targets) {
      const relative = repositoryHtmlTarget(target);
      if (relative) publicArtifacts.add(relative);
    }
    for (const match of content.matchAll(publishedUrlPattern)) {
      const target = match[0];
      const url = new URL(target);
      if (url.pathname !== publishedDocsRoot.pathname && !url.pathname.endsWith('.html')) continue;
      const relative = repositoryHtmlTarget(target);
      assert.ok(relative, `${readme}: published page link was not mapped: ${target}`);
      publishedPageLinks.push({ readme, target, relative });
      publicArtifacts.add(relative);
    }
  }

  const offlineChecked = new Set();
  for (const relative of [...publicArtifacts].sort()) {
    const artifactPath = path.join(repoRoot, relative);
    assert.equal(fs.existsSync(artifactPath), true, `${relative}: linked artifact missing`);
    if (readmeLinkedSiteShells.has(relative)) continue;
    assertOfflineFonts(fs.readFileSync(artifactPath, 'utf8'), relative);
    offlineChecked.add(relative);
  }

  for (const { readme, target, relative } of publishedPageLinks) {
    assert.equal(
      offlineChecked.has(relative) || readmeLinkedSiteShells.has(relative),
      true,
      `${readme}: published page link is neither offline-checked nor an explicit site-shell exemption: ${target}`,
    );
  }
});
