import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { listen } from './lib/server.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '_site');
const port = Number(process.argv[2] || process.env.PORT || 4173);
const { url } = await listen(root, port);
console.log(`Serving _site at ${url}`);
