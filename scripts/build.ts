// Compiles src/ into dist/, which is what npm ships.
import { execSync } from 'node:child_process';
import { cpSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
rmSync(`${root}/dist`, { recursive: true, force: true });
execSync('npx tsc -p tsconfig.build.json', { cwd: root, stdio: 'inherit' });
for (const file of ['page.html', 'style.css']) cpSync(`${root}/src/map/${file}`, `${root}/dist/map/${file}`);
