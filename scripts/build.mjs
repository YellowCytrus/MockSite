import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');

rmSync(DIST, { recursive: true, force: true });
mkdirSync(DIST, { recursive: true });

execFileSync('npm', ['pack', '--pack-destination', DIST], {
  cwd: ROOT,
  stdio: 'inherit',
});

const archive = readdirSync(DIST).find((file) => file.endsWith('.tgz'));
if (!archive) {
  console.error('build: npm pack produced no archive');
  process.exit(1);
}

const checksum = createHash('sha256')
  .update(readFileSync(path.join(DIST, archive)))
  .digest('hex');
writeFileSync(path.join(DIST, `${archive}.sha256`), `${checksum}  ${archive}\n`);

console.log(`build: dist/${archive}`);
console.log(`build: dist/${archive}.sha256 ${checksum}`);
