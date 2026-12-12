import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO = path.resolve(HERE, '..');
export const REPO_URL = 'https://github.com/oneshottedorg/oneshottedorg.github.io';
export const SITE_URL = 'https://oneshottedorg.github.io';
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

function head({ title, description, path: urlPath, image, withScript }) {
  const url = SITE_URL + urlPath;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta name="color-scheme" content="light dark">
<meta property="og:site_name" content="One Shotted Org">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(url)}">
${image ? `<meta property="og:image" content="${esc(SITE_URL + image)}">\n<meta name="twitter:card" content="summary_large_image">\n<meta name="twitter:image" content="${esc(SITE_URL + image)}">` : '<meta name="twitter:card" content="summary">'}
<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/assets/site.css">
${withScript ? '<script src="/assets/site.js" defer></script>\n' : ''}</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<div class="page">
`;
}

function footer(cfg) {
  return `<footer class="foot">
  <p>${esc(cfg.footer)} <a href="${REPO_URL}">Source on GitHub</a></p>
</footer>
</div>
</body>
</html>
`;
}

const TAG = '<span class="tag">orchestrator</span>';

/** Orchestrator model, tagged when the roles are known. */
function modelHtml(e) {
  const m = displayModel(e);
  if (!m) return '';
  return e.agents?.some((a) => a.role === 'orchestrator') ? `${esc(m)} ${TAG}` : esc(m);
}

/** "Also used: ..." line for the distinct non-orchestrator models, or ''. */
function alsoUsed(e) {
  const main = displayModel(e);
  const models = [...new Set((e.agents ?? []).filter((a) => a.role !== 'orchestrator').map((a) => a.model).filter((m) => m && m !== main))];
  return models.length ? `<p class="meta meta--also">Also used: ${models.map(esc).join(' &middot; ')}</p>` : '';
}

function builtIn(e) {
  const secs = buildSeconds(e.sessions);
  return secs === null ? "" : `<span class="nowrap">Built in ${formatDuration(secs)}</span>`;
}

function meta(e, { withTags = false, isSite = false } = {}) {
  const parts = isSite ? [] : [`<span class="num">#${pad(e.number)}</span>`];
  parts.push(`<time datetime="${esc(e.date)}">${esc(e.date)}</time>`);
  if (modelHtml(e)) parts.push(modelHtml(e));
  if (builtIn(e)) parts.push(builtIn(e));
  if (withTags && e.tags.length) parts.push(e.tags.map(esc).join(', '));
  return `<p class="meta">${parts.join(' &middot; ')}</p>${alsoUsed(e)}`;
}

function item(e) {
  const more = e.prompts.length - 1;
  const thumb = e.screenshot
    ? `<img src="${esc(e.screenshot)}" width="1280" height="800" alt="Screenshot of ${esc(e.title)}" loading="lazy" decoding="async">`
    : '';
  return `<li class="item">
  <div class="item__thumb">${thumb}</div>
  <div class="item__body">
    <h2 class="item__title"><a href="${e.pageUrl}">${esc(e.title)}</a></h2>
    ${meta(e)}
    ${e.summary ? `<p class="item__summary">${esc(e.summary)}</p>` : ''}
    <p class="item__prompt">${esc(excerpt(e.prompts[0]))}${more > 0 ? ` <span class="more">+${more} more prompt${more === 1 ? '' : 's'}</span>` : ''}</p>
  </div>
</li>`;
}

function aboutSection(site) {
  const n = site.prompts.length;
  const built = builtIn(site);
  return `<section class="about" aria-labelledby="about-h">
  <h2 id="about-h">About this site</h2>
  <p>This site is not a one-prompt project. An AI orchestrator builds and updates it over many prompts, all published in full. ${n} prompt${n === 1 ? '' : 's'} so far.</p>
  <p class="meta about__meta">${[modelHtml(site), built].filter(Boolean).join(' &middot; ')}</p>
  ${alsoUsed(site)}
  <p><a class="about__link" href="${site.pageUrl}">See every prompt &rarr;</a></p>
</section>
`;
}

function renderHome(cfg, list, site) {
  const body = list.length === 0
    ? '<p class="empty">Nothing here yet.</p>\n'
    : `<ol class="items">\n${list.map(item).join('\n')}\n</ol>\n`;
  return head({ title: cfg.title, description: `${cfg.tagline} ${cfg.intro}`, path: '/', image: site.screenshot })
    + `<main id="main">
<header class="intro">
  <h1>${esc(cfg.title)}</h1>
  <p class="intro__tag">${esc(cfg.tagline)}</p>
  <p>${esc(cfg.intro)}</p>
</header>
${body}${aboutSection(site)}</main>
` + footer(cfg);
}

function promptBlock(text, i, total, sessions) {
  const shown = text.startsWith('\n') ? '\n' + text : text;
  const label = total > 1 ? `Prompt ${i + 1}` : 'Prompt';
  const tag = total > 1 ? 'h3' : 'h2';
  return `<div class="prompt">
  <div class="prompt__head">
    ${total > 1 ? `<${tag} class="prompt__label">${label}${promptTime(sessions, i + 1) ? ` <span class="prompt__time">&middot; ${promptTime(sessions, i + 1)}</span>` : ''}</${tag}>` : '<span></span>'}
    <span data-copy-slot></span>
  </div>
  <pre class="prompt__text" data-prompt tabindex="0" aria-label="${label}">${esc(shown)}</pre>
</div>`;
}

function builtBy(e) {
  if (!e.agents.length) return '';
  return `<section class="agents" aria-labelledby="agents-h">
    <h2 id="agents-h">Built by</h2>
    <ul class="agents__list">
${e.agents.map((a) => `      <li><span class="agents__model">${esc(a.model)}</span> &mdash; <span class="agents__role">${esc(a.role)}</span> &mdash; <span class="agents__did">${esc(a.did)}</span></li>`).join('\n')}
    </ul>
  </section>`;
}

function renderDetail(cfg, e, { isSite = false } = {}) {
  const open = !isSite && e.entryUrl ? `<a class="btn btn--primary" href="${esc(e.entryUrl)}">Open the build</a>` : '';
  const total = e.prompts.length;
  const blocks = e.prompts.map((t, i) => promptBlock(t, i, total, e.sessions)).join('\n');
  const heading = total > 1 ? '<h2 id="prompts-h">Prompts</h2>' : '<h2 id="prompts-h" class="visually-hidden">Prompt</h2>';
  const metaLine = meta(e, { withTags: !isSite, isSite });
  return head({ title: `${e.title} — ${cfg.title}`, description: e.summary || excerpt(e.prompts[0], 160), path: e.pageUrl, image: e.screenshot, withScript: true })
    + `<main id="main">
<p class="crumb"><a class="back" href="/">&larr; ${isSite ? 'Home' : 'All projects'}</a></p>
<article class="detail">
  <h1>${esc(e.title)}</h1>
  ${metaLine}
  <p class="actions">
    ${open}
    <a class="btn" href="${esc(e.sourceUrl)}">Source on GitHub</a>
  </p>
  ${e.summary ? `<p class="detail__summary">${esc(e.summary)}</p>` : ''}
  ${builtBy(e)}
  ${e.screenshot ? `<img class="shot" src="${esc(e.screenshot)}" width="1280" height="800" alt="Screenshot of ${esc(e.title)}" decoding="async">` : ''}
  <section class="prompts" aria-labelledby="prompts-h">
    ${heading}
${blocks}
  </section>
</article>
</main>
` + footer(cfg);
}

function render404(cfg) {
  return head({ title: `Not found — ${cfg.title}`, description: 'That page is not here.', path: '/404.html' })
    + `<main id="main">
<header class="intro">
  <h1>Page not found</h1>
  <p><a class="btn btn--primary" href="/">Back to the index</a></p>
</header>
</main>
` + footer(cfg);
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

  fs.rmSync(out, { recursive: true, force: true });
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
  if (fs.existsSync(path.join(srcDir, 'assets'))) fs.cpSync(path.join(srcDir, 'assets'), path.join(out, 'assets'), { recursive: true });
  // Only projects/<slug>/ is copied; the repo-root prompts/ folder never goes into the site.
  for (const p of visible) fs.cpSync(path.join(root, 'projects', p.slug), path.join(out, 'projects', p.slug), { recursive: true });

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
