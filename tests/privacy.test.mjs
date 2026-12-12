import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SELF = path.relative(ROOT, fileURLToPath(import.meta.url)).split(path.sep).join('/');
const SKIP_DIRS = new Set(['node_modules', '_site', 'transcripts', '.git', '_gh-test', 'test-results', 'playwright-report']);
const BINARY = /\.(png|jpe?g|gif|webp|ico|woff2?|pdf)$/i;

function walk(dir, out = []) {
  for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(d.name)) continue;
    const p = path.join(dir, d.name);
    if (d.isDirectory()) walk(p, out);
    else out.push(path.relative(ROOT, p).split(path.sep).join('/'));
  }
  return out;
}

// Files that would be committed: honour .gitignore when git is available, else walk.
function candidateFiles() {
  let files;
  try {
    const raw = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    files = raw.split('\0').filter(Boolean);
  } catch {
    files = walk(ROOT);
  }
  return files.filter((f) => !f.split('/').some((seg) => SKIP_DIRS.has(seg)) && f !== SELF && !BINARY.test(f) && fs.existsSync(path.join(ROOT, f)));
}

// Patterns are assembled from parts so this file never matches itself.
const sep = '[\\\\/]';
const RULES = [
  ['Windows drive path', new RegExp('(?<![A-Za-z0-9])[A-Za-z]:' + sep)],
  ['macOS user folder', new RegExp('/Us' + 'ers/')],
  ['Linux home folder', new RegExp('/ho' + 'me/[A-Za-z_][\\w.-]*')],
  ['Windows user folder', new RegExp('\\\\Us' + 'ers\\\\')],
];
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g;
const EMAIL_OK = /(?:@users\.noreply\.github\.com|^noreply@anthropic\.com)$/i;
const IPV4 = /(?<![\d.])(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3}(?![\d.])/g;
const IP_OK = new Set(['127.0.0.1', '0.0.0.0']);

test('no personal paths, emails or IPs in publishable files', () => {
  const problems = [];
  for (const f of candidateFiles()) {
    const text = fs.readFileSync(path.join(ROOT, f), 'utf8');
    for (const [label, re] of RULES) if (re.test(text)) problems.push(`${f}: ${label}`);
    for (const m of text.match(EMAIL) ?? []) if (!EMAIL_OK.test(m)) problems.push(`${f}: email address`);
    if (f !== 'package-lock.json') for (const m of text.match(IPV4) ?? []) if (!IP_OK.has(m)) problems.push(`${f}: IPv4 address`);
  }
  assert.deepEqual(problems, [], 'Privacy scan found:\n' + problems.join('\n'));
});

test('transcripts/ is gitignored', () => {
  const lines = fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8').split(/\r?\n/).map((l) => l.trim());
  assert.ok(lines.includes('transcripts/') || lines.includes('/transcripts/') || lines.includes('transcripts'));
});
