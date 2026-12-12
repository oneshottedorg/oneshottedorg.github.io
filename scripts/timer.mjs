import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const utcNow = () => new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');

/** The JSON file holding `sessions` for <slug|000>: { abs, rel, base }. */
function target(root, slug) {
  if (!slug) throw new Error('Usage: timer start|stop <slug|000> [--prompt N]');
  if (slug === '000') return { abs: path.join(root, 'site.config.json'), rel: 'site.config.json', base: root };
  const base = path.join(root, 'projects', slug);
  return { abs: path.join(base, 'project.json'), rel: `projects/${slug}/project.json`, base };
}

function load(t, slug) {
  if (!fs.existsSync(t.abs)) throw new Error(slug === '000' ? 'site.config.json does not exist' : `projects/${slug} does not exist`);
  let data;
  try { data = JSON.parse(fs.readFileSync(t.abs, 'utf8')); } catch (e) { throw new Error(`${t.rel}: invalid JSON (${e.message})`); }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error(`${t.rel}: must be a JSON object`);
  if (data.sessions !== undefined && !Array.isArray(data.sessions)) throw new Error(`${t.rel}: "sessions" must be an array`);
  return data;
}

const save = (t, data) => fs.writeFileSync(t.abs, JSON.stringify(data, null, 2) + '\n');

/** Number of prompt files for an entry: PROMPT.md plus prompts/N.md (highest N wins). */
export function promptCount(base) {
  let max = fs.existsSync(path.join(base, 'PROMPT.md')) ? 1 : 0;
  const pdir = path.join(base, 'prompts');
  if (fs.existsSync(pdir)) {
    for (const f of fs.readdirSync(pdir)) {
      const m = /^(\d+)\.md$/.exec(f);
      if (m && Number(m[1]) > max) max = Number(m[1]);
    }
  }
  return Math.max(max, 1);
}

export function startTimer(root, slug, { prompt, now = utcNow() } = {}) {
  const t = target(root, slug);
  const data = load(t, slug);
  const n = prompt ?? promptCount(t.base);
  if (!Number.isInteger(n) || n < 1) throw new Error('--prompt must be an integer >= 1');
  const sessions = data.sessions ?? [];
  if (sessions.some((s) => s && s.prompt === n && s.finishedAt === null)) throw new Error(`prompt ${n} already has an open session`);
  sessions.push({ prompt: n, startedAt: now, finishedAt: null });
  data.sessions = sessions;
  save(t, data);
  return { file: t.rel, prompt: n, at: now };
}

export function stopTimer(root, slug, { prompt, now = utcNow() } = {}) {
  const t = target(root, slug);
  const data = load(t, slug);
  const sessions = data.sessions ?? [];
  let open = null;
  for (let i = sessions.length - 1; i >= 0; i--) {
    const s = sessions[i];
    if (s && s.finishedAt === null && (prompt === undefined || s.prompt === prompt)) { open = s; break; }
  }
  if (!open) throw new Error(prompt === undefined ? 'no open session to stop' : `prompt ${prompt} has no open session`);
  open.finishedAt = now;
  save(t, data);
  return { file: t.rel, prompt: open.prompt, at: now };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  let prompt;
  let root = process.env.OSO_ROOT || REPO;
  const take = (flag) => {
    const i = args.indexOf(flag);
    if (i === -1) return undefined;
    const v = args[i + 1];
    args.splice(i, 2);
    return v;
  };
  try {
    const p = take('--prompt');
    if (p !== undefined) { prompt = Number(p); if (!Number.isInteger(prompt) || prompt < 1) throw new Error('--prompt must be an integer >= 1'); }
    const r = take('--root');
    if (r) root = path.resolve(r);
    const [cmd, slug] = args;
    if (cmd !== 'start' && cmd !== 'stop') throw new Error('Usage: timer start|stop <slug|000> [--prompt N]');
    const res = (cmd === 'start' ? startTimer : stopTimer)(root, slug, { prompt });
    console.log(`${cmd === 'start' ? 'Started' : 'Stopped'} prompt ${res.prompt} in ${res.file} at ${res.at}`);
  } catch (e) {
    console.error(`Error: ${e.message}`);
    process.exit(1);
  }
}
