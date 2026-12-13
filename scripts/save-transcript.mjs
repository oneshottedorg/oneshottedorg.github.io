import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Copies Claude Code session transcripts into transcripts/<slug>/ (gitignored).
const [slug, sessionId] = process.argv.slice(2);
if (!slug) {
  console.error('Usage: node scripts/save-transcript.mjs <slug|_root> [sessionId]');
  process.exit(1);
}
if (!/^[A-Za-z0-9_-]+$/.test(slug)) {
  console.error('Error: slug may only contain letters, digits, "_" and "-".');
  process.exit(1);
}
const cwd = process.cwd();
const mangled = cwd.replace(/[^A-Za-z0-9]/g, '-');
const srcDir = path.join(os.homedir(), '.claude', 'projects', mangled);
if (!fs.existsSync(srcDir)) {
  console.error('Error: no Claude Code session directory found for this project.');
  process.exit(1);
}
const files = fs.readdirSync(srcDir).filter((f) => f.endsWith('.jsonl'));
let chosen;
if (sessionId) {
  chosen = files.find((f) => f === `${sessionId}.jsonl`);
} else {
  // Several sessions can run in this folder at once, so "newest file" isn't enough:
  // pick the newest transcript that contains this project's prompt 1.
  const promptFile = slug === '_root' || slug === '000'
    ? path.join(cwd, 'PROMPT.md')
    : path.join(cwd, 'projects', slug, 'PROMPT.md');
  const needle = fs.existsSync(promptFile)
    ? fs.readFileSync(promptFile, 'utf8').replace(/\s+/g, ' ').trim().slice(0, 80)
    : '';
  const byNewest = files
    .map((f) => ({ f, t: fs.statSync(path.join(srcDir, f)).mtimeMs }))
    .sort((a, b) => b.t - a.t)
    .map((x) => x.f);
  const matches = (f) => {
    if (!needle) return false;
    const text = fs.readFileSync(path.join(srcDir, f), 'utf8');
    // Transcripts are JSON lines, so compare against JSON-escaped, whitespace-collapsed text.
    return text.replace(/\\n|\\r|\\t|\s+/g, ' ').replace(/ +/g, ' ').includes(JSON.stringify(needle).slice(1, -1));
  };
  chosen = byNewest.find(matches);
  if (!chosen) {
    console.error('Error: no transcript contains this project\'s prompt. Pass the session id explicitly.');
    process.exit(1);
  }
}
if (!chosen) {
  console.error('Error: session transcript not found.');
  process.exit(1);
}
const destDir = path.join(cwd, 'transcripts', slug);
fs.mkdirSync(destDir, { recursive: true });

// Images pasted into a session can contain personal info, so saved copies
// never keep embedded image data.
function stripImages(value) {
  if (Array.isArray(value)) return value.map(stripImages);
  if (value && typeof value === 'object') {
    if (value.type === 'image') return { type: 'text', text: '[image removed]' };
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = (k === 'base64' || k === 'data') && typeof v === 'string' && v.length > 200 && /^[A-Za-z0-9+/=]+$/.test(v.slice(0, 200))
        ? '[image removed]'
        : stripImages(v);
    }
    return out;
  }
  return value;
}
function copyStripped(src, dest) {
  const lines = fs.readFileSync(src, 'utf8').split('\n').map((line) => {
    if (!line.trim()) return line;
    try { return JSON.stringify(stripImages(JSON.parse(line))); } catch { return line.replace(/"data":"[A-Za-z0-9+/=]{200,}"/g, '"data":"[image removed]"'); }
  });
  fs.writeFileSync(dest, lines.join('\n'));
}
function copyDirStripped(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, e.name), d = path.join(dest, e.name);
    if (e.isDirectory()) copyDirStripped(s, d);
    else if (e.name.endsWith('.jsonl')) copyStripped(s, d);
    else if (!/\.(png|jpe?g|webp|gif)$/i.test(e.name)) fs.copyFileSync(s, d);
  }
}

copyStripped(path.join(srcDir, chosen), path.join(destDir, chosen));
// Sub-agent transcripts live in a folder named after the session id.
const sub = path.join(srcDir, chosen.replace(/\.jsonl$/, ''));
if (fs.existsSync(sub) && fs.statSync(sub).isDirectory()) {
  copyDirStripped(sub, path.join(destDir, path.basename(sub)));
}
console.log(`Saved ${path.posix.join('transcripts', slug, chosen)}`);
