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
  intro: 'A public archive of projects an AI built from one prompt. Each entry shows the prompt exactly as it was written, and what came back.',
  about: 'Nothing here is edited after the fact. The prompt is the whole brief; the build is whatever the AI made of it.',
  footer: 'Prompts verbatim. Builds unedited.',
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
  if (!fs.existsSync(file)) return { ...DEFAULT_CONFIG };
  let raw;
  try { raw = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { throw new BuildError([`site.config.json: invalid JSON (${e.message})`]); }
  const cfg = { ...DEFAULT_CONFIG };
  for (const k of Object.keys(DEFAULT_CONFIG)) if (typeof raw[k] === 'string' && raw[k].trim()) cfg[k] = raw[k];
  return cfg;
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
    if (typeof p.model !== 'string') err('"model" must be a string');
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
      if (typeof p.model === 'string' && !p.model.trim()) err('published projects need a "model"');
    }
    if (errors.length === before && fs.existsSync(pf)) projects.push({ ...p, prompt, tags: p.tags.slice() });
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

const FONTS = 'https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&family=JetBrains+Mono:wght@400;600&display=swap';

function excerpt(text, max = 220) {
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
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="${FONTS}">
<link rel="stylesheet" href="/assets/site.css">
${withScript ? '<script src="/assets/site.js" defer></script>\n' : ''}</head>
<body>
<a class="skip" href="#main">Skip to content</a>
`;
}

function topbar(cfg, { back } = {}) {
  return `<header class="topbar">
  <div class="wrap topbar__in">
    ${back ? '<a class="back" href="/">&larr; Index</a>' : '<a class="brand" href="/">oneshottedorg</a>'}
    <nav aria-label="Site"><a href="${REPO_URL}">Source on GitHub</a></nav>
  </div>
</header>
`;
}

function footer(cfg, { about } = {}) {
  return `<footer class="foot">
  <div class="wrap foot__in">
    ${about ? `<p class="foot__about">${esc(cfg.about)}</p>` : ''}
    <p class="foot__line">${esc(cfg.footer)} &middot; <a href="${REPO_URL}">oneshottedorg</a></p>
  </div>
</footer>
</body>
</html>
`;
}

function thumb(e, cls = 'thumb') {
  if (e.screenshot) {
    return `<img class="${cls}__img" src="${esc(e.screenshot)}" width="1280" height="800" alt="Screenshot of ${esc(e.title)}" loading="lazy" decoding="async">`;
  }
  return `<div class="${cls}__none" aria-hidden="true"><span>No preview yet</span></div>`;
}

function tagList(tags) {
  return tags.length ? `<ul class="tags">${tags.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : '';
}

function row(e) {
  return `<li class="entry">
  <p class="num">${pad(e.number)}</p>
  <div class="entry__body">
    <h3 class="entry__title"><a href="${e.pageUrl}">${esc(e.title)}</a></h3>
    <p class="meta"><time datetime="${esc(e.date)}">${esc(e.date)}</time>${e.model ? ` &middot; ${esc(e.model)}` : ''}</p>
    <blockquote class="pull"><p>&ldquo;${esc(excerpt(e.prompt))}&rdquo;</p></blockquote>
    ${tagList(e.tags)}
  </div>
  <div class="thumb">${thumb(e)}</div>
</li>`;
}

function renderHome(cfg, entries, published) {
  const n = published.length;
  const meta = n === 0 ? 'No projects yet' : `${n} project${n === 1 ? '' : 's'}`;
  const pending = n === 0
    ? `<li class="entry entry--pending">
  <p class="num">${pad(1)}</p>
  <div class="entry__body"><p class="pending">More soon &mdash; each one is a single prompt.</p></div>
  <div class="thumb"><div class="thumb__none" aria-hidden="true"><span>Reserved</span></div></div>
</li>` : '';
  return head({ title: cfg.title, description: `${cfg.tagline} ${cfg.intro}`, path: '/', image: entries.find((e) => e.screenshot && e.number === 0)?.screenshot })
    + topbar(cfg)
    + `<main id="main">
<section class="masthead">
  <div class="wrap">
    <h1 class="masthead__title">${esc(cfg.title)}</h1>
    <div class="masthead__sub">
      <p class="masthead__tag">${esc(cfg.tagline)}</p>
      <p class="masthead__meta">${meta} &middot; 1 prompt each</p>
    </div>
    <p class="masthead__intro">${esc(cfg.intro)}</p>
  </div>
</section>
<section class="index" aria-labelledby="index-h">
  <div class="wrap">
    <h2 id="index-h" class="visually-hidden">Index of projects</h2>
    <div class="index__head" aria-hidden="true"><span>No.</span><span>Entry &amp; prompt</span><span>Build</span></div>
    <ol class="entries">
${pending}
${entries.map(row).join('\n')}
    </ol>
  </div>
</section>
</main>
` + footer(cfg, { about: true });
}

function renderDetail(cfg, e) {
  const prompt = e.prompt.startsWith('\n') ? '\n' + e.prompt : e.prompt;
  const open = e.entryUrl ? `<a class="btn btn--primary" href="${esc(e.entryUrl)}">Open the build</a>` : '';
  return head({ title: `${pad(e.number)} ${e.title} — ${cfg.title}`, description: e.summary || excerpt(e.prompt, 160), path: e.pageUrl, image: e.screenshot, withScript: true })
    + topbar(cfg, { back: true })
    + `<main id="main">
<article class="detail">
  <div class="wrap">
    <header class="detail__head">
      <p class="num num--lg">${pad(e.number)}</p>
      <h1 class="detail__title">${esc(e.title)}</h1>
    </header>
    <dl class="strip">
      <div><dt>Date</dt><dd><time datetime="${esc(e.date)}">${esc(e.date)}</time></dd></div>
      <div><dt>Model</dt><dd>${esc(e.model || 'Unknown')}</dd></div>
      <div><dt>Tags</dt><dd>${e.tags.length ? e.tags.map(esc).join(', ') : 'None'}</dd></div>
    </dl>
    <p class="actions">
      ${open}
      <a class="btn" href="${esc(e.sourceUrl)}">View source</a>
    </p>
    ${e.summary ? `<p class="detail__summary">${esc(e.summary)}</p>` : ''}
    <section class="prompt" aria-labelledby="prompt-h">
      <div class="prompt__head">
        <h2 id="prompt-h">The prompt</h2>
        <span data-copy-slot></span>
      </div>
      <pre class="prompt__text" data-prompt tabindex="0">${esc(prompt)}</pre>
    </section>
    <figure class="shot">
      ${e.screenshot ? `<img src="${esc(e.screenshot)}" width="1280" height="800" alt="Screenshot of ${esc(e.title)}" decoding="async">` : '<div class="shot__none" aria-hidden="true"><span>No screenshot yet</span></div>'}
      <figcaption>${e.screenshot ? 'What it looked like on arrival, 1280&times;800.' : 'A screenshot is added once the build exists.'}</figcaption>
    </figure>
  </div>
</article>
</main>
` + footer(cfg);
}

function render404(cfg) {
  return head({ title: `Not found — ${cfg.title}`, description: 'That page is not in the archive.', path: '/404.html' })
    + topbar(cfg)
    + `<main id="main">
<section class="masthead">
  <div class="wrap">
    <p class="num num--lg">404</p>
    <h1 class="masthead__title masthead__title--sm">Not in the archive.</h1>
    <p class="masthead__intro"><a class="btn btn--primary" href="/">Back to the index</a></p>
  </div>
</section>
</main>
` + footer(cfg);
}

// ---------- build ----------

/**
 * root: folder holding PROMPT.md, site.config.json, projects/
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
  const rootEntry = {
    slug: ROOT_SLUG, number: 0, title: cfg.title, summary: cfg.intro, date: cfg.date, model: cfg.model,
    tags: ['gallery', 'meta'], entry: '/', status: 'published', prompt: rootPrompt,
    pageUrl: `/p/${ROOT_SLUG}/`, entryUrl: '/', buildUrl: '/', sourceUrl: REPO_URL, screenshot: homeShot,
  };
  const entries = [...list, rootEntry];

  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  const write = (rel, data) => {
    const f = path.join(out, ...rel.split('/'));
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, data);
  };

  write('index.html', renderHome(cfg, entries, list));
  for (const e of entries) write(`p/${e.slug}/index.html`, renderDetail(cfg, e));
  write('404.html', render404(cfg));
  write('.nojekyll', '');
  if (fs.existsSync(path.join(srcDir, 'assets'))) fs.cpSync(path.join(srcDir, 'assets'), path.join(out, 'assets'), { recursive: true });
  for (const p of visible) fs.cpSync(path.join(root, 'projects', p.slug), path.join(out, 'projects', p.slug), { recursive: true });

  const manifest = {
    title: cfg.title,
    tagline: cfg.tagline,
    url: SITE_URL,
    count: entries.length,
    projects: entries.map((e) => ({
      slug: e.slug, number: e.number, title: e.title, summary: e.summary, date: e.date, model: e.model,
      tags: e.tags, entry: e.slug === ROOT_SLUG ? '/' : e.entry, status: e.status,
      page: e.pageUrl, build: e.entryUrl, source: e.sourceUrl, screenshot: e.screenshot,
    })),
  };
  write('projects.json', JSON.stringify(manifest, null, 2) + '\n');
  if (!quiet) console.log(`Built ${entries.length} entr${entries.length === 1 ? 'y' : 'ies'} (${list.length} project${list.length === 1 ? '' : 's'} + gallery) into _site/`);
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
