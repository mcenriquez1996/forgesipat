/**
 * swgen.mjs
 * Rewrite the CACHE_FILES block in docs/sw.js from what is actually on disk,
 * so the offline cache never drifts from the app.
 *
 *   node tools/swgen.mjs          rewrite
 *   node tools/swgen.mjs --check  fail if it would change, for CI
 */

import { readdir, readFile, writeFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DOCS = path.join(path.dirname(HERE), 'docs');
const SW = path.join(DOCS, 'sw.js');

const SKIP_DIRS = new Set(['dev']);
const KEEP = /\.(html|css|js|json|webmanifest|png|svg|woff2)$/i;

async function walk(dir, base = '') {
  const out = [];
  for (const name of await readdir(dir)) {
    const rel = base ? `${base}/${name}` : name;
    if (base === '' && SKIP_DIRS.has(name)) continue;
    const full = path.join(dir, name);
    if ((await stat(full)).isDirectory()) out.push(...await walk(full, rel));
    else if (KEEP.test(name) && name !== 'sw.js') out.push(rel);
  }
  return out;
}

const files = ['', ...(await walk(DOCS)).sort()];
const list = files.map(f => `  './${f}',`).join('\n');
const block = `/* BEGIN CACHE_FILES */\nconst CACHE_FILES = [\n${list}\n];\n/* END CACHE_FILES */`;

const src = await readFile(SW, 'utf8');
const next = src.replace(
  /\/\* BEGIN CACHE_FILES \*\/[\s\S]*?\/\* END CACHE_FILES \*\//,
  block
);

if (process.argv.includes('--check')) {
  if (next !== src) {
    console.error('sw.js cache list is stale. Run  node tools/swgen.mjs');
    process.exit(1);
  }
  console.log(`sw.js cache list is current, ${files.length} entries.`);
} else {
  await writeFile(SW, next);
  console.log(`sw.js updated, ${files.length} entries.`);
}
