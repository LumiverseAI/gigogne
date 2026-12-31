import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** The file of a module named in TypeScript, `new URL('./lanes.browser.ts', ...)`: once compiled it is a .js. */
export function moduleFile(url: URL): string {
  const file = fileURLToPath(url);
  return existsSync(file) ? file : file.replace(/\.ts$/, '.js');
}
