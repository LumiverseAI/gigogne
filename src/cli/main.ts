#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { build } from '../build/build.ts';
import { loadRelease, releaseFile, writeSite } from '../build/write.ts';
import { Library, markdownOf } from '../cards.ts';
import { McpServer } from '../mcp/server.ts';
import type { Release } from '../release.ts';
import { LIVE_SCRIPT, serve } from './dev.ts';
import { sayBuild, sayCheck, sayReleases, sayTree } from './say.ts';

const HELP = `gigogne: documentation you zoom into

  gigogne dev                  show the site on this machine, and make it again when a file changes
  gigogne check                fail when something is wrong: for a pull request. It writes no site
  gigogne build                make the site in out/, one folder for each audience. Publish out/public
  gigogne tree                 list the cards
  gigogne text <address>       print one card
  gigogne find <words>         search the cards
  gigogne mcp                  serve the site to an assistant, over stdio

  --site <folder>   the folder of gigogne.config.ts. Absent: this one
  --as <audience>   public, internal or a group: for dev, tree, text, find and mcp. Absent: internal
  --offline         call no source, and show what each brought last time: for dev, check and build
  --port <number>   for dev. Absent: 4321
  --older <file>    for mcp: the site.json of an older version, to tell what changed
`;

const OPTIONS = {
  site: { type: 'string', default: '.' },
  as: { type: 'string', default: 'internal' },
  port: { type: 'string', default: '4321' },
  older: { type: 'string' },
  offline: { type: 'boolean', default: false },
  live: { type: 'boolean', default: false },
  help: { type: 'boolean', short: 'h', default: false },
  version: { type: 'boolean', short: 'v', default: false },
} as const;

function readArguments() {
  try {
    return parseArgs({ allowPositionals: true, options: OPTIONS });
  } catch (error) {
    console.error(`gigogne: ${(error as Error).message}`);
    process.exit(1);
  }
}

const { values, positionals } = readArguments();
const [command = '', ...words] = positionals;
const folder = resolve(values.site).replaceAll('\\', '/');
const version: string = JSON.parse(
  readFileSync(new URL('../../package.json', import.meta.url), 'utf8'),
).version;

function finished(): Release {
  const release = loadRelease(folder, values.as);
  if (!release) throw Error(`there is no ${releaseFile(folder, values.as)}: run gigogne build first`);
  return release;
}

/** To say what is new. A file that was cut, or made by another version, has nothing to say. */
function lastPublic(): Release | undefined {
  try {
    return loadRelease(folder, 'public');
  } catch {
    return undefined;
  }
}

const commands: Record<string, () => void | Promise<void>> = {
  dev() {
    const port = Number(values.port);
    if (!Number.isInteger(port) || port < 1 || port > 65_535) throw Error(`"${values.port}" is no port`);
    return serve(folder, values.as, port, values.offline);
  },
  async check() {
    if (!sayCheck(await build(folder, { offline: values.offline }))) process.exitCode = 1;
  },
  async build() {
    const built = await build(folder, { offline: values.offline });
    sayBuild(built);
    if (built.report.broken.length) process.exitCode = 1;
    else {
      const before = lastPublic();
      await writeSite(folder, built, values.live ? LIVE_SCRIPT : undefined);
      sayReleases(built.releases, before);
    }
  },
  tree: () => sayTree(finished().card),
  text() {
    const card = new Library(finished()).at(words[0] ?? '');
    if (!card) throw Error(`no card has the address "${words[0]}"`);
    const inside = card.cards.map(c => `- ${c.title} (${c.address})`).join('\n');
    console.log([`# ${card.title}`, markdownOf(card), inside].filter(Boolean).join('\n\n'));
  },
  find() {
    const found = new Library(finished()).find(words.join(' ')).slice(0, 10);
    console.log(found.map(card => `${card.title}   ${card.address}`).join('\n') || 'nothing found');
  },
  mcp() {
    const older = values.older && JSON.parse(readFileSync(values.older, 'utf8'));
    return new McpServer(version, finished(), older).listen();
  },
};

const run = commands[command];
if (values.version) console.log(version);
else if (!run || values.help) {
  console.log(HELP);
  if (!run && !values.help) process.exitCode = 1;
} else {
  try {
    await run();
  } catch (error) {
    console.error(`gigogne ${command}: ${(error as Error).message}`);
    process.exitCode = 1;
  }
}
