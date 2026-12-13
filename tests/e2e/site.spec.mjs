import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSeconds, formatDuration, compactDuration, promptTime } from '../../scripts/build.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const norm = (s) => s.replace(/\r\n?/g, '\n').trim();
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

function watchConsole(page) {
  const errors = [];
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    if (/fonts\.(googleapis|gstatic)\.com/.test(m.location().url || '')) return;
    errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(String(e)));
  return errors;
}

function promptsFor(slug) {
  const base = slug === '000' ? ROOT : path.join(ROOT, 'projects', slug);
  const out = [norm(fs.readFileSync(path.join(base, 'PROMPT.md'), 'utf8'))];
  const pdir = path.join(base, 'prompts');
  if (fs.existsSync(pdir)) {
    const nums = fs.readdirSync(pdir).map((f) => /^(\d+)\.md$/.exec(f)).filter((m) => m && +m[1] >= 2).map((m) => +m[1]).sort((a, b) => a - b);
    for (const n of nums) { const t = norm(fs.readFileSync(path.join(pdir, n + '.md'), 'utf8')); if (t) out.push(t); }
  }
  return out;
}

const readConfig = () => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'site.config.json'), 'utf8')); } catch { return {}; } };
const agentsFromConfig = () => readConfig().agents ?? [];
const sessionsFromConfig = () => readConfig().sessions ?? [];

const orchestratorOf = (p) => p.agents.find((a) => a.role === 'orchestrator')?.model || p.model;
const othersOf = (p) => [...new Set(p.agents.filter((a) => a.role !== 'orchestrator').map((a) => a.model))];
const isCompact = (page) => (page.viewportSize()?.width ?? 1280) < 720;
const shorten = (m) => m.replace(/^Claude\s+/i, '');

async function cardSlugs(page) {
  await page.goto('/');
  const hrefs = await page.locator('.cards a.card').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
  return hrefs.map((h) => h.match(/^\/p\/([^/]+)\/$/)[1]);
}

async function pagesToCheck(page) {
  const slugs = await cardSlugs(page);
  return ['/', '/p/000/', ...slugs.map((s) => `/p/${s}/`)];
}

test('home: top bar, one-line hero, #000 out of the project list, newest first', async ({ page, request }) => {
  const errors = watchConsole(page);
  await page.goto('/');
  await expect(page.locator('h1')).toHaveCount(1);
  await expect(page.locator('h1')).toHaveText('Every project below was built by AI from a single prompt.');
  await expect(page.locator('main')).toHaveCount(1);
  await expect(page.locator('.brand')).toHaveText('oneshotted.org');
  await expect(page.locator('nav[aria-label="Primary"] a[aria-current="page"]')).toHaveText('Projects');
  const hrefs = await page.locator('.cards a.card').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
  expect(hrefs).not.toContain('/p/000/');
  const m = await (await request.get('/projects.json')).json();
  expect(hrefs).toEqual(m.projects.map((p) => `/p/${p.slug}/`));
  const nums = m.projects.map((p) => p.number);
  expect(nums).toEqual([...nums].sort((a, b) => b - a));
  if (hrefs.length === 0) await expect(page.locator('main')).toContainText('Nothing here yet.');
  await expect(page.locator('#about, .about')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('nav About goes to /p/000/', async ({ page }) => {
  await page.goto('/');
  await page.locator('nav[aria-label="Primary"]').getByRole('link', { name: 'About' }).click();
  await expect(page).toHaveURL(/\/p\/000\/$/);
  await expect(page.locator('h1')).toHaveText('About this site');
});

test('cards show title, summary, build time, orchestrator and other agents in the stats column', async ({ page, request }) => {
  await page.goto('/');
  const m = await (await request.get('/projects.json')).json();
  test.skip(m.projects.length === 0, 'no projects');
  const compact = isCompact(page);
  for (const p of m.projects) {
    const card = page.locator(`a.card[href="/p/${p.slug}/"]`);
    await expect(card.locator('.card__title .u')).toHaveText(p.title);
    await expect(card.locator('.card__sum')).toHaveText(p.summary);
    const stats = card.locator('.card__stats');
    if (p.buildSeconds !== null) await expect(stats).toContainText(compactDuration(p.buildSeconds));
    const orch = stats.locator('li', { has: page.locator('.vh', { hasText: 'Orchestrator:' }) });
    await expect(orch).toHaveCount(1);
    await expect(orch).toContainText(compact ? shorten(orchestratorOf(p)) : orchestratorOf(p));
    const others = othersOf(p);
    const row = stats.locator('li', { has: page.locator('.vh', { hasText: 'Other agents:' }) });
    if (others.length) {
      await expect(row).toHaveCount(1);
      if (compact) await expect(row).toContainText(`+${p.agents.filter((a) => a.role !== 'orchestrator').length}`);
      else await expect(row).toContainText(others.join(', '));
    } else {
      await expect(row).toHaveCount(0);
    }
    await expect(card.locator('svg')).not.toHaveCount(0);
    if (p.screenshot) await expect(card.locator('img')).toHaveAttribute('alt', /Screenshot of/);
  }
});

test('hero stats line: project count and total build time', async ({ page, request }) => {
  await page.goto('/');
  const m = await (await request.get('/projects.json')).json();
  test.skip(m.projects.length === 0, 'no projects');
  const total = m.projects.reduce((t, p) => t + (p.buildSeconds ?? 0), 0);
  const stats = page.locator('.hero__stats');
  await expect(stats).toContainText(plural(m.projects.length, 'project'));
  if (total > 0) await expect(stats).toContainText(`${formatDuration(total)} of build time`);
});

test('the whole card is one link (when projects exist)', async ({ page }) => {
  await page.goto('/');
  const item = page.locator('.cards a.card').first();
  test.skip((await item.count()) === 0, 'no projects yet');
  const href = await item.getAttribute('href');
  const box = await item.boundingBox();
  await item.click({ position: { x: box.width / 2, y: box.height - 8 } });
  await expect(page).toHaveURL((u) => u.pathname === href);
});

test('every card links to a detail page showing every prompt in full', async ({ page, request }) => {
  const slugs = await cardSlugs(page);
  expect(slugs).not.toContain('000');
  for (const slug of [...slugs, '000']) {
    const res = await request.get(`/p/${slug}/`);
    expect(res.status()).toBe(200);
    await page.goto(`/p/${slug}/`);
    const shown = (await page.locator('[data-prompt]').evaluateAll((els) => els.map((el) => el.textContent))).map(norm);
    expect(shown).toEqual(promptsFor(slug));
    await expect(page.getByRole('link', { name: 'Source', exact: true }).first()).toBeVisible();
  }
});

test('project page: stats strip, per-prompt durations, Built by', async ({ page, request }) => {
  const m = await (await request.get('/projects.json')).json();
  test.skip(m.projects.length === 0, 'no projects');
  for (const p of m.projects) {
    await page.goto(`/p/${p.slug}/`);
    await expect(page.locator('h1')).toHaveText(p.title);
    const meta = page.locator('article .meta');
    if (p.buildSeconds !== null) await expect(meta).toContainText(`Built in ${formatDuration(p.buildSeconds)}`);
    await expect(meta).toContainText(orchestratorOf(p));
    for (const o of othersOf(p)) await expect(meta).toContainText(o);
    await expect(meta.locator('time')).toHaveAttribute('datetime', p.date);
    await expect(meta).toContainText(plural(p.promptCount, 'prompt'));
    if (p.promptCount > 1) {
      for (let n = 1; n <= p.promptCount; n++) {
        const label = page.locator('.prompt__label', { hasText: `Prompt ${n}` });
        await expect(label).toBeVisible();
        const t = promptTime(p.sessions, n);
        if (t) await expect(label).toContainText(t);
      }
    }
    await expect(page.locator('.agents__list li')).toHaveCount(p.agents.length);
    for (const a of p.agents) {
      const li = page.locator('.agents__list li', { hasText: a.did });
      await expect(li.first()).toContainText(a.model);
      await expect(li.first()).toContainText(cap(a.role));
    }
    await expect(page.getByRole('link', { name: 'Open the build' })).toHaveAttribute('href', p.build);
  }
});

test('/p/000/ is "About this site": every prompt in full, every agent, no project chrome', async ({ page }) => {
  await page.goto('/p/000/');
  await expect(page.locator('h1')).toHaveText('About this site');
  await expect(page.locator('nav[aria-label="Primary"] a[aria-current="page"]')).toHaveText('About');
  const prompts = promptsFor('000');
  expect(prompts.length).toBeGreaterThanOrEqual(2);
  const body = await page.locator('main').innerText();
  expect(body).not.toContain('#000');
  await expect(page.getByRole('link', { name: 'Open the build' })).toHaveCount(0);
  await expect(page.locator('.crumb a')).toHaveAttribute('href', '/');
  await expect(page.getByRole('link', { name: 'Source', exact: true }).first()).toBeVisible();
  const shown = (await page.locator('[data-prompt]').evaluateAll((els) => els.map((el) => el.textContent))).map(norm);
  expect(shown).toEqual(prompts);
  prompts.forEach((_, i) => expect(body).toContain(`Prompt ${i + 1}`));
  const agents = agentsFromConfig();
  await expect(page.locator('.agents__list li')).toHaveCount(agents.length);
  for (const a of agents) {
    const li = page.locator('.agents__list li', { hasText: a.did });
    await expect(li.first()).toContainText(a.model);
    await expect(li.first()).toContainText(cap(a.role));
  }
  const secs = buildSeconds(sessionsFromConfig());
  const meta = page.locator('article .meta');
  if (secs === null) await expect(page.locator('article')).not.toContainText('Built in');
  else await expect(meta).toContainText(`Built in ${formatDuration(secs)}`);
  await expect(meta).toContainText(plural(prompts.length, 'prompt'));
});

test('no tag text is rendered on home or project pages', async ({ page, request }) => {
  const m = await (await request.get('/projects.json')).json();
  const tags = [...new Set([...m.projects, m.site].flatMap((p) => p.tags))].filter((t) => t.length > 3);
  for (const url of await pagesToCheck(page)) {
    await page.goto(url);
    const text = await page.evaluate(() => {
      const c = document.body.cloneNode(true);
      c.querySelectorAll('[data-prompt], .card__sum, .lede, .card__title, h1, .agents__did').forEach((n) => n.remove());
      return c.innerText.toLowerCase();
    });
    expect(text, url).not.toMatch(/\btags?:/);
    for (const t of tags) expect(text.split(/\W+/), `${url} shows tag "${t}"`).not.toContain(t.toLowerCase());
  }
});

test('mobile: cards are compact (<= 150px) with the short stats row', async ({ page }, info) => {
  test.skip(info.project.name === 'desktop', 'compact cards are below 720px');
  await page.goto('/');
  test.skip((await page.locator('.cards a.card').count()) === 0, 'no projects');
  const heights = await page.locator('.cards a.card').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
  for (const h of heights) expect(h).toBeLessThanOrEqual(150);
  await expect(page.locator('.card .cl').first()).toBeHidden();
});

test('desktop: stats column sits to the right of the text with a divider', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'wide layout only');
  await page.goto('/');
  const card = page.locator('.cards a.card').first();
  test.skip((await card.count()) === 0, 'no projects');
  const body = await card.locator('.card__body').boundingBox();
  const stats = await card.locator('.card__stats').boundingBox();
  expect(stats.x).toBeGreaterThanOrEqual(body.x + body.width);
  await expect(card.locator('.card__stats')).toHaveCSS('border-left-width', '1px');
});

test('no hidden content under reduced motion', async ({ browser, baseURL }) => {
  const ctx = await browser.newContext({ baseURL, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  await page.goto('/');
  const ops = await page.locator('.cardli').evaluateAll((els) => els.map((e) => getComputedStyle(e).opacity));
  for (const o of ops) expect(o).toBe('1');
  await ctx.close();
});

test.describe('no JavaScript', () => {
  test.use({ javaScriptEnabled: false });
  test('cards and prompts stay visible', async ({ page }) => {
    await page.goto('/');
    const ops = await page.locator('.cardli, .hero h1, .hero__stats').evaluateAll((els) => els.map((e) => getComputedStyle(e).opacity));
    expect(ops.length).toBeGreaterThan(0);
    for (const o of ops) expect(o).toBe('1');
    await page.goto('/p/000/');
    const ps = await page.locator('.prompt').evaluateAll((els) => els.map((e) => getComputedStyle(e).opacity));
    for (const o of ps) expect(o).toBe('1');
  });
});

test('the word verbatim is not in the UI', async ({ page }) => {
  for (const url of await pagesToCheck(page)) {
    await page.goto(url);
    const text = await page.evaluate(() => {
      const c = document.body.cloneNode(true);
      c.querySelectorAll('[data-prompt]').forEach((n) => n.remove());
      return c.innerText;
    });
    expect(text.toLowerCase(), url).not.toContain('verbatim');
  }
});

test('copy button works when JS is on', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
  await page.goto('/p/000/');
  const btn = page.getByRole('button', { name: /^Copy/ }).first();
  await expect(btn).toBeVisible();
  await btn.click();
  await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible();
});

test('no horizontal overflow, single h1, landmarks, lang, alt text', async ({ page }) => {
  for (const url of await pagesToCheck(page)) {
    const errors = watchConsole(page);
    await page.goto(url);
    const m = await page.evaluate(() => ({
      sw: document.documentElement.scrollWidth, iw: window.innerWidth,
      h1: document.querySelectorAll('h1').length, main: document.querySelectorAll('main').length,
      lang: document.documentElement.lang,
      noAlt: [...document.images].filter((i) => !i.hasAttribute('alt')).length,
    }));
    expect(m.sw, `overflow on ${url}`).toBeLessThanOrEqual(m.iw);
    expect(m.h1).toBe(1);
    expect(m.main).toBe(1);
    expect(m.lang).toBe('en');
    expect(m.noAlt).toBe(0);
    expect(errors).toEqual([]);
  }
});

test('tap targets are at least 44px tall on touch devices', async ({ page }, info) => {
  test.skip(info.project.name === 'desktop', 'touch targets matter on mobile projects');
  for (const url of await pagesToCheck(page)) {
    await page.goto(url);
    const small = await page.evaluate(() => {
      const sel = 'a.card, .brand, .bar nav a, .btn, .back, .copy, .foot a';
      return [...document.querySelectorAll(sel)].map((el) => ({ t: el.textContent.trim(), h: el.getBoundingClientRect().height, w: el.getBoundingClientRect().width })).filter((x) => x.h < 43.5 || x.w < 43.5);
    });
    expect(small, `small targets on ${url}`).toEqual([]);
  }
});

test('dark only: dark background, no overflow', async ({ page }) => {
  for (const url of await pagesToCheck(page)) {
    await page.goto(url);
    const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth, bg: getComputedStyle(document.body).backgroundColor }));
    expect(m.sw, `overflow on ${url}`).toBeLessThanOrEqual(m.iw);
    expect(m.bg).toBe('rgb(14, 14, 15)');
  }
});

test('404 page exists and the server returns 404 status', async ({ page, request }) => {
  const res = await request.get('/definitely-not-here/');
  expect(res.status()).toBe(404);
  await page.goto('/404.html');
  await expect(page.locator('h1')).toHaveCount(1);
  await expect(page.getByRole('link', { name: 'Back to the index' })).toBeVisible();
});

test('manifest is served with the site entry separate from projects', async ({ request }) => {
  const res = await request.get('/projects.json');
  expect(res.status()).toBe(200);
  const m = await res.json();
  expect(m.url).toBe('https://oneshotted.org');
  expect(m.projects.some((p) => p.slug === '000')).toBe(false);
  expect(m.count).toBe(m.projects.length);
  expect(m.site.slug).toBe('000');
  expect(m.site.prompts.map(norm)).toEqual(promptsFor('000'));
  expect(m.site.promptCount).toBe(m.site.prompts.length);
});
