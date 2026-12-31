// Installs the package as a stranger would, in an empty folder, and makes the example with it.
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const folder = mkdtempSync(join(tmpdir(), 'gigogne-'));
const run = (command: string, cwd = folder) =>
  execSync(command, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });

try {
  run(`npm pack --silent --pack-destination "${folder}"`, root);
  const archive = readdirSync(folder).find(name => name.endsWith('.tgz'))!;
  writeFileSync(join(folder, 'package.json'), '{ "private": true, "type": "module" }');
  run(`npm install --silent --no-audit --no-fund ./${archive} typescript @types/node`);

  for (const part of ['gigogne.config.ts', 'docs', 'extensions', 'exports'])
    cpSync(join(root, 'examples/coffee', part), join(folder, part), { recursive: true });
  const flags =
    '--noEmit --strict --skipLibCheck --module nodenext --target es2025 --allowImportingTsExtensions';
  run(`npx tsc ${flags} --types node gigogne.config.ts`);
  assert.match(run('npx gigogne check'), /all is well/);
  assert.match(run('npx gigogne build'), /out\/public: \d+ cards/);
  assert.match(run('npx gigogne find bitter --as public'), /Why|pressure|grinder/i);

  const page = readFileSync(join(folder, 'out/public/index.html'), 'utf8');
  assert.ok(page.includes('The coffee machine') && !page.includes('{{'));
  const shipped = run(`tar -tf ${archive}`).split(/\r?\n/).filter(Boolean);
  for (const file of ['LICENSE', 'NOTICE', 'README.md']) assert.ok(shipped.includes(`package/${file}`), file);
  assert.ok(!shipped.some(name => /package\/(src|tests|examples)\//.test(name)));
  assert.ok(!existsSync(join(folder, 'node_modules/gigogne/src')));
  console.log(`The package works. It has ${shipped.length} files.`);
} finally {
  rmSync(folder, { recursive: true, force: true });
}
