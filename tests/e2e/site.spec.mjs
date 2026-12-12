import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const norm = (s) => s.replace(/\r\n?/g, '\n').trim();
const FONT_HOSTS = /fonts\.(googleapis|gstatic)\.com/;

// Web fonts are a progressive enhancement and may be unreachable (offline CI); ignore only those failures.
function watchConsole(page) {
  const errors = [];
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    if (FONT_HOSTS.test(m.location().url || '') || FONT_HOSTS.test(m.text())) return;
    errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(String(e)));
  return errors;
}

function promptFor(slug) {
  const file = slug === '000' ? path.join(ROOT, 'PROMPT.md') : path.join(ROOT, 'projects', slug, 'PROMPT.md');
  return norm(fs.readFileSync(file, 'utf8'));
}

async function cardSlugs(page) {
  await page.goto('/');
  const hrefs = await page.locator('.entry__title a').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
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
  const card = page.locator('.entry', { has: page.locator('a[href="/p/000/"]') });
  await expect(card).toHaveCount(1);
  await expect(card.locator('.num')).toHaveText('000');
  await expect(card.locator('.pull')).toContainText('“');
  await expect(page.locator('.entry').last()).toContainText('000');
  expect(errors).toEqual([]);
});

test('whole row is clickable via the title link', async ({ page }) => {
  await page.goto('/');
  const card = page.locator('.entry', { has: page.locator('a[href="/p/000/"]') });
  const box = await card.boundingBox();
  await card.click({ position: { x: box.width / 2, y: box.height - 8 } });
  await expect(page).toHaveURL(/\/p\/000\/$/);
});

test('every card links to a detail page with the prompt verbatim', async ({ page, request }) => {
  const slugs = await cardSlugs(page);
  expect(slugs).toContain('000');
  for (const slug of slugs) {
    const res = await request.get(`/p/${slug}/`);
    expect(res.status()).toBe(200);
    await page.goto(`/p/${slug}/`);
    const shown = await page.locator('[data-prompt]').evaluate((el) => el.textContent);
    expect(norm(shown)).toBe(promptFor(slug));
    await expect(page.getByRole('link', { name: 'View source' })).toBeVisible();
  }
});

test('copy button works when JS is on', async ({ page, context, browserName }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
  await page.goto('/p/000/');
  const btn = page.getByRole('button', { name: 'Copy prompt' });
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
      const sel = '.entry__title a, .btn, .back, .brand, .topbar nav a, .copy';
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
      expect(m.bg).toBe('rgb(26, 24, 22)');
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
});
