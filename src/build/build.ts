// Makes a site: reads its pages, asks its sources, puts every card in its place, and finishes one site for each
// audience.
import { existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import type { Site } from '../index.ts';
import type { Release } from '../release.ts';
import { Audiences } from './audiences.ts';
import { everyDraft } from './draft.ts';
import { Finisher } from './finish.ts';
import { Links } from './links.ts';
import { moduleFile } from './module-file.ts';
import { fullName, Names } from './names.ts';
import { closeWhatTells } from './net.ts';
import { realTransport, type Transport } from './network.ts';
import { DOCS, readPages } from './pages.ts';
import { Report } from './report.ts';
import { isAsked, Sources } from './sources.ts';
import { Store } from './store.ts';
import { Tree } from './tree.ts';
import { Views } from './views.ts';

export interface BuildOptions {
  /** Calls no source: shows what each brought last time. */
  offline?: boolean;
  transport?: Transport;
}

export interface Built {
  report: Report;
  /** By audience. Empty when the site itself cannot be read. */
  releases: Map<string, Release>;
  /** The module of each drawing, by its names in the company and outside. It is a path of this machine: it is in no finished site. */
  drawings: Map<string, string>;
  store: Store;
}

const CONFIGS = ['gigogne.config.ts', 'gigogne.config.js', 'gigogne.config.mjs'];

/** `folder` holds the settings, and the pages in docs/. */
export async function build(folder: string, options: BuildOptions = {}): Promise<Built> {
  const report = new Report();
  const store = new Store(folder);
  const nothing: Built = { report, store, releases: new Map(), drawings: new Map() };

  const site = await readSettings(folder, report);
  if (!site) return nothing;
  const language = site.language ?? 'en';
  const names = new Names(site, report);
  const audiences = new Audiences(site, report);
  if (!existsSync(`${folder}/${DOCS}`))
    report.broke(`${DOCS}/`, 'the site has no pages: write docs/index.md');
  if (report.broken.length) return nothing;

  const pages = readPages(folder, names, language, report);
  const { transport = realTransport, offline = false } = options;
  const sources = new Sources(folder, site, names, audiences, store, report, transport, offline);
  const marks = [...pages.values()].flatMap(page => everyDraft(page.card)).filter(isAsked);
  await Promise.all(marks.map(mark => sources.fill(mark)));

  const choices = new Set(Object.values(site.choices ?? {}).flat());
  const tree = new Tree(site.title, pages, audiences, choices, report);
  const links = new Links(tree, pages, folder, store, report);
  const views = new Views(site.title, names, tree, links, audiences, report);
  const finisher = new Finisher(site, language, pages, names, tree, links, views, audiences, report);

  const releases = new Map(audiences.all.map(audience => [audience, finisher.finish(audience)]));
  links.stopTelling();
  for (const [audience, { card }] of releases)
    if (closeWhatTells(card, audience, tree, report)) releases.set(audience, finisher.finish(audience));

  const drawings = new Map(
    names.drawings.flatMap(d =>
      [fullName(d), names.outside(d)].map(name => [name, moduleFile(d.drawing.file)]),
    ),
  );
  return { report, store, releases, drawings };
}

async function readSettings(folder: string, report: Report): Promise<Site | undefined> {
  const file = CONFIGS.find(name => existsSync(`${folder}/${name}`));
  if (!file) {
    report.broke(folder, `there is no site here: write ${CONFIGS[0]}`);
    return;
  }
  try {
    const { default: site } = await import(pathToFileURL(`${folder}/${file}`).href);
    if (typeof site === 'object' && site) return site;
    report.broke(file, 'it exports no site: write export default defineSite({ ... })');
  } catch (error) {
    const { message } = error as Error;
    const isOldModule = /\bimport\b.*\bmodule\b|require is not defined|ES module/.test(message);
    const advice = isOldModule ? '. Write "type": "module" in package.json' : '';
    report.broke(file, `it cannot be read: ${message}${advice}`);
  }
  return;
}
