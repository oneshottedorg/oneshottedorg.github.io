import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { build, compactDuration, otherModels, SITE_URL, REPO_URL } from '../../scripts/build.mjs';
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

test('compactDuration: 42s, 24m, 3h 55m', () => {
  assert.equal(compactDuration(42), '42s');
  assert.equal(compactDuration(24 * 60), '24m');
  assert.equal(compactDuration(3 * 3600 + 55 * 60), '3h 55m');
  assert.equal(compactDuration(3900), '1h 05m');
  assert.equal(compactDuration(-1), '');
});

test('otherModels: distinct non-orchestrator models in order', () => {
  const o = { model: 'Claude Opus 5.5', role: 'orchestrator', did: 'x' };
  const s = { model: 'Claude Sonnet 5.5', role: 'subagent', did: 'y' };
  const h = { model: 'Claude Haiku 5.5', role: 'subagent', did: 'z' };
  assert.deepEqual(otherModels({ agents: [o, s, s, h] }), ['Claude Sonnet 5.5', 'Claude Haiku 5.5']);
  assert.deepEqual(otherModels({ agents: [o] }), []);
  assert.deepEqual(otherModels({}), []);
});

test('home card and detail page: icon stats, date row, no tags anywhere', () => {
  const root = tmpRoot();
  try {
    addProject(root, { slug: 'alpha', number: 1, date: '2026-12-03', tags: ['demo', 'unique-tag-text'] });
    build({ root, out: path.join(root, '_site'), quiet: true });
    const home = fs.readFileSync(path.join(root, '_site/index.html'), 'utf8');
    assert.match(home, /<ul class="stats card__stats"><li><svg/);
    assert.match(home, /<span class="vh">Build time: <\/span>10m/);
    assert.doesNotMatch(home, /unique-tag-text|Tags:/);
    const detail = fs.readFileSync(path.join(root, '_site/p/alpha/index.html'), 'utf8');
    assert.match(detail, /<time datetime="2026-12-03">Dec 3, 2026<\/time> &middot; 1 prompt/);
    assert.match(detail, /Built in 10 min/);
    assert.doesNotMatch(detail, /unique-tag-text|Tags:/);
  } finally { cleanup(root); }
});
