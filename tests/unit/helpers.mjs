import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export function tmpRoot(prompt = 'Root prompt text.') {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'oso-test-'));
  fs.writeFileSync(path.join(root, 'PROMPT.md'), prompt);
  return root;
}

export function goodProject(over = {}) {
  return {
    slug: 'demo-one', number: 1, title: 'Demo One', summary: 'A demo.', date: '2026-01-02',
    model: 'Claude Test', agents: [{ model: 'Claude Test', role: 'orchestrator', did: 'built it' }], tags: ['demo'], entry: 'index.html', status: 'published',
    sessions: [{ prompt: 1, startedAt: '2026-01-01T00:00:00Z', finishedAt: '2026-01-01T00:10:00Z' }], ...over,
  };
}

export function addProject(root, over = {}, { prompt = 'Make a demo.', files = { 'index.html': '<h1>demo</h1>' }, skipPrompt = false, rawJson, followUps = [] } = {}) {
  const p = goodProject(over);
  const dir = path.join(root, 'projects', String(over.dirName ?? p.slug));
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'project.json'), rawJson ?? JSON.stringify(p));
  if (!skipPrompt) fs.writeFileSync(path.join(dir, 'PROMPT.md'), prompt);
  if (followUps.length) fs.mkdirSync(path.join(dir, 'prompts'), { recursive: true });
  followUps.forEach((t, i) => fs.writeFileSync(path.join(dir, 'prompts', i + 2 + '.md'), t));
  for (const [f, c] of Object.entries(files)) fs.writeFileSync(path.join(dir, f), c);
  return dir;
}

export const cleanup = (root) => fs.rmSync(root, { recursive: true, force: true });
