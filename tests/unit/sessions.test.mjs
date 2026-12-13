import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { build, BuildError, buildSeconds, formatDuration, promptTime, sessionProblems } from '../../scripts/build.mjs';
import { startTimer, stopTimer } from '../../scripts/timer.mjs';
import { tmpRoot, addProject, cleanup } from './helpers.mjs';

const S = (prompt, a, b) => ({ prompt, startedAt: `2026-12-12T${a}Z`, finishedAt: b === null ? null : `2026-12-12T${b}Z` });

test('buildSeconds merges overlaps and ignores open sessions', () => {
  assert.equal(buildSeconds([]), null);
  assert.equal(buildSeconds(undefined), null);
  assert.equal(buildSeconds([S(1, '01:00:00', null)]), null);
  assert.equal(buildSeconds([S(1, '01:00:00', '01:10:00')]), 600);
  // overlap: 01:00-01:10 and 01:05-01:20 => 20 min
  assert.equal(buildSeconds([S(1, '01:00:00', '01:10:00'), S(2, '01:05:00', '01:20:00')]), 1200);
  // contained + touching + disjoint
  assert.equal(buildSeconds([S(1, '01:00:00', '01:30:00'), S(2, '01:10:00', '01:20:00'), S(3, '01:30:00', '01:40:00'), S(4, '02:00:00', '02:05:00')]), 2400 + 300);
  // unsorted input, open session ignored
  assert.equal(buildSeconds([S(2, '01:10:00', '01:20:00'), S(3, '03:00:00', null), S(1, '01:00:00', '01:10:00')]), 1200);
});

test('formatDuration', () => {
  assert.equal(formatDuration(0), '0s');
  assert.equal(formatDuration(42), '42s');
  assert.equal(formatDuration(60), '1 min');
  assert.equal(formatDuration(840), '14 min');
  assert.equal(formatDuration(3540), '59 min');
  assert.equal(formatDuration(3600), '1 h 00 min');
  assert.equal(formatDuration(3900), '1 h 05 min');
  assert.equal(formatDuration(7384), '2 h 03 min');
});

test('promptTime labels per prompt', () => {
  const s = [S(1, '01:00:00', '01:13:00'), S(2, '01:20:00', null)];
  assert.equal(promptTime(s, 1), '13 min');
  assert.equal(promptTime(s, 2), 'in progress');
  assert.equal(promptTime(s, 3), '');
});

test('sessionProblems validates shape and UTC strings', () => {
  assert.deepEqual(sessionProblems(undefined), []);
  assert.deepEqual(sessionProblems([S(1, '01:00:00', null), S(2, '01:00:00', '01:01:00')]), []);
  assert.equal(sessionProblems('x').length, 1);
  assert.ok(sessionProblems([{ prompt: 1, startedAt: '2026-12-12T01:00:00+02:00', finishedAt: null }]).length > 0);
  assert.ok(sessionProblems([S(1, '02:00:00', '01:00:00')]).length > 0);
});

test('manifest carries sessions and buildSeconds; drafts without sessions still build', () => {
  const root = tmpRoot();
  try {
    fs.writeFileSync(path.join(root, 'site.config.json'), JSON.stringify({ sessions: [S(1, '01:00:00', '01:10:00'), S(2, '01:05:00', '01:20:00')] }));
    addProject(root, { slug: 'alpha', number: 1, sessions: [S(1, '01:00:00', '01:00:42')] });
    addProject(root, { slug: 'beta', number: 2, status: 'draft', sessions: undefined });
    addProject(root, { slug: 'gamma', number: 3, status: 'draft', sessions: [S(1, '01:00:00', null)] });
    const m = build({ root, out: path.join(root, '_site'), quiet: true, includeDrafts: true });
    assert.equal(m.site.buildSeconds, 1200);
    assert.equal(m.site.sessions.length, 2);
    const by = Object.fromEntries(m.projects.map((p) => [p.slug, p]));
    assert.equal(by.alpha.buildSeconds, 42);
    assert.equal(by.beta.buildSeconds, null);
    assert.deepEqual(by.beta.sessions, []);
    assert.equal(by.gamma.buildSeconds, null);
    const home = fs.readFileSync(path.join(root, '_site/index.html'), 'utf8');
    assert.match(home, /Build time: <\/span>42s<\/span>/);
    assert.equal(home.split('42s').length - 1, 2, 'card + hero stats only: no build time for beta or gamma');
    assert.match(home, /42s of build time/);
    const about = fs.readFileSync(path.join(root, '_site/p/000/index.html'), 'utf8');
    assert.match(about, /Built in 20 min/);
    const gamma = fs.readFileSync(path.join(root, '_site/p/gamma/index.html'), 'utf8');
    assert.doesNotMatch(gamma, /Built in/);
  } finally { cleanup(root); }
});

test('detail page shows per-prompt durations and in-progress', () => {
  const root = tmpRoot();
  try {
    addProject(root, { slug: 'alpha', number: 1, sessions: [S(1, '01:00:00', '01:13:00'), S(2, '01:20:00', null)] }, { followUps: ['More.'] });
    build({ root, out: path.join(root, '_site'), quiet: true });
    const d = fs.readFileSync(path.join(root, '_site/p/alpha/index.html'), 'utf8');
    assert.match(d, /Prompt 1 <span class="prompt__time">&middot; 13 min<\/span>/);
    assert.match(d, /Prompt 2 <span class="prompt__time">&middot; in progress<\/span>/);
  } finally { cleanup(root); }
});

test('orchestrator tag and Also used line', () => {
  const root = tmpRoot();
  try {
    addProject(root, {
      slug: 'alpha', number: 1,
      agents: [
        { model: 'Model A', role: 'orchestrator', did: 'x' },
        { model: 'Model B', role: 'subagent', did: 'y' },
        { model: 'Model B', role: 'subagent', did: 'z' },
        { model: 'Model C', role: 'subagent', did: 'w' },
      ],
    });
    addProject(root, { slug: 'solo', number: 2 });
    build({ root, out: path.join(root, '_site'), quiet: true });
    const d = fs.readFileSync(path.join(root, '_site/p/alpha/index.html'), 'utf8');
    assert.match(d, /Model A<\/span><span class="agents__role">Orchestrator<\/span><\/div><p class="agents__did">x<\/p>/);
    assert.match(d, /Model B<\/span><span class="agents__role">Subagent<\/span><\/div><p class="agents__did">y<\/p>/);
    const home = fs.readFileSync(path.join(root, '_site/index.html'), 'utf8');
    assert.match(home, /Other agents: <\/span><span class="full">Model B, Model C<\/span><span class="short">\+3<\/span>/, 'distinct other models; +N counts agents');
    const solo = home.slice(home.indexOf('/p/solo/'), home.indexOf('/p/alpha/'));
    assert.doesNotMatch(solo, /Other agents/, 'a solo project has no other-agents row');
  } finally { cleanup(root); }
});

test('invalid sessions fail the build', () => {
  const root = tmpRoot();
  try {
    addProject(root, { slug: 'alpha', number: 1, sessions: [{ prompt: 1, startedAt: 'yesterday', finishedAt: null }] });
    assert.throws(() => build({ root, out: path.join(root, '_site'), quiet: true }), BuildError);
  } finally { cleanup(root); }
});

// ---------- timer ----------

const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));

test('timer start/stop on a project preserves other keys and formatting', () => {
  const root = tmpRoot();
  try {
    const dir = addProject(root, { slug: 'alpha', number: 1, sessions: undefined }, { followUps: ['Two.', 'Three.'] });
    const pj = path.join(dir, 'project.json');
    const before = readJson(pj);
    const r = startTimer(root, 'alpha', { now: '2026-12-12T01:00:00Z' });
    assert.deepEqual(r, { file: 'projects/alpha/project.json', prompt: 3, at: '2026-12-12T01:00:00Z' });
    const raw = fs.readFileSync(pj, 'utf8');
    assert.ok(raw.endsWith('}\n'));
    assert.ok(raw.includes('\n  "slug"'), '2-space indent');
    let after = readJson(pj);
    for (const k of Object.keys(before)) assert.deepEqual(after[k], before[k]);
    assert.deepEqual(after.sessions, [{ prompt: 3, startedAt: '2026-12-12T01:00:00Z', finishedAt: null }]);
    assert.throws(() => startTimer(root, 'alpha', { now: '2026-12-12T01:01:00Z' }), /already has an open session/);
    startTimer(root, 'alpha', { prompt: 1, now: '2026-12-12T01:02:00Z' });
    stopTimer(root, 'alpha', { now: '2026-12-12T01:05:00Z' }); // latest open => prompt 1
    after = readJson(pj);
    assert.equal(after.sessions[1].finishedAt, '2026-12-12T01:05:00Z');
    assert.equal(after.sessions[0].finishedAt, null);
    stopTimer(root, 'alpha', { prompt: 3, now: '2026-12-12T01:06:00Z' });
    assert.equal(readJson(pj).sessions[0].finishedAt, '2026-12-12T01:06:00Z');
    assert.throws(() => stopTimer(root, 'alpha', { now: '2026-12-12T01:07:00Z' }), /no open session/);
    assert.throws(() => stopTimer(root, 'alpha', { prompt: 2 }), /no open session/);
  } finally { cleanup(root); }
});

test('timer on 000 edits site.config.json; default timestamp is UTC ending in Z', () => {
  const root = tmpRoot();
  try {
    fs.mkdirSync(path.join(root, 'prompts'));
    fs.writeFileSync(path.join(root, 'prompts', '2.md'), 'Two.');
    const cfg = path.join(root, 'site.config.json');
    fs.writeFileSync(cfg, JSON.stringify({ title: 'T', agents: [] }));
    const r = startTimer(root, '000');
    assert.equal(r.file, 'site.config.json');
    assert.equal(r.prompt, 2);
    assert.match(r.at, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
    const d = readJson(cfg);
    assert.equal(d.title, 'T');
    assert.deepEqual(d.agents, []);
    assert.equal(d.sessions.length, 1);
    stopTimer(root, '000');
    assert.match(readJson(cfg).sessions[0].finishedAt, /Z$/);
  } finally { cleanup(root); }
});

test('timer rejects unknown projects', () => {
  const root = tmpRoot();
  try {
    assert.throws(() => startTimer(root, 'nope'), /does not exist/);
  } finally { cleanup(root); }
});

test('published projects without any session fail the build', () => {
  const root = tmpRoot();
  try {
    addProject(root, { slug: 'alpha', number: 1, sessions: undefined });
    assert.throws(() => build({ root, out: path.join(root, '_site'), quiet: true }), /started session/);
    cleanup(root);
  } catch (e) { cleanup(root); throw e; }
});
