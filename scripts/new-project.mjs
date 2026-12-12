import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function titleCase(slug) {
  return slug.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}

/** Scaffold projects/<slug>/. Returns the project object. Throws on bad input. */
export function scaffold(root, slug, title) {
  if (!slug || !SLUG_RE.test(slug)) throw new Error(`Slug must be kebab-case (a-z, 0-9, hyphens): "${slug ?? ''}"`);
  const projectsDir = path.join(root, 'projects');
  const dir = path.join(projectsDir, slug);
  if (fs.existsSync(dir)) throw new Error(`projects/${slug} already exists`);
  let max = 0;
  if (fs.existsSync(projectsDir)) {
    for (const d of fs.readdirSync(projectsDir, { withFileTypes: true })) {
      if (!d.isDirectory()) continue;
      try {
        const n = JSON.parse(fs.readFileSync(path.join(projectsDir, d.name, 'project.json'), 'utf8')).number;
        if (Number.isInteger(n) && n > max) max = n;
      } catch { /* ignore unreadable entries; the build will report them */ }
    }
  }
  const project = {
    slug,
    number: max + 1,
    title: title || titleCase(slug),
    summary: '',
    date: new Date().toISOString().slice(0, 10),
    model: '',
    agents: [],
    tags: [],
    entry: 'index.html',
    status: 'draft',
  };
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'project.json'), JSON.stringify(project, null, 2) + '\n');
  fs.writeFileSync(path.join(dir, 'PROMPT.md'), '');
  return project;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  let title;
  const ti = args.indexOf('--title');
  if (ti !== -1) { title = args[ti + 1]; args.splice(ti, 2); }
  try {
    const p = scaffold(REPO, args[0], title);
    console.log(`Created projects/${p.slug}/ (number ${p.number}, draft).`);
    console.log('Next: paste the prompt into PROMPT.md (follow-ups: npm run prompt), add the build, fill project.json, set status to "published".');
  } catch (e) {
    console.error(`Error: ${e.message}`);
    process.exit(1);
  }
}
