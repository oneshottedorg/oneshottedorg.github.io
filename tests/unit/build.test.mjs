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
    assert.equal(m.projects.length, 0);
    assert.equal(m.site.slug, '000');
    for (const f of ['index.html', 'p/000/index.html', '404.html', 'projects.json', '.nojekyll', 'CNAME', 'assets/site.css']) {
      assert.ok(fs.existsSync(path.join(root, '_site', f)), `${f} missing`);
    }
    const home = fs.readFileSync(path.join(root, '_site', 'index.html'), 'utf8');
    assert.doesNotMatch(home, /class="cards"/);
    assert.match(home, /Nothing here yet\./);
    assert.doesNotMatch(home, /hero__stats/);
    assert.match(home, /<nav[^>]*><a href="\/" aria-current="page">Projects<\/a><a href="\/p\/000\/">About<\/a><\/nav>/);
  } finally { cleanup(root); }
});

test('published project is rendered, copied; 000 is not in the list; draft excluded', () => {
  const root = tmpRoot();
  try {
    addProject(root, { slug: 'alpha', number: 1 });
    addProject(root, { slug: 'beta', number: 2, title: 'Beta <b>' }, { prompt: 'Line one\n<script>x</script>' });
    addProject(root, { slug: 'gamma', number: 3, status: 'draft' }, {});
    const m = run(root);
    assert.deepEqual(m.projects.map((p) => p.slug), ['beta', 'alpha']);
    assert.equal(m.site.slug, '000');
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
    assert.doesNotMatch(home, /Nothing yet/);
    assert.doesNotMatch(home, /#000/);
    assert.equal(home.split('href="/p/000/"').length - 1, 1, '000 is linked only from the About nav item');
    assert.doesNotMatch(home, /id="about"/);
    assert.ok(home.indexOf('href="/p/beta/"') < home.indexOf('href="/p/alpha/"'), 'newest first');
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
    addProject(root, { summary: '', agents: [] }, { prompt: '   ' });
    const msg = failing(root);
    assert.match(msg, /non-empty prompt/);
    assert.match(msg, /"summary"/);
    assert.match(msg, /"agents"/);
  } finally { cleanup(root); }
});

test('prompt is rendered in full, including leading newline', () => {
  const root = tmpRoot();
  try {
    addProject(root, {}, { prompt: '\nStart  with   spaces\r\nand CRLF' });
    run(root);
    const html = fs.readFileSync(path.join(root, '_site/p/demo-one/index.html'), 'utf8');
    assert.match(html, /data-prompt tabindex="0" aria-label="Prompt">\n\nStart  with   spaces\nand CRLF<\/pre>/);
  } finally { cleanup(root); }
});

test('uses site.config.json when present and rejects broken config', () => {
  const root = tmpRoot();
  try {
    fs.writeFileSync(path.join(root, 'site.config.json'), JSON.stringify({ title: 'Custom Title', tagline: 'Tag line' }));
    run(root);
    const html = fs.readFileSync(path.join(root, '_site/index.html'), 'utf8');
    assert.match(html, /<title>Custom Title<\/title>/);
    assert.match(html, /Tag line/);
    assert.equal(html.split('<h1').length - 1, 1);
    fs.writeFileSync(path.join(root, 'site.config.json'), '{');
    assert.match(failing(root), /site\.config\.json/);
  } finally { cleanup(root); }
});

test('follow-up prompts are collected in numeric order and rendered in full', () => {
  const root = tmpRoot();
  try {
    const long = 'x'.repeat(400) + ' END';
    addProject(root, {}, { prompt: long, followUps: ['Second <b>', 'Third'] });
    fs.mkdirSync(path.join(root, 'prompts'));
    fs.writeFileSync(path.join(root, 'prompts/10.md'), 'ten');
    fs.writeFileSync(path.join(root, 'prompts/2.md'), 'two');
    const m = run(root);
    const demo = m.projects.find((p) => p.slug === 'demo-one');
    assert.deepEqual(demo.prompts, [long, 'Second <b>', 'Third']);
    assert.equal(demo.promptCount, 3);
    assert.deepEqual(m.site.prompts, ['Root prompt text.', 'two', 'ten']);
    const detail = fs.readFileSync(path.join(root, '_site/p/demo-one/index.html'), 'utf8');
    assert.match(detail, /Prompt 1/);
    assert.match(detail, /Prompt 3/);
    assert.match(detail, /Second &lt;b&gt;/);
    const home = fs.readFileSync(path.join(root, '_site/index.html'), 'utf8');
    assert.doesNotMatch(home, /END/);
    assert.doesNotMatch(home, /prompts so far/);
    assert.ok(!fs.existsSync(path.join(root, '_site/prompts')));
  } finally { cleanup(root); }
});

test('agents are validated for published projects', () => {
  const root = tmpRoot();
  try {
    addProject(root, { slug: 'a-one', number: 1, agents: [] });
    addProject(root, { slug: 'a-two', number: 2, agents: [{ model: 'M', role: 'subagent', did: 'x' }] });
    addProject(root, { slug: 'a-three', number: 3, agents: [{ model: 'M', role: 'orchestrator', did: 'x' }, { model: 'N', role: 'orchestrator', did: 'y' }] });
    addProject(root, { slug: 'a-four', number: 4, agents: [{ model: '', role: 'boss', did: '' }] });
    addProject(root, { slug: 'a-draft', number: 5, status: 'draft', agents: [] });
    const msg = failing(root);
    assert.match(msg, /a-one[^\n]*at least one/);
    assert.match(msg, /a-two[^\n]*exactly one agent must be the orchestrator \(found 0\)/);
    assert.match(msg, /a-three[^\n]*found 2/);
    assert.match(msg, /a-four[^\n]*model/);
    assert.match(msg, /a-four[^\n]*role/);
    assert.match(msg, /a-four[^\n]*did/);
    assert.doesNotMatch(msg, /a-draft/);
  } finally { cleanup(root); }
});

test('agents render in a Built by list; orchestrator model shows in meta; config agents feed #000', () => {
  const root = tmpRoot();
  try {
    addProject(root, { agents: [{ model: 'Claude Opus X', role: 'orchestrator', did: 'ran it' }, { model: 'Claude Haiku Y', role: 'subagent', did: 'wrote copy' }] });
    fs.writeFileSync(path.join(root, 'site.config.json'), JSON.stringify({ agents: [{ model: 'Cfg Model', role: 'orchestrator', did: 'did cfg things' }, { model: 'Cfg Sub', role: 'subagent', did: 'helped' }] }));
    const m = run(root);
    const detail = fs.readFileSync(path.join(root, '_site/p/demo-one/index.html'), 'utf8');
    assert.match(detail, /Built by/);
    assert.match(detail, /Claude Haiku Y[\s\S]*wrote copy/);
    const home = fs.readFileSync(path.join(root, '_site/index.html'), 'utf8');
    assert.match(detail, /Claude Opus X/);
    assert.doesNotMatch(home, /wrote copy/);
    assert.deepEqual(m.site.agents, [{ model: 'Cfg Model', role: 'orchestrator', did: 'did cfg things' }, { model: 'Cfg Sub', role: 'subagent', did: 'helped' }]);
    assert.match(home, /Orchestrator: <\/span><span class="cl">Claude <\/span>Opus X<\/span>/);
    assert.match(home, /Other agents: <\/span><span class="full">Claude Haiku Y<\/span><span class="short">\+1<\/span>/);
    assert.doesNotMatch(detail, /class="tags|Tags:/);
    assert.equal(m.projects.find((p) => p.slug === 'demo-one').agents.length, 2);
    const about = fs.readFileSync(path.join(root, '_site/p/000/index.html'), 'utf8');
    assert.match(about, /did cfg things/);
    assert.match(about, /<h1[^>]*>About this site<\/h1>/);
    assert.doesNotMatch(about, /#000|Open the build/);
    assert.match(about, /Source <svg/);
    assert.match(about, /Cfg Sub<\/span><span class="agents__role">Subagent<\/span><\/div><p class="agents__did">helped<\/p>/);
    assert.match(about, /<a href="\/p\/000\/" aria-current="page">About<\/a>/);
  } finally { cleanup(root); }
});
