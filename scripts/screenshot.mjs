import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { build } from './build.mjs';
import { listen } from './lib/server.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const wanted = process.argv.slice(2);

// Build into a temp dir including drafts, so unpublished work can be shot too.
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'oso-shot-'));
const manifest = build({ root: REPO, out, includeDrafts: true, quiet: true });
const { server, url } = await listen(out, 0);
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });

async function shoot(pageUrl, dest, label) {
  const page = await ctx.newPage();
  await page.goto(pageUrl, { waitUntil: 'networkidle' });
  await page.waitForTimeout(500);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  await page.screenshot({ path: dest });
  await page.close();
  console.log(`Screenshot ${label} -> ${path.relative(REPO, dest).split(path.sep).join('/')}`);
}

try {
  const all = wanted.length === 0;
  if (all || wanted.includes('000')) {
    await shoot(`${url}/`, path.join(REPO, 'src', 'assets', 'screenshot-home.png'), '000');
  }
  for (const p of manifest.projects) {
    if (p.slug === '000') continue;
    if (!all && !wanted.includes(p.slug)) continue;
    if (!p.entry) { console.log(`Skip ${p.slug} (no entry)`); continue; }
    await shoot(url + p.build, path.join(REPO, 'projects', p.slug, 'screenshot.png'), p.slug);
  }
  for (const w of wanted) {
    if (w !== '000' && !manifest.projects.some((p) => p.slug === w)) console.log(`Unknown project: ${w}`);
  }
} finally {
  await browser.close();
  server.close();
  fs.rmSync(out, { recursive: true, force: true });
}
