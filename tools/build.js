// Cloudflare build step (Workers Builds; Build command: `npm run build`).
//
// Sets VERSION in dist/sw.js from a hash of the game files, so players are offered an
// update exactly when the game changes.
//
// It changes files, so it only runs in a Cloudflare build (WORKERS_CI or CF_PAGES is set),
// or on a copy: node tools/build.js --dir=path/to/copy-of-dist
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const dirArg = process.argv.find((arg) => arg.startsWith('--dir='))?.slice(6);
const cloudflareBuild = Boolean(process.env.WORKERS_CI || process.env.CF_PAGES);
if (!cloudflareBuild && !dirArg) {
  console.error('tools/build.js changes files, so it only runs in a Cloudflare build. To try it, use --dir=<copy of dist>.');
  process.exit(1);
}
const dist = resolve(dirArg ?? fileURLToPath(new URL('../dist/', import.meta.url)));

const files = readdirSync(dist, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => relative(dist, join(entry.parentPath, entry.name)).split(sep).join('/'))
  .sort();
const hash = createHash('sha256');
for (const file of files) hash.update(file).update('\0').update(readFileSync(join(dist, file))).update('\0');
const version = hash.digest('hex').slice(0, 12);

const workerPath = join(dist, 'sw.js');
const worker = readFileSync(workerPath, 'utf8');
const pattern = /^const VERSION = '.*';$/m;
if (!pattern.test(worker)) throw new Error('VERSION line not found in dist/sw.js');
writeFileSync(workerPath, worker.replace(pattern, `const VERSION = '${version}';`));
console.log(`Offline version ${version} (${files.length} files)`);
