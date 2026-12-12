import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSeconds, formatDuration } from '../../scripts/build.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const norm = (s) => s.replace(/\r\n?/g, '\n').trim();

function watchConsole(page) {
  const errors = [];
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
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

function agentsFromConfig() {
  try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'site.config.json'), 'utf8')).agents ?? []; } catch { return []; }
}

function sessionsFromConfig() {
  try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'site.config.json'), 'utf8')).sessions ?? []; } catch { return []; }
}

function modelsFromConfig() {
  return [...new Set(agentsFromConfig().map((a) => a.model).filter(Boolean))];
}

async function cardSlugs(page) {
  await page.goto('/');
  const hrefs = await page.locator('.item__title a').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
  return hrefs.map((h) => h.match(/^\/p\/([^/]+)\/$/)[1]);
}

async function pagesToCheck(page) {
  const slugs = await cardSlugs(page);
  return ['/', '/p/000/', ...slugs.map((s) => `/p/${s}/`)];
}

test('home renders title and keeps #000 out of the project list', async ({ page }) => {
  const errors = watchConsole(page);
  await page.goto('/');
  await expect(page.locator('h1')).toHaveCount(1);
  await expect(page.locator('h1')).not.toBeEmpty();
  await expect(page.locator('.items a[href="/p/000/"]')).toHaveCount(0);
  await expect(page.locator('.item .num', { hasText: '#000' })).toHaveCount(0);
  const nums = (await page.locator('.item .num').allInnerTexts()).map((t) => Number(t.replace('#', '')));
  expect(nums.every((x) => x >= 1)).toBe(true);
  expect([...nums].sort((a, b) => b - a)).toEqual(nums);
  if (nums.length === 0) await expect(page.locator('main')).toContainText('Nothing here yet.');
  expect(errors).toEqual([]);
});

test('about section sits below the list, links to /p/000/, shows prompt count and models', async ({ page }) => {
  await page.goto('/');
  const about = page.locator('section.about');
  await expect(about).toHaveCount(1);
  await expect(about.getByRole('heading', { name: 'About this site' })).toBeVisible();
  const count = promptsFor('000').length;
  await expect(about).toContainText(`${count} prompt${count === 1 ? '' : 's'} so far`);
  for (const m of modelsFromConfig()) await expect(about).toContainText(m);
  const link = about.getByRole('link', { name: /See every prompt/ });
  await expect(link).toHaveAttribute('href', '/p/000/');
  const aboutTop = await about.evaluate((e) => e.getBoundingClientRect().top);
  expect(aboutTop).toBeLessThan(await page.locator('footer').evaluate((e) => e.getBoundingClientRect().top));
  if (await page.locator('.items').count()) {
    expect(await page.locator('.items').evaluate((e) => e.getBoundingClientRect().bottom)).toBeLessThanOrEqual(aboutTop);
  }
  await link.click();
  await expect(page).toHaveURL(/\/p\/000\/$/);
});

test('whole row is clickable via the title link (when projects exist)', async ({ page }) => {
  await page.goto('/');
  const item = page.locator('.item').first();
  test.skip((await item.count()) === 0, 'no projects yet');
  const href = await item.locator('.item__title a').getAttribute('href');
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
    await expect(page.getByRole('link', { name: 'Source on GitHub' }).first()).toBeVisible();
  }
});

test('/p/000/ is "About this site": every prompt in full, every agent, no project chrome', async ({ page }) => {
  await page.goto('/p/000/');
  await expect(page.locator('h1')).toHaveText('About this site');
  const prompts = promptsFor('000');
  expect(prompts.length).toBeGreaterThanOrEqual(2);
  const body = await page.locator('main').innerText();
  expect(body).not.toContain('#000');
  await expect(page.getByRole('link', { name: 'Open the build' })).toHaveCount(0);
  await expect(page.locator('.crumb a')).toHaveAttribute('href', '/');
  await expect(page.getByRole('link', { name: 'Source on GitHub' }).first()).toBeVisible();
  const shown = (await page.locator('[data-prompt]').evaluateAll((els) => els.map((el) => el.textContent))).map(norm);
  expect(shown).toEqual(prompts);
  prompts.forEach((_, i) => expect(body).toContain(`Prompt ${i + 1}`));
  const agents = agentsFromConfig();
  await expect(page.locator('.agents__list li')).toHaveCount(agents.length);
  for (const a of agents) {
    const li = page.locator('.agents__list li', { hasText: a.did });
    await expect(li.first()).toContainText(a.model);
    await expect(li.first()).toContainText(a.role);
  }
});

test('/p/000/ tags the orchestrator, lists other models and shows build time', async ({ page }) => {
  await page.goto('/p/000/');
  const meta = page.locator('article .meta').first();
  await expect(meta).toContainText('Claude Opus 5.5');
  await expect(meta.locator('.tag')).toHaveText('orchestrator');
  const order = await meta.evaluate((el) => el.textContent.indexOf('Claude Opus 5.5') < el.textContent.indexOf('orchestrator'));
  expect(order).toBe(true);
  const also = page.locator('article .meta--also');
  await expect(also).toHaveCount(1);
  await expect(also).toContainText('Also used:');
  await expect(also).toContainText('Claude Sonnet 5.5');
  await expect(also).toContainText('Claude Haiku 5.5');
  await expect(also).not.toContainText('Claude Opus 5.5');
  const secs = buildSeconds(sessionsFromConfig());
  if (secs === null) await expect(page.locator('article')).not.toContainText('Built in');
  else await expect(meta).toContainText(`Built in ${formatDuration(secs)}`);
});

test('the word verbatim is not in the UI', async ({ page }) => {
  for (const url of await pagesToCheck(page)) {
    await page.goto(url);
    const text = await page.evaluate(() => {
      const c = document.body.cloneNode(true);
      c.querySelectorAll('[data-prompt], .item__prompt').forEach((n) => n.remove());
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

test('primary links are at least 44px tall on touch devices', async ({ page }, info) => {
  test.skip(info.project.name === 'desktop', 'touch targets matter on mobile projects');
  for (const url of await pagesToCheck(page)) {
    await page.goto(url);
    const small = await page.evaluate(() => {
      const sel = '.item__title a, .btn, .back, .copy, .about__link';
      return [...document.querySelectorAll(sel)].map((el) => ({ t: el.textContent.trim(), h: el.getBoundingClientRect().height })).filter((x) => x.h < 44);
    });
    expect(small, `small targets on ${url}`).toEqual([]);
  }
});

test.describe('dark scheme', () => {
  test.use({ colorScheme: 'dark' });
  test('renders without overflow and with a dark background', async ({ page }) => {
    for (const url of await pagesToCheck(page)) {
      await page.goto(url);
      const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth, bg: getComputedStyle(document.body).backgroundColor }));
      expect(m.sw).toBeLessThanOrEqual(m.iw);
      expect(m.bg).toBe('rgb(17, 17, 17)');
    }
  });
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
  expect(m.projects.some((p) => p.slug === '000')).toBe(false);
  expect(m.count).toBe(m.projects.length);
  expect(m.site.slug).toBe('000');
  expect(m.site.prompts.map(norm)).toEqual(promptsFor('000'));
  expect(m.site.promptCount).toBe(m.site.prompts.length);
});
