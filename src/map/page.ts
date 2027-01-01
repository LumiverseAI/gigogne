// The map of one finished site, as one page of the web. It asks nothing to anybody: its code, its words and its font
// are in it, its pictures are beside it, and a browser refuses to let it call another machine.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build as bundle } from 'esbuild';
import type { RootContent } from 'mdast';
import { endOf, parseMarkdown, startOf } from '../build/markdown.ts';
import { moduleFile } from '../build/module-file.ts';
import { everyCard, type Release, type ReleaseCard } from '../release.ts';
import type { PageCard, PageData } from './data.ts';
import { escapeHtml } from './escape.ts';
import { blockHtml, lineHtml, linkAttributes, textOf } from './html.ts';

/** `script`: a piece of code of the program that serves the page, to load it again when it changes. */
export async function makePage(
  release: Release,
  drawings: Map<string, string>,
  { script = '' } = {},
): Promise<string> {
  const code = (await bundleCode(release, drawings)) + script;
  const data = forScript(JSON.stringify(pageData(release)));
  const parts: Record<string, string> = {
    LANGUAGE: escapeHtml(release.language),
    TITLE: escapeHtml(release.title),
    SUMMARY: escapeHtml(textOf(release.card.summary)),
    POLICY: policy(code, !!script),
    STYLE: fonts() + asset('style.css'),
    DATA: data,
    CODE: code,
  };
  return asset('page.html').replace(/\{\{(\w+)\}\}/g, (_, name: string) => parts[name] ?? '');
}

const asset = (name: string) => readFileSync(new URL(name, import.meta.url), 'utf8');

/** Inside a script nothing may look like its end: in JSON, a letter may be written by its number. */
const forScript = (json: string) => json.replaceAll('<', '\\u003c');

/** What the page may do. Its drawings are somebody's code: they cannot send what they show, nor load anything. */
function policy(code: string, isLive: boolean): string {
  const hash = createHash('sha256').update(code).digest('base64');
  return [
    "default-src 'none'",
    `script-src 'sha256-${hash}' 'wasm-unsafe-eval'`,
    "style-src 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "media-src 'self' data: blob:",
    'font-src data:',
    'worker-src blob:',
    `connect-src data: blob:${isLive ? " 'self'" : ''}`,
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ');
}

function fonts(): string {
  const folder = dirname(createRequire(import.meta.url).resolve('@fontsource/barlow/package.json'));
  return [400, 500, 600, 700]
    .map(weight => {
      const data = readFileSync(`${folder}/files/barlow-latin-${weight}-normal.woff2`).toString('base64');
      return `@font-face{font-family:Barlow;font-weight:${weight};src:url(data:font/woff2;base64,${data})}`;
    })
    .join('');
}

/** The map, with the drawings that this site uses and no other: the name of one may tell what is hidden. */
async function bundleCode(release: Release, drawings: Map<string, string>): Promise<string> {
  const used = new Set(everyCard(release.card).flatMap(card => card.drawing?.name ?? []));
  const app = moduleFile(new URL('./client/app.ts', import.meta.url));
  const imports = [...used].map((name, i) => `import * as d${i} from ${JSON.stringify(drawings.get(name))};`);
  const modules = [...used].map((name, i) => `${JSON.stringify(name)}: d${i}`);
  const contents = [
    `import { start } from ${JSON.stringify(app)};`,
    ...imports,
    `start({ ${modules.join(', ')} });`,
  ].join('\n');

  const { outputFiles } = await bundle({
    stdin: { contents, resolveDir: dirname(fileURLToPath(import.meta.url)), loader: 'js' },
    bundle: true,
    minify: true,
    write: false,
    format: 'iife',
    target: 'es2023',
    legalComments: 'inline',
    logLevel: 'silent',
    loader: Object.fromEntries(
      ['.glb', '.png', '.jpg', '.svg', '.webp', '.woff2'].map(end => [end, 'dataurl' as const]),
    ),
  });
  return outputFiles[0]!.text.replaceAll('</script', '<\\/script');
}

function pageData(release: Release): PageData {
  const capital = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);
  return {
    title: release.title,
    language: release.language,
    asks: release.asks,
    choices: Object.entries(release.choices).map(([name, options]) => ({
      name,
      options: options.map(option => ({ name: option, label: capital(option) })),
    })),
    colors: release.colors ?? {},
    card: tellWhereSaid(pageCard(release.card, false, release.language)),
  };
}

/** So many pages that speak of a card are named on it. */
const MOST_SAID = 5;

/**
 * Who comes to a class, or to a ticket, is told which pages explain it: those whose words lead to it. Made of what
 * this audience reads, so it names nothing hidden.
 */
function tellWhereSaid(root: PageCard): PageCard {
  const cards = new Map<string, PageCard>();
  const visit = (card: PageCard) => {
    cards.set(card.address, card);
    card.cards.forEach(visit);
  };
  visit(root);
  const pageOf = (address: string) => address.split('#')[0]!;
  const saidIn = new Map<PageCard, Set<PageCard>>();
  for (const card of cards.values()) {
    if (card.brought || card === root) continue;
    for (const [, address] of `${card.summary.html}${card.body.html}`.matchAll(/href="#\/([^"]+)"/g)) {
      const target = cards.get(decodeURI(address!));
      const page = cards.get(pageOf(card.address));
      if (!target?.brought || !page || page.address === pageOf(target.address)) continue;
      saidIn.set(target, (saidIn.get(target) ?? new Set()).add(page));
    }
  }
  for (const [card, pages] of saidIn) {
    const links = [...pages]
      .slice(0, MOST_SAID)
      .map(({ address, title }) => `<a ${linkAttributes(`#${address}`)}>${escapeHtml(title)}</a>`);
    card.body.html += `<p class="said"><span></span> ${links.join(', ')}</p>`;
  }
  return root;
}

/** `isInBrought`: the card around it says already when it was read. */
function pageCard(card: ReleaseCard, isDrawn: boolean, language: string, isInBrought = false): PageCard {
  const { address, label, title, state, look, names, same } = card;
  const { body, picture } = card.drawing ? { body: card.body } : withoutPicture(card.body);
  const drawing = picture ? { name: '', cards: [], picture } : card.drawing;
  const drawn = isDrawn || !!card.drawing;
  return {
    address,
    kind: card.kind.split('/').at(-1)!,
    label,
    title,
    summary: { html: lineHtml(card.summary), text: textOf(card.summary) },
    body: { html: bodyHtml({ ...card, body }, language, !isInBrought), text: textOf(body) },
    ...(drawn && { markdown: { summary: card.summary, body: card.body } }),
    fields: fieldValues(card),
    state,
    look,
    for: card.for,
    names,
    same,
    drawing,
    ...(card.brought && { brought: { day: dayIn(language, card.brought.at), isOld: !!card.brought.old } }),
    cards: card.cards.map(inside => pageCard(inside, drawn, language, !!card.brought)),
  };
}

/** A picture that has a line for itself is what one sees of the card, from far as from near: the first one. */
function withoutPicture(body: string): { body: string; picture?: string } {
  if (!body.includes('![')) return { body };
  const isAlone = (node: RootContent) =>
    node.type === 'paragraph' && node.children.length === 1 && node.children[0]!.type === 'image';
  const found = parseMarkdown(body).children.find(isAlone);
  const picture = found && blockHtml(body.slice(startOf(found), endOf(found))).replace(/^<p>|<\/p>$/g, '');
  if (!picture?.startsWith('<')) return { body };
  return { body: (body.slice(0, startOf(found!)) + body.slice(endOf(found!))).trim(), picture };
}

/** "2026-12-31T16:39:18Z" is "December 31, 2026", in the words of the reader. */
const dayIn = (language: string, date: string): string =>
  new Date(date).toLocaleDateString(language, { dateStyle: 'long', timeZone: 'UTC' });

/** Its words, then its fields, then the button to where it lives, and the day when it was read. */
function bodyHtml({ body, fields, url, brought }: ReleaseCard, language: string, saysDay: boolean): string {
  const rows = [...Map.groupBy(fields, field => field.label)].map(([label, values]) => {
    const shown = values.map(({ type, value, to }) => {
      const words = escapeHtml(type === 'date' ? dayIn(language, value) : value);
      const address = to === undefined ? (/^https?:/.test(value) && type === 'link' ? value : '') : `#${to}`;
      return address ? `<a ${linkAttributes(address)}>${words}</a>` : words;
    });
    return `<tr><th>${escapeHtml(label)}</th><td>${shown.join(', ')}</td></tr>`;
  });
  const table = rows.length ? `<table class="fields">${rows.join('')}</table>` : '';
  const button = url ? `<a class="open" ${linkAttributes(url)}></a>` : '';
  const day = brought && saysDay ? `<span class="brought${brought.old ? ' old' : ''}"></span>` : '';
  const foot = button || day ? `<p class="foot">${button}${day}</p>` : '';
  return blockHtml(body) + table + foot;
}

/** The fields as a drawing reads them: a number is a number, and a link is a list of addresses. */
function fieldValues({ fields }: ReleaseCard): PageCard['fields'] {
  return Object.fromEntries(
    [...Map.groupBy(fields, field => field.name)].map(([name, all]) => {
      const [{ type, value }] = all as [ReleaseCard['fields'][number]];
      if (type === 'link') return [name, all.map(field => field.to ?? field.value)];
      return [name, type === 'number' ? Number(value) : value];
    }),
  );
}
