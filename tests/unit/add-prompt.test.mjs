import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { addPrompt } from '../../scripts/add-prompt.mjs';
import { build } from '../../scripts/build.mjs';
import { tmpRoot, addProject, cleanup } from './helpers.mjs';

test('appends the next numbered prompt for a project and for 000', () => {
  const root = tmpRoot();
  try {
    addProject(root, {}, { followUps: ['two'] });
    assert.deepEqual(addPrompt(root, 'demo-one', 'three'), { n: 3, file: 'projects/demo-one/prompts/3.md' });
    assert.equal(fs.readFileSync(path.join(root, 'projects/demo-one/prompts/3.md'), 'utf8'), 'three\n');
    assert.equal(addPrompt(root, '000', 'root two').file, 'prompts/2.md');
    assert.equal(addPrompt(root, '000', 'root three').file, 'prompts/3.md');
    const m = build({ root, out: path.join(root, '_site'), quiet: true });
    assert.equal(m.projects.find((p) => p.slug === 'demo-one').promptCount, 3);
    assert.equal(m.projects.find((p) => p.slug === '000').promptCount, 3);
  } finally { cleanup(root); }
});

test('rejects empty prompts and unknown projects', () => {
  const root = tmpRoot();
  try {
    assert.throws(() => addPrompt(root, '000', '  \n'), /empty/);
    assert.throws(() => addPrompt(root, 'nope', 'x'), /does not exist/);
  } finally { cleanup(root); }
});
