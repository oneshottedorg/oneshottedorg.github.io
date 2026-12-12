import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { build, BuildError } from '../../scripts/build.mjs';
import { tmpRoot, addProject, cleanup } from './helpers.mjs';

function run(root, opts = {}) {
  return build({ root, out: path.join(root, '_site'), quiet: true, ...opts });
}
function failing(root) {
  try { run(root); } catch (e) { assert.ok(e instanceof BuildError, 'expected BuildError'); return e.message; }
  assert.fail('build should have failed');
}

test('builds with only the root entry and no config', () => {
  const root = tmpRoot();
  try {
    const m = run(root);
    assert.equal(m.projects.length, 1);
    for (const f of ['index.html', 'p/000/index.html', '404.html', 'projects.json', '.nojekyll', 'assets/site.css']) {
      assert.ok(fs.existsSync(path.join(root, '_site', f)), `${f} missing`);
    }
    assert.match(fs.readFileSync(path.join(root, '_site', 'index.html'), 'utf8'), /More soon/);
  } finally { cleanup(root); }
});

test('published project is rendered, copied; 000 is last; draft excluded', () => {
  const root = tmpRoot();
  try {
    addProject(root, { slug: 'alpha', number: 1 });
    addProject(root, { slug: 'beta', number: 2, title: 'Beta <b>' }, { prompt: 'Line one\n<script>x</script>' });
    addProject(root, { slug: 'gamma', number: 3, status: 'draft' }, {});
    const m = run(root);
    assert.deepEqual(m.projects.map((p) => p.slug), ['beta', 'alpha', '000']);
    const out = path.join(root, '_site');
    assert.ok(fs.existsSync(path.join(out, 'projects/alpha/index.html')));
    assert.ok(!fs.existsSync(path.join(out, 'projects/gamma')));
    assert.ok(!fs.existsSync(path.join(out, 'p/gamma')));
    const detail = fs.readFileSync(path.join(out, 'p/beta/index.html'), 'utf8');
    assert.match(detail, /&lt;script&gt;x&lt;\/script&gt;/);
    assert.doesNotMatch(detail, /<script>x/);
    assert.match(detail, /Beta &lt;b&gt;/);
    assert.match(detail, /tree\/main\/projects\/beta/);
    const home = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
    assert.doesNotMatch(home, /More soon/);
  } finally { cleanup(root); }
});

test('includeDrafts renders drafts', () => {
  const root = tmpRoot();
  try {
    addProject(root, { slug: 'wip', number: 1, status: 'draft' });
    const m = run(root, { includeDrafts: true });
    assert.ok(m.projects.some((p) => p.slug === 'wip'));
  } finally { cleanup(root); }
});

test('fails on invalid JSON', () => {
  const root = tmpRoot();
  try {
    addProject(root, {}, { rawJson: '{ nope' });
    assert.match(failing(root), /invalid JSON/);
  } finally { cleanup(root); }
});

test('fails on bad fields, listing each', () => {
  const root = tmpRoot();
  try {
    addProject(root, { slug: 'bad-one', number: 0, date: '2026-13-40', tags: 'x', entry: 'missing.html' });
    addProject(root, { slug: 'bad-two', number: 2, status: 'live' });
    const msg = failing(root);
    for (const re of [/"number"/, /"date"/, /"status"/, /"tags"/, /"entry" file/]) assert.match(msg, re);
  } finally { cleanup(root); }
});

test('fails when slug does not match folder or is not kebab-case', () => {
  const root = tmpRoot();
  try {
    addProject(root, { slug: 'Wrong_Slug', dirName: 'right-dir' });
    const msg = failing(root);
    assert.match(msg, /folder name/);
    assert.match(msg, /kebab-case/);
  } finally { cleanup(root); }
});

test('fails on missing PROMPT.md', () => {
  const root = tmpRoot();
  try {
    addProject(root, {}, { skipPrompt: true });
    assert.match(failing(root), /missing PROMPT\.md/);
  } finally { cleanup(root); }
});

test('fails on missing root PROMPT.md', () => {
  const root = tmpRoot();
  try {
    fs.rmSync(path.join(root, 'PROMPT.md'));
    assert.match(failing(root), /PROMPT\.md: missing/);
  } finally { cleanup(root); }
});

test('fails on duplicate numbers', () => {
  const root = tmpRoot();
  try {
    addProject(root, { slug: 'one', number: 1 });
    addProject(root, { slug: 'two', number: 1 });
    assert.match(failing(root), /duplicate number 1/);
  } finally { cleanup(root); }
});

test('published project needs a prompt, summary and model', () => {
  const root = tmpRoot();
  try {
    addProject(root, { summary: '', model: '' }, { prompt: '   ' });
    const msg = failing(root);
    assert.match(msg, /non-empty prompt/);
    assert.match(msg, /"summary"/);
    assert.match(msg, /"model"/);
  } finally { cleanup(root); }
});

test('prompt is rendered verbatim, including leading newline', () => {
  const root = tmpRoot();
  try {
    addProject(root, {}, { prompt: '\nStart  with   spaces\r\nand CRLF' });
    run(root);
    const html = fs.readFileSync(path.join(root, '_site/p/demo-one/index.html'), 'utf8');
    assert.match(html, /data-prompt tabindex="0">\n\nStart  with   spaces\nand CRLF<\/pre>/);
  } finally { cleanup(root); }
});

test('uses site.config.json when present and rejects broken config', () => {
  const root = tmpRoot();
  try {
    fs.writeFileSync(path.join(root, 'site.config.json'), JSON.stringify({ title: 'Custom Title', tagline: 'Tag line' }));
    run(root);
    const html = fs.readFileSync(path.join(root, '_site/index.html'), 'utf8');
    assert.match(html, /<h1 class="masthead__title">Custom Title<\/h1>/);
    fs.writeFileSync(path.join(root, 'site.config.json'), '{');
    assert.match(failing(root), /site\.config\.json/);
  } finally { cleanup(root); }
});
