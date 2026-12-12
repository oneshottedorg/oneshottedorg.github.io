import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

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

async function cardSlugs(page) {
  await page.goto('/');
  const hrefs = await page.locator('.item__title a').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
  return hrefs.map((h) => h.match(/^\/p\/([^/]+)\/$/)[1]);
}

async function pagesToCheck(page) {
  const slugs = await cardSlugs(page);
  return ['/', ...slugs.map((s) => `/p/${s}/`)];
}

test('home renders title and entry 000', async ({ page }) => {
  const errors = watchConsole(page);
  await page.goto('/');
  await expect(page.locator('h1')).toHaveCount(1);
  await expect(page.locator('h1')).not.toBeEmpty();
  const item = page.locator('.item', { has: page.locator('a[href="/p/000/"]') });
  await expect(item).toHaveCount(1);
  await expect(item.locator('.num')).toHaveText('#000');
  await expect(page.locator('.item').last()).toContainText('#000');
  expect(errors).toEqual([]);
});

test('home excerpt is shorter than the full prompt and ends with an ellipsis', async ({ page }) => {
  await page.goto('/');
  const item = page.locator('.item', { has: page.locator('a[href="/p/000/"]') });
  const text = (await item.locator('.item__prompt').innerText()).replace(/\s*\+\d+ more prompts?\s*$/, '').trim();
  const full = promptsFor('000')[0];
  expect(text.length).toBeLessThan(full.length);
  expect(text.length).toBeLessThanOrEqual(170);
  expect(text.endsWith('…')).toBe(true);
  if (promptsFor('000').length > 1) await expect(item.locator('.more')).toContainText('more prompt');
});

test('whole row is clickable via the title link', async ({ page }) => {
  await page.goto('/');
  const item = page.locator('.item', { has: page.locator('a[href="/p/000/"]') });
  const box = await item.boundingBox();
  await item.click({ position: { x: box.width / 2, y: box.height - 8 } });
  await expect(page).toHaveURL(/\/p\/000\/$/);
});

test('every card links to a detail page showing every prompt in full', async ({ page, request }) => {
  const slugs = await cardSlugs(page);
  expect(slugs).toContain('000');
  for (const slug of slugs) {
    const res = await request.get(`/p/${slug}/`);
    expect(res.status()).toBe(200);
    await page.goto(`/p/${slug}/`);
    const shown = (await page.locator('[data-prompt]').evaluateAll((els) => els.map((el) => el.textContent))).map(norm);
    expect(shown).toEqual(promptsFor(slug));
    await expect(page.getByRole('link', { name: 'Source on GitHub' }).first()).toBeVisible();
  }
});

test('#000 detail shows both PROMPT.md and prompts/2.md in full, and every configured agent', async ({ page }) => {
  await page.goto('/p/000/');
  const prompts = promptsFor('000');
  expect(prompts.length).toBeGreaterThanOrEqual(2);
  const body = await page.locator('main').innerText();
  const shown = (await page.locator('[data-prompt]').evaluateAll((els) => els.map((el) => el.textContent))).map(norm);
  expect(shown[0]).toBe(prompts[0]);
  expect(shown[1]).toBe(prompts[1]);
  expect(body).toContain('Prompt 2');
  const agents = agentsFromConfig();
  const list = page.locator('.agents__list li');
  await expect(list).toHaveCount(agents.length);
  for (const a of agents) {
    const li = page.locator('.agents__list li', { hasText: a.did });
    await expect(li.first()).toContainText(a.model);
    await expect(li.first()).toContainText(a.role);
  }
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

test('copy button works when JS is on', async ({ page, context, browserName }) => {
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
      const sel = '.item__title a, .btn, .back, .copy';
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

test('manifest is served', async ({ request }) => {
  const res = await request.get('/projects.json');
  expect(res.status()).toBe(200);
  const m = await res.json();
  expect(m.projects.at(-1).slug).toBe('000');
  expect(Array.isArray(m.projects.at(-1).prompts)).toBe(true);
  expect(m.projects.at(-1).promptCount).toBe(m.projects.at(-1).prompts.length);
});
