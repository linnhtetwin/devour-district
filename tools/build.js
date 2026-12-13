// Cloudflare Pages build step (Git integration).
// Pages settings: Build command `npm run build`, Build output directory `dist`.
//
// 1. Sets VERSION in sw.js from a hash of the game files, so players are offered an
//    update exactly when the game changes.
// 2. On the production branch, applies new D1 migrations when a CLOUDFLARE_API_TOKEN is
//    available to the build. Without one it says so, and you run `npm run db:migrate` yourself.
//
// It changes files, so it only runs in a Cloudflare Pages build (CF_PAGES is set),
// or on a copy: node tools/build.js --dir=path/to/copy-of-dist
import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const dirArg = process.argv.find((arg) => arg.startsWith('--dir='))?.slice(6);
if (!process.env.CF_PAGES && !dirArg) {
  console.error('tools/build.js changes files, so it only runs in a Cloudflare Pages build. To try it, use --dir=<copy of dist>.');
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
const stamped = worker.replace(/^const VERSION = '.*';$/m, `const VERSION = '${version}';`);
if (stamped === worker && !worker.includes(`const VERSION = '${version}';`)) throw new Error('VERSION line not found in sw.js');
writeFileSync(workerPath, stamped);
console.log(`Offline version ${version} (${files.length} files)`);

const productionBranch = process.env.PRODUCTION_BRANCH ?? 'production';
const branch = process.env.CF_PAGES_BRANCH;
if (!process.env.CF_PAGES) {
  console.log('Not a Cloudflare Pages build: skipping database migrations.');
} else if (branch !== productionBranch) {
  console.log(`Branch "${branch}" is not "${productionBranch}": skipping database migrations.`);
} else if (!process.env.CLOUDFLARE_API_TOKEN) {
  console.log('No CLOUDFLARE_API_TOKEN in this build: skipping database migrations. Run `npm run db:migrate` if migrations changed.');
} else {
  // A failed migration fails the build, so new code never goes live without its tables.
  execSync('npx --yes wrangler@4 d1 migrations apply devour-district --remote', { stdio: 'inherit' });
}
