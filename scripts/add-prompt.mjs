import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Append the next-numbered follow-up prompt for <slug|000>. Returns { n, file } (file is repo-relative). */
export function addPrompt(root, slug, text) {
  if (!slug) throw new Error('Usage: add-prompt <slug|000> --file <path>  (or pipe the prompt on stdin)');
  if (!text || !text.trim()) throw new Error('The prompt is empty');
  const base = slug === '000' ? root : path.join(root, 'projects', slug);
  if (slug !== '000' && !fs.existsSync(path.join(base, 'project.json'))) throw new Error(`projects/${slug} does not exist`);
  const dir = path.join(base, 'prompts');
  fs.mkdirSync(dir, { recursive: true });
  let max = 1;
  for (const f of fs.readdirSync(dir)) {
    const m = /^(\d+)\.md$/.exec(f);
    if (m && Number(m[1]) > max) max = Number(m[1]);
  }
  const n = max + 1;
  fs.writeFileSync(path.join(dir, `${n}.md`), text.endsWith('\n') ? text : text + '\n');
  return { n, file: path.relative(root, path.join(dir, `${n}.md`)).split(path.sep).join('/') };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  let file;
  const fi = args.indexOf('--file');
  if (fi !== -1) { file = args[fi + 1]; args.splice(fi, 2); }
  try {
    const text = file ? fs.readFileSync(file, 'utf8') : fs.readFileSync(0, 'utf8');
    const r = addPrompt(REPO, args[0], text);
    console.log(`Added prompt ${r.n} -> ${r.file}`);
  } catch (e) {
    console.error(`Error: ${e.message}`);
    process.exit(1);
  }
}
