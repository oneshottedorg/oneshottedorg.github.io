import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { build } from '../../scripts/build.mjs';
import { tmpRoot, addProject, cleanup } from './helpers.mjs';

test('projects.json manifest shape', () => {
  const root = tmpRoot();
  try {
    addProject(root, { slug: 'alpha', number: 1, entry: null }, { files: {} });
    addProject(root, { slug: 'beta', number: 2 });
    build({ root, out: path.join(root, '_site'), quiet: true });
    const m = JSON.parse(fs.readFileSync(path.join(root, '_site/projects.json'), 'utf8'));
    assert.equal(typeof m.title, 'string');
    assert.equal(m.count, 3);
    assert.equal(m.projects.length, 3);
    const keys = ['slug', 'number', 'title', 'summary', 'date', 'model', 'tags', 'entry', 'status', 'agents', 'prompts', 'promptCount', 'page', 'build', 'source', 'screenshot'];
    for (const p of m.projects) {
      for (const k of keys) assert.ok(k in p, `missing ${k}`);
      assert.match(p.date, /^\d{4}-\d{2}-\d{2}$/);
      assert.ok(Array.isArray(p.tags));
      assert.ok(p.page.startsWith('/p/'));
    }
    const last = m.projects.at(-1);
    assert.equal(last.slug, '000');
    assert.equal(last.number, 0);
    assert.equal(last.build, '/');
    const alpha = m.projects.find((p) => p.slug === 'alpha');
    assert.equal(alpha.build, null);
    assert.equal(m.projects.find((p) => p.slug === 'beta').build, '/projects/beta/');
    assert.ok(!m.projects.some((p) => p.status === 'draft'));
  } finally { cleanup(root); }
});
