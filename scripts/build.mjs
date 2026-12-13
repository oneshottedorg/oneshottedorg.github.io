import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO = path.resolve(HERE, '..');
export const REPO_URL = 'https://github.com/oneshottedorg/oneshottedorg.github.io';
export const SITE_URL = 'https://oneshotted.org';
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ROOT_SLUG = '000';

const DEFAULT_CONFIG = {
  title: 'One Shotted Org',
  tagline: 'Every build starts as a single prompt.',
  intro: 'A public archive of projects an AI built from a prompt. Each entry shows the prompt as it was written, and what came back.',
  about: 'Nothing here is edited after the fact.',
  footer: 'Made by oneshottedorg.',
  date: '2026-12-11',
  model: 'Claude',
};

export class BuildError extends Error {
  constructor(errors) {
    super('Build failed:\n' + errors.map((e) => `  - ${e}`).join('\n'));
    this.errors = errors;
  }
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const lf = (s) => s.replace(/\r\n?/g, '\n');
const pad = (n) => String(n).padStart(3, '0');

export function readConfig(root) {
  const file = path.join(root, 'site.config.json');
  if (!fs.existsSync(file)) return { ...DEFAULT_CONFIG, agents: [], sessions: [] };
  let raw;
  try { raw = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { throw new BuildError([`site.config.json: invalid JSON (${e.message})`]); }
  const cfg = { ...DEFAULT_CONFIG };
  for (const k of Object.keys(DEFAULT_CONFIG)) if (typeof raw[k] === 'string' && raw[k].trim()) cfg[k] = raw[k];
  cfg.agents = Array.isArray(raw.agents) ? raw.agents.filter((a) => a && typeof a === 'object').map(cleanAgent) : [];
  const sp = sessionProblems(raw.sessions);
  if (sp.length) throw new BuildError(sp.map((m) => `site.config.json: ${m}`));
  cfg.sessions = cleanSessions(raw.sessions);
  return cfg;
}

const ROLES = ['orchestrator', 'subagent'];
const cleanAgent = (a) => ({ model: String(a.model ?? ''), role: String(a.role ?? ''), did: String(a.did ?? '') });

/** Problems with an agents array, as messages (empty when valid for a published entry). */
export function agentProblems(agents) {
  if (!Array.isArray(agents)) return ['"agents" must be an array'];
  const out = [];
  if (agents.length < 1) out.push('published projects need at least one entry in "agents"');
  agents.forEach((a, i) => {
    if (!a || typeof a !== 'object') { out.push(`agents[${i}] must be an object`); return; }
    if (typeof a.model !== 'string' || !a.model.trim()) out.push(`agents[${i}].model must be a non-empty string`);
    if (!ROLES.includes(a.role)) out.push(`agents[${i}].role must be "orchestrator" or "subagent"`);
    if (typeof a.did !== 'string' || !a.did.trim()) out.push(`agents[${i}].did must be a non-empty string`);
  });
  const orch = agents.filter((a) => a && a.role === 'orchestrator').length;
  if (agents.length && orch !== 1) out.push(`exactly one agent must be the orchestrator (found ${orch})`);
  return out;
}

// ---------- sessions (build time) ----------

const UTC_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/;
const isUtc = (v) => typeof v === 'string' && UTC_RE.test(v) && !Number.isNaN(Date.parse(v));

/** Problems with an optional sessions array, as messages. */
export function sessionProblems(sessions) {
  if (sessions === undefined) return [];
  if (!Array.isArray(sessions)) return ['"sessions" must be an array'];
  const out = [];
  sessions.forEach((s, i) => {
    if (!s || typeof s !== 'object') { out.push(`sessions[${i}] must be an object`); return; }
    if (!Number.isInteger(s.prompt) || s.prompt < 1) out.push(`sessions[${i}].prompt must be an integer >= 1`);
    if (!isUtc(s.startedAt)) out.push(`sessions[${i}].startedAt must be a UTC ISO string ending in "Z"`);
    if (s.finishedAt !== null && !isUtc(s.finishedAt)) out.push(`sessions[${i}].finishedAt must be null or a UTC ISO string ending in "Z"`);
    else if (isUtc(s.startedAt) && s.finishedAt !== null && Date.parse(s.finishedAt) < Date.parse(s.startedAt)) out.push(`sessions[${i}] finishes before it starts`);
  });
  return out;
}

export const cleanSessions = (sessions) => (Array.isArray(sessions)
  ? sessions.filter((s) => s && typeof s === 'object').map((s) => ({ prompt: s.prompt, startedAt: s.startedAt, finishedAt: s.finishedAt ?? null }))
  : []);

/** Seconds covered by the union of the closed [startedAt, finishedAt] intervals; null when there are none. */
export function buildSeconds(sessions) {
  const iv = (Array.isArray(sessions) ? sessions : [])
    .filter((s) => s && isUtc(s.startedAt) && isUtc(s.finishedAt))
    .map((s) => [Date.parse(s.startedAt), Date.parse(s.finishedAt)])
    .filter(([a, b]) => b >= a)
    .sort((x, y) => x[0] - y[0]);
  if (!iv.length) return null;
  let total = 0;
  let [cs, ce] = iv[0];
  for (const [a, b] of iv.slice(1)) {
    if (a <= ce) ce = Math.max(ce, b);
    else { total += ce - cs; [cs, ce] = [a, b]; }
  }
  total += ce - cs;
  return Math.round(total / 1000);
}

/** "42s", "14 min", "1 h 05 min". */
export function formatDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '';
  if (seconds < 60) return `${Math.round(seconds)}s`;
  const m = Math.round(seconds / 60);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`;
}

/** Per-prompt label for the detail page: "13 min", "in progress" or '' (no data). */
export function promptTime(sessions, n) {
  const mine = (Array.isArray(sessions) ? sessions : []).filter((s) => s && s.prompt === n);
  if (!mine.length) return '';
  const secs = buildSeconds(mine);
  if (secs !== null) return formatDuration(secs);
  return mine.some((s) => s.finishedAt === null) ? 'in progress' : '';
}

const displayModel = (e) => e.agents?.find((a) => a.role === 'orchestrator')?.model || e.model || '';

/**
 * Follow-up prompts for a folder: <dir>/prompts/2.md, 3.md, ... in numeric order.
 * Returns [{ n, text }]. Empty files are skipped.
 */
export function readFollowUps(dir) {
  const pdir = path.join(dir, 'prompts');
  if (!fs.existsSync(pdir)) return [];
  return fs.readdirSync(pdir)
    .map((f) => /^(\d+)\.md$/.exec(f))
    .filter((m) => m && Number(m[1]) >= 2)
    .map((m) => ({ n: Number(m[1]), file: m[0] }))
    .sort((a, b) => a.n - b.n)
    .map(({ n, file }) => ({ n, text: lf(fs.readFileSync(path.join(pdir, file), 'utf8')) }))
    .filter((x) => x.text.trim());
}

/** Load + validate projects/*. Returns { projects, errors }. */
export function loadProjects(root) {
  const dir = path.join(root, 'projects');
  const errors = [];
  const projects = [];
  if (!fs.existsSync(dir)) return { projects, errors };
  const names = fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith('.')).map((d) => d.name).sort();
  for (const name of names) {
    const rel = `projects/${name}`;
    const pj = path.join(dir, name, 'project.json');
    if (!fs.existsSync(pj)) { errors.push(`${rel}: missing project.json`); continue; }
    let p;
    try { p = JSON.parse(fs.readFileSync(pj, 'utf8')); } catch (e) { errors.push(`${rel}/project.json: invalid JSON (${e.message})`); continue; }
    if (!p || typeof p !== 'object' || Array.isArray(p)) { errors.push(`${rel}/project.json: must be a JSON object`); continue; }
    const err = (m) => errors.push(`${rel}/project.json: ${m}`);
    const before = errors.length;
    if (p.slug !== name) err(`"slug" must equal the folder name "${name}"`);
    if (typeof p.slug === 'string' && !SLUG_RE.test(p.slug)) err('"slug" must be kebab-case');
    if (p.slug === ROOT_SLUG) err(`"slug" ${ROOT_SLUG} is reserved for the gallery`);
    if (!Number.isInteger(p.number) || p.number < 1) err('"number" must be an integer >= 1');
    if (typeof p.title !== 'string' || !p.title.trim()) err('"title" must be a non-empty string');
    if (typeof p.summary !== 'string') err('"summary" must be a string');
    if (typeof p.date !== 'string' || !DATE_RE.test(p.date) || Number.isNaN(Date.parse(p.date))) err('"date" must be YYYY-MM-DD');
    if (p.model !== undefined && typeof p.model !== 'string') err('"model" must be a string');
    if (p.agents !== undefined && !Array.isArray(p.agents)) err('"agents" must be an array');
    for (const m of sessionProblems(p.sessions)) err(m);
    if (p.status === 'published') for (const m of agentProblems(p.agents ?? [])) err(m);
    if (!Array.isArray(p.tags) || p.tags.some((t) => typeof t !== 'string')) err('"tags" must be an array of strings');
    if (p.entry !== null && typeof p.entry !== 'string') err('"entry" must be a file name or null');
    if (!['draft', 'published'].includes(p.status)) err('"status" must be "draft" or "published"');
    if (typeof p.entry === 'string') {
      const norm = path.posix.normalize(p.entry);
      if (!p.entry || p.entry.startsWith('/') || p.entry.includes('\\') || norm.startsWith('..')) err('"entry" must be a relative path inside the project folder');
      else if (p.status === 'published' && !fs.existsSync(path.join(dir, name, ...norm.split('/')))) err(`"entry" file "${p.entry}" does not exist`);
    }
    const pf = path.join(dir, name, 'PROMPT.md');
    let prompt = '';
    if (!fs.existsSync(pf)) errors.push(`${rel}: missing PROMPT.md`);
    else prompt = lf(fs.readFileSync(pf, 'utf8'));
    if (p.status === 'published') {
      if (!prompt.trim()) errors.push(`${rel}/PROMPT.md: published projects need a non-empty prompt`);
      if (typeof p.summary === 'string' && !p.summary.trim()) err('published projects need a "summary"');
      if (!Array.isArray(p.sessions) || !p.sessions.some((s) => s && s.startedAt)) {
        err('published projects need "sessions" with at least one started session (npm run timer -- start <slug>)');
      }
    }
    if (errors.length === before && fs.existsSync(pf)) {
      const prompts = [prompt, ...readFollowUps(path.join(dir, name)).map((x) => x.text)];
      projects.push({ ...p, model: p.model ?? '', agents: Array.isArray(p.agents) ? p.agents.filter((a) => a && typeof a === 'object').map(cleanAgent) : [], prompts, sessions: cleanSessions(p.sessions), tags: p.tags.slice() });
    }
  }
  const seenSlug = new Map();
  const seenNum = new Map();
  for (const p of projects) {
    if (seenNum.has(p.number)) errors.push(`duplicate number ${p.number}: "${seenNum.get(p.number)}" and "${p.slug}"`);
    else seenNum.set(p.number, p.slug);
    if (seenSlug.has(p.slug)) errors.push(`duplicate slug "${p.slug}"`);
    else seenSlug.set(p.slug, true);
  }
  return { projects, errors };
}

// ---------- templates ----------

function excerpt(text, max = 160) {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max);
  const sp = cut.lastIndexOf(' ');
  return (sp > max * 0.6 ? cut.slice(0, sp) : cut).replace(/[\s,;:.\-]+$/, '') + '…';
}

const FONTS = 'https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const longDate = (d) => { const [y, m, day] = d.split('-').map(Number); return `${MONTHS[m - 1]} ${day}, ${y}`; };
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

/** Compact build time for cards: "42s", "24m", "3h 55m". */
export function compactDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '';
  if (seconds < 60) return `${Math.round(seconds)}s`;
  const m = Math.round(seconds / 60);
  if (m < 60) return `${m}m`;
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
}

/** Distinct models of the agents that are not the orchestrator, in order. */
export const otherModels = (e) => [...new Set((e.agents ?? []).filter((a) => a.role !== 'orchestrator').map((a) => a.model).filter(Boolean))];

// Inline line icons (24x24 grid, 1.6 stroke, currentColor).
const ICONS = {
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  robot: '<rect x="4" y="8" width="16" height="11" rx="3"/><path d="M12 8V5"/><circle cx="12" cy="4" r="1"/><circle cx="9" cy="13" r="1.1"/><circle cx="15" cy="13" r="1.1"/><path d="M2 12.5v2M22 12.5v2"/>',
  people: '<circle cx="9" cy="8.5" r="3"/><path d="M3 19.5c0-3.2 2.7-5.5 6-5.5s6 2.3 6 5.5"/><circle cx="17" cy="9.5" r="2.3"/><path d="M16.5 14.2c2.7.2 4.5 2.2 4.5 5"/>',
  calendar: '<rect x="4" y="5.5" width="16" height="14.5" rx="2.5"/><path d="M4 10.5h16M8.5 3.5v4M15.5 3.5v4"/>',
  arrow: '<path d="M7 17 17 7M8.5 7H17v8.5"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2.5"/><path d="M15 9V6.5A2.5 2.5 0 0 0 12.5 4h-6A2.5 2.5 0 0 0 4 6.5v6A2.5 2.5 0 0 0 6.5 15H9"/>',
};
const icon = (name, cls = 'ic') => `<svg class="${cls}" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${ICONS[name]}</svg>`;

/** The stats rows: build time, orchestrator, other agents (and, on the detail page, the date). */
function statRows(e, { detail = false } = {}) {
  const secs = buildSeconds(e.sessions);
  const orch = displayModel(e);
  const others = otherModels(e);
  const otherCount = (e.agents ?? []).filter((a) => a.role !== 'orchestrator').length;
  const rows = [];
  if (secs !== null) {
    rows.push(`<li>${icon('clock')}<span>${detail ? `Built in ${formatDuration(secs)}` : `<span class="vh">Build time: </span>${compactDuration(secs)}`}</span></li>`);
  }
  if (orch) {
    const m = /^(Claude\s+)(.*)$/i.exec(orch);
    const text = detail || !m ? esc(orch) : `<span class="cl">${esc(m[1])}</span>${esc(m[2])}`;
    rows.push(`<li title="Orchestrator">${icon('robot')}<span><span class="vh">Orchestrator: </span>${text}</span></li>`);
  }
  if (others.length) {
    const body = detail ? esc(others.join(', ')) : `<span class="full">${esc(others.join(', '))}</span><span class="short">+${otherCount}</span>`;
    rows.push(`<li>${icon('people')}<span><span class="vh">Other agents: </span>${body}</span></li>`);
  }
  return rows;
}

function topbar(current) {
  const cur = (k) => (current === k ? ' aria-current="page"' : '');
  return `<header class="bar">
  <div class="box bar__in">
    <a class="brand" href="/">oneshotted.org</a>
    <nav aria-label="Primary"><a href="/"${cur('projects')}>Projects</a><a href="/p/${ROOT_SLUG}/"${cur('about')}>About</a></nav>
  </div>
</header>
`;
}

function head({ title, description, path: urlPath, image, current = 'projects' }) {
  const url = SITE_URL + urlPath;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta name="color-scheme" content="dark">
<meta name="theme-color" content="#0e0e0f">
<link rel="canonical" href="${esc(url)}">
<meta property="og:site_name" content="One Shotted Org">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(url)}">
${image ? `<meta property="og:image" content="${esc(SITE_URL + image)}">\n<meta name="twitter:card" content="summary_large_image">\n<meta name="twitter:image" content="${esc(SITE_URL + image)}">` : '<meta name="twitter:card" content="summary">'}
<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="${FONTS}">
<link rel="stylesheet" href="/assets/site.css">
<script>document.documentElement.classList.add('js')</script>
<script src="/assets/site.js" defer></script>
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
${topbar(current)}`;
}

function footer(cfg) {
  return `<footer class="foot">
  <div class="box foot__in">
    <p>oneshotted.org</p>
    <p>${esc(cfg.footer.replace(/\.$/, ''))} <span aria-hidden="true">&middot;</span> <a href="${REPO_URL}">Source</a></p>
  </div>
</footer>
</body>
</html>
`;
}

function card(e) {
  const stats = statRows(e);
  const thumb = e.screenshot
    ? `<img src="${esc(e.screenshot)}" width="1280" height="800" alt="Screenshot of ${esc(e.title)}" loading="lazy" decoding="async" style="view-transition-name:shot-${esc(e.slug)}">`
    : '';
  return `<li class="cardli" data-reveal>
  <a class="card" href="${e.pageUrl}">
    <span class="card__thumb">${thumb}</span>
    <span class="card__body">
      <span class="card__title"><span class="u" style="view-transition-name:title-${esc(e.slug)}">${esc(e.title)}</span></span>
      ${e.summary ? `<span class="card__sum">${esc(e.summary)}</span>` : ''}
    </span>
    ${stats.length ? `<ul class="stats card__stats">${stats.join('')}</ul>` : ''}
  </a>
</li>`;
}

function renderHome(cfg, list, site) {
  const body = list.length === 0
    ? '<p class="empty">Nothing here yet.</p>\n'
    : `<ol class="cards">\n${list.map(card).join('\n')}\n</ol>\n`;
  const total = list.reduce((s, e) => s + (buildSeconds(e.sessions) ?? 0), 0);
  const stats = list.length === 0 ? '' : `<p class="hero__stats">${[
    plural(list.length, 'project'),
    total > 0 ? `${formatDuration(total)} of build time` : '',
  ].filter(Boolean).join(' &middot; ')}</p>`;
  return head({ title: cfg.title, description: `${cfg.tagline} ${cfg.intro}`, path: '/', image: site.screenshot })
    + `<main id="main" class="box">
<section class="hero">
  <h1>Every project below was built by <strong>AI</strong> from a single prompt.</h1>
  ${stats}
</section>
<section aria-label="Projects">
${body}</section>
</main>
` + footer(cfg);
}

function promptBlock(text, i, total, sessions) {
  const shown = text.startsWith('\n') ? '\n' + text : text;
  const label = total > 1 ? `Prompt ${i + 1}` : 'Prompt';
  const time = total > 1 ? promptTime(sessions, i + 1) : '';
  const tag = total > 1 ? 'h3' : 'h2';
  return `<div class="prompt" data-reveal>
  <div class="prompt__head">
    <${tag} class="prompt__label">${label}${time ? ` <span class="prompt__time">&middot; ${time}</span>` : ''}</${tag}>
    <span data-copy-slot></span>
  </div>
  <pre class="prompt__text" data-prompt tabindex="0" aria-label="${label}">${esc(shown)}</pre>
</div>`;
}

function builtBy(e) {
  if (!e.agents.length) return '';
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  return `<section class="sec" aria-labelledby="agents-h">
  <h2 id="agents-h" class="label">Built by</h2>
  <ul class="agents__list">
${e.agents.map((a) => `    <li><div class="agents__head"><span class="agents__model">${esc(a.model)}</span><span class="agents__role">${esc(cap(a.role))}</span></div><p class="agents__did">${esc(a.did)}</p></li>`).join('\n')}
  </ul>
</section>
`;
}

function renderDetail(cfg, e, { isSite = false } = {}) {
  const total = e.prompts.length;
  const blocks = e.prompts.map((t, i) => promptBlock(t, i, total, e.sessions)).join('\n');
  const rows = [
    ...statRows(e, { detail: true }),
    `<li>${icon('calendar')}<span><time datetime="${esc(e.date)}">${esc(longDate(e.date))}</time> &middot; ${plural(total, 'prompt')}</span></li>`,
  ];
  const open = !isSite && e.entryUrl ? `<a class="btn btn--solid" href="${esc(e.entryUrl)}">Open the build ${icon('arrow', 'ic ic--sm')}</a>` : '';
  return head({ title: `${e.title} — ${cfg.title}`, description: e.summary || excerpt(e.prompts[0], 160), path: e.pageUrl, image: e.screenshot, current: isSite ? 'about' : 'projects' })
    + `<main id="main" class="box">
<p class="crumb"><a class="back" href="/">&larr; ${isSite ? 'Home' : 'All projects'}</a></p>
<article class="detail">
  <header class="detail__head">
    <h1 style="view-transition-name:title-${esc(e.slug)}">${esc(e.title)}</h1>
    ${e.summary ? `<p class="lede">${esc(e.summary)}</p>` : ''}
    <ul class="stats stats--row meta">${rows.join('')}</ul>
    <p class="links">${open}<a class="btn btn--line" href="${esc(e.sourceUrl)}">Source ${icon('arrow', 'ic ic--sm')}</a></p>
  </header>
  ${e.screenshot ? `<img class="shot" style="view-transition-name:shot-${esc(e.slug)}" src="${esc(e.screenshot)}" width="1280" height="800" alt="Screenshot of ${esc(e.title)}" decoding="async">` : ''}
  <section class="sec prompts" aria-label="${total > 1 ? 'Prompts' : 'Prompt'}">
${total > 1 ? '    <h2 class="label">Prompts</h2>\n' : ''}${blocks}
  </section>
  ${builtBy(e)}
</article>
</main>
` + footer(cfg);
}

function render404(cfg) {
  return head({ title: `Not found — ${cfg.title}`, description: 'That page is not here.', path: '/404.html' })
    + `<main id="main" class="box">
<section class="hero">
  <h1>Page not found</h1>
</section>
<p><a class="btn btn--line" href="/">Back to the index</a></p>
</main>
` + footer(cfg);
}

/** Recursive copy that leaves an identical file alone (a dev server may hold it open on Windows). */
function copyTree(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const d of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, d.name);
    const t = path.join(dst, d.name);
    if (d.isDirectory()) { copyTree(s, t); continue; }
    const data = fs.readFileSync(s);
    if (fs.existsSync(t) && fs.statSync(t).size === data.length && data.equals(fs.readFileSync(t))) continue;
    try { fs.writeFileSync(t, data); } catch (e) {
      if (!/^(EPERM|EBUSY|EIO)$/.test(e.code)) throw e;
      console.warn(`warning: could not overwrite locked file ${path.relative(dst, t)}; keeping the old copy`);
    }
  }
}

// ---------- build ----------

/**
 * root: folder holding PROMPT.md, prompts/, site.config.json, projects/
 * srcDir: folder holding assets/ (defaults to this repo's src)
 * out: output folder (defaults to <root>/_site)
 */
export function build({ root = REPO, srcDir = path.join(REPO, 'src'), out = path.join(root, '_site'), includeDrafts = false, quiet = false } = {}) {
  const errors = [];
  const cfg = readConfig(root);
  const rootPromptFile = path.join(root, 'PROMPT.md');
  let rootPrompt = '';
  if (!fs.existsSync(rootPromptFile)) errors.push('PROMPT.md: missing at repository root');
  else rootPrompt = lf(fs.readFileSync(rootPromptFile, 'utf8'));
  const { projects, errors: pe } = loadProjects(root);
  errors.push(...pe);
  if (errors.length) throw new BuildError(errors);

  const visible = projects.filter((p) => includeDrafts || p.status === 'published');
  const homeShot = fs.existsSync(path.join(srcDir, 'assets', 'screenshot-home.png')) ? '/assets/screenshot-home.png' : null;

  const toEntry = (p) => {
    const hasShot = fs.existsSync(path.join(root, 'projects', p.slug, 'screenshot.png'));
    const entryRel = p.entry === null ? null : path.posix.normalize(p.entry);
    const buildUrl = entryRel === null ? null : `/projects/${p.slug}/${entryRel === 'index.html' ? '' : entryRel}`;
    return {
      ...p,
      pageUrl: `/p/${p.slug}/`,
      entryUrl: buildUrl,
      buildUrl,
      sourceUrl: `${REPO_URL}/tree/main/projects/${p.slug}`,
      screenshot: hasShot ? `/projects/${p.slug}/screenshot.png` : null,
    };
  };
  const list = visible.map(toEntry).sort((a, b) => b.number - a.number);
  const site = {
    slug: ROOT_SLUG, number: 0, title: 'About this site', summary: cfg.about, date: cfg.date, model: cfg.model, agents: cfg.agents, sessions: cfg.sessions,
    tags: ['gallery', 'meta'], entry: '/', status: 'published', prompts: [rootPrompt, ...readFollowUps(root).map((x) => x.text)],
    pageUrl: `/p/${ROOT_SLUG}/`, entryUrl: '/', buildUrl: '/', sourceUrl: REPO_URL, screenshot: homeShot,
  };

  // A running dev server can hold a file open on Windows; fall back to overwriting in place.
  try { fs.rmSync(out, { recursive: true, force: true }); } catch (e) { if (!/^(EPERM|EBUSY|ENOTEMPTY)$/.test(e.code)) throw e; }
  fs.mkdirSync(out, { recursive: true });
  const write = (rel, data) => {
    const f = path.join(out, ...rel.split('/'));
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, data);
  };

  write('index.html', renderHome(cfg, list, site));
  for (const e of list) write(`p/${e.slug}/index.html`, renderDetail(cfg, e));
  write(`p/${ROOT_SLUG}/index.html`, renderDetail(cfg, site, { isSite: true }));
  write('404.html', render404(cfg));
  write('.nojekyll', '');
  write('CNAME', 'oneshotted.org\n');
  if (fs.existsSync(path.join(srcDir, 'assets'))) copyTree(path.join(srcDir, 'assets'), path.join(out, 'assets'));
  // Only projects/<slug>/ is copied; the repo-root prompts/ folder never goes into the site.
  for (const p of visible) copyTree(path.join(root, 'projects', p.slug), path.join(out, 'projects', p.slug));

  const toManifest = (e) => ({
    slug: e.slug, number: e.number, title: e.title, summary: e.summary, date: e.date, model: e.model,
    tags: e.tags, entry: e.slug === ROOT_SLUG ? '/' : e.entry, status: e.status,
    agents: e.agents, prompts: e.prompts, promptCount: e.prompts.length,
    sessions: e.sessions, buildSeconds: buildSeconds(e.sessions),
    page: e.pageUrl, build: e.entryUrl, source: e.sourceUrl, screenshot: e.screenshot,
  });
  const manifest = {
    title: cfg.title,
    tagline: cfg.tagline,
    url: SITE_URL,
    count: list.length,
    site: toManifest(site),
    projects: list.map(toManifest),
  };
  write('projects.json', JSON.stringify(manifest, null, 2) + '\n');
  if (!quiet) console.log(`Built ${list.length} project${list.length === 1 ? '' : 's'} + about page into _site/`);
  return manifest;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    build({});
  } catch (e) {
    console.error(e instanceof BuildError ? e.message : `Build failed: ${e.message}`);
    process.exit(1);
  }
}
