// A small site in a folder of its own, for one test.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { after } from 'node:test';
import { type BuildOptions, build } from '../src/build/build.ts';
import { everyCard, type ReleaseCard } from '../src/release.ts';

export type Files = Record<string, string>;

/** Inside the project, so that a site finds "gigogne" as a user's does. */
const SITES = `${import.meta.dirname.replaceAll('\\', '/')}/.sites/${process.pid}`;
let made = 0;
after(() => rmSync(SITES, { recursive: true, force: true }));

export const page = (text: string, head = 'access: public') => `---\n${head}\n---\n${text}\n`;

const CONFIG = `import { defineSite } from 'gigogne';
export default defineSite({ title: 'Rotor works' });
`;

export class TestSite {
  readonly folder = `${SITES}/${++made}`;

  constructor(files: Files) {
    this.write({
      'gigogne.config.ts': CONFIG,
      'docs/index.md': page('# Rotor works\n\nWe make rotors.'),
      ...files,
    });
  }

  write(files: Files) {
    for (const [name, text] of Object.entries(files)) {
      mkdirSync(dirname(`${this.folder}/${name}`), { recursive: true });
      writeFileSync(`${this.folder}/${name}`, text);
    }
  }

  async build(options?: BuildOptions) {
    const built = await build(this.folder, options);
    const { report, releases } = built;
    const cardsFor = (audience: string): ReleaseCard[] => {
      const release = releases.get(audience);
      return release ? everyCard(release.card) : [];
    };
    return {
      ...built,
      errors: report.errors.map(({ at, message }) => `${at}: ${message}`),
      warnings: report.warnings.map(({ at, message }) => `${at}: ${message}`),
      broken: report.broken.map(({ at, message }) => `${at}: ${message}`),
      cardsFor,
      card: (address: string, audience = 'public') => cardsFor(audience).find(c => c.address === address),
      /** Everything an audience receives, as text. */
      seenBy: (audience: string) => JSON.stringify(releases.get(audience) ?? null),
    };
  }
}
