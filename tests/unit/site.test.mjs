import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { build, modelShort, SITE_URL, REPO_URL } from '../../scripts/build.mjs';
import { tmpRoot, addProject, cleanup } from './helpers.mjs';

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(path.join(dir, d.name)) : [path.join(dir, d.name)]));
}

test('custom domain: CNAME is written and the site URL is oneshotted.org', () => {
  const root = tmpRoot();
  try {
    addProject(root, { slug: 'alpha', number: 1 });
    const m = build({ root, out: path.join(root, '_site'), quiet: true });
    assert.equal(fs.readFileSync(path.join(root, '_site/CNAME'), 'utf8').trim(), 'oneshotted.org');
    assert.equal(SITE_URL, 'https://oneshotted.org');
    assert.equal(m.url, 'https://oneshotted.org');
    const home = fs.readFileSync(path.join(root, '_site/index.html'), 'utf8');
    assert.match(home, /<link rel="canonical" href="https:\/\/oneshotted\.org\/">/);
    assert.match(home, /<meta property="og:url" content="https:\/\/oneshotted\.org\/">/);
  } finally { cleanup(root); }
});

test('no output HTML mentions oneshottedorg.github.io except inside github.com repo URLs', () => {
  const root = tmpRoot();
  try {
    addProject(root, { slug: 'alpha', number: 1 });
    addProject(root, { slug: 'beta', number: 2 });
    build({ root, out: path.join(root, '_site'), quiet: true });
    const pages = walk(path.join(root, '_site')).filter((f) => f.endsWith('.html') && !f.includes(`${path.sep}projects${path.sep}`));
    assert.ok(pages.length >= 4);
    const repo = REPO_URL.replace(/[.]/g, '\\.');
    for (const f of pages) {
      const stripped = fs.readFileSync(f, 'utf8').replace(new RegExp(`${repo}[^\\s"'<>]*`, 'g'), '');
      assert.doesNotMatch(stripped, /oneshottedorg\.github\.io/, path.relative(root, f));
    }
  } finally { cleanup(root); }
});

test('modelShort: orchestrator without the Claude prefix, plus the count of other agents', () => {
  const o = { model: 'Claude Opus 5.5', role: 'orchestrator', did: 'x' };
  const s = { model: 'Claude Sonnet 5.5', role: 'subagent', did: 'y' };
  assert.equal(modelShort({ agents: [o, s, s] }), 'Opus 5.5 + 2 agents');
  assert.equal(modelShort({ agents: [o, s] }), 'Opus 5.5 + 1 agent');
  assert.equal(modelShort({ agents: [o] }), 'Opus 5.5');
  assert.equal(modelShort({ agents: [], model: 'Claude Test' }), 'Test');
  assert.equal(modelShort({ agents: [] }), '');
});

test('home row: short date in its own column and in the mobile meta line', () => {
  const root = tmpRoot();
  try {
    addProject(root, { slug: 'alpha', number: 1, date: '2026-12-03' });
    build({ root, out: path.join(root, '_site'), quiet: true });
    const home = fs.readFileSync(path.join(root, '_site/index.html'), 'utf8');
    assert.match(home, /<time datetime="2026-12-03">Dec 3<\/time>/);
    assert.match(home, /<span class="row__md">Dec 3 &middot; <\/span>/);
    const detail = fs.readFileSync(path.join(root, '_site/p/alpha/index.html'), 'utf8');
    assert.match(detail, /Dec 3, 2026 &middot; Built in 10 min &middot; 1 prompt/);
    assert.match(detail, /<p class="tags muted"[^>]*>Tags: demo<\/p>/);
  } finally { cleanup(root); }
});
