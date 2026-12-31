// Writes one folder for each audience: its page, its file, and the pictures and files that its cards show.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { makePage } from '../map/page.ts';
import type { Release } from '../release.ts';
import type { Built } from './build.ts';
import { storedFilesIn } from './store.ts';

export const OUT = 'out';
/** It says that the folder is ours, so that we may empty it; and git leaves it alone. */
const OURS = '.gitignore';
const NOTE = '# Made by gigogne, and emptied at each build. Publish out/public, and nothing else.\n*\n';

export const releaseFile = (folder: string, audience: string) => `${folder}/${OUT}/${audience}/site.json`;

/** The finished site of the last build. */
export function loadRelease(folder: string, audience: string): Release | undefined {
  const file = releaseFile(folder, audience);
  if (!existsSync(file)) return;
  const release: Release = JSON.parse(readFileSync(file, 'utf8'));
  if (release.gigogne !== 1) throw Error(`${file} is of another version of gigogne: build the site again`);
  return release;
}

/** Everything is made before the old site goes: a page that cannot be made leaves the old one there. */
export async function writeSite(folder: string, { releases, drawings, store }: Built, script?: string) {
  const pages = await Promise.all(
    [...releases].map(async ([audience, release]) => ({
      audience,
      json: JSON.stringify(release),
      html: await makePage(release, drawings, { script }),
    })),
  );
  const out = `${folder}/${OUT}`;
  emptyOut(out);
  writeFileSync(`${out}/${OURS}`, NOTE);
  for (const { audience, json, html } of pages) {
    mkdirSync(`${out}/${audience}/files`, { recursive: true });
    writeFileSync(`${out}/${audience}/site.json`, json);
    writeFileSync(`${out}/${audience}/index.html`, html);
    for (const file of storedFilesIn(json)) store.copyFile(file, `${out}/${audience}/${file}`);
  }
}

/** A picture that was closed since the last build must go. A folder that somebody else made is not touched. */
function emptyOut(out: string) {
  mkdirSync(out, { recursive: true });
  const there = readdirSync(out);
  if (!there.length) return;
  const isOurs =
    there.includes(OURS) && readFileSync(`${out}/${OURS}`, 'utf8').startsWith('# Made by gigogne');
  if (!isOurs) throw Error(`${out} holds files that gigogne did not make: move them, or rename that folder`);
  for (const name of there) rmSync(`${out}/${name}`, { recursive: true });
}
