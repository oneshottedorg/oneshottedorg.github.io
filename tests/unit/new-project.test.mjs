import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scaffold } from '../../scripts/new-project.mjs';
import { build } from '../../scripts/build.mjs';
import { tmpRoot, addProject, cleanup } from './helpers.mjs';

test('scaffolds a draft with the next number', () => {
  const root = tmpRoot();
  try {
    addProject(root, { slug: 'old', number: 4 });
    const p = scaffold(root, 'my-new-thing', 'My Thing');
    assert.equal(p.number, 5);
    const dir = path.join(root, 'projects', 'my-new-thing');
    const json = JSON.parse(fs.readFileSync(path.join(dir, 'project.json'), 'utf8'));
    assert.equal(json.status, 'draft');
    assert.deepEqual(json.agents, []);
    assert.equal(json.title, 'My Thing');
    assert.equal(json.slug, 'my-new-thing');
    assert.match(json.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(fs.readFileSync(path.join(dir, 'PROMPT.md'), 'utf8'), '');
    // A fresh draft must not break the build.
    build({ root, out: path.join(root, '_site'), quiet: true });
  } finally { cleanup(root); }
});

test('first project gets number 1 and default title', () => {
  const root = tmpRoot();
  try {
    const p = scaffold(root, 'hello-world');
    assert.equal(p.number, 1);
    assert.equal(p.title, 'Hello World');
  } finally { cleanup(root); }
});

test('rejects non kebab-case slugs and duplicates', () => {
  const root = tmpRoot();
  try {
    for (const bad of ['Bad', 'has space', 'under_score', '-lead', 'trail-', 'a--b', '']) {
      assert.throws(() => scaffold(root, bad), /kebab-case/, bad);
    }
    scaffold(root, 'ok');
    assert.throws(() => scaffold(root, 'ok'), /already exists/);
  } finally { cleanup(root); }
});
