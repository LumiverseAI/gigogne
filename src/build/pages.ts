// The pages of the site: every Markdown file of docs/.
import { globSync, readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { parse as parseYaml } from 'yaml';
import { type Draft, newDraft } from './draft.ts';
import { type Names, PLAIN } from './names.ts';
import type { Report, Tell } from './report.ts';
import { readPageText } from './text.ts';
import { checkFields, decoded, list } from './values.ts';

export const DOCS = 'docs';

export interface Page {
  /** Its file, from docs/: "pump/rotor.md". A link in it starts from there. */
  file: string;
  card: Draft;
  /** The questions it promises to answer, and the link to each answer. */
  asks: { question: string; to: string }[];
}

/** "pump/rotor.md" is the page "pump/rotor". "index.md" is the first page, and "pump/index.md" is the page "pump". */
export const pageId = (file: string): string => file.replace(/\.md$/, '').replace(/(^|\/)index$/, '');

/** Every page by its id, a page before those of its folder. In a folder, the order is that of the links to them. */
export function readPages(folder: string, names: Names, language: string, report: Report): Map<string, Page> {
  const files = globSync('**/*.md', { cwd: `${folder}/${DOCS}` }).map(f => f.replaceAll('\\', '/'));
  const pages = new Map<string, Page>();
  const linksOf = new Map<string, string[]>();
  for (const file of files.sort()) {
    const id = pageId(file);
    const at = `${DOCS}/${file}`;
    const other = pages.get(id);
    if (other) {
      report.error(at, `${DOCS}/${other.file} is the same page: keep one of them`);
      continue;
    }
    const text = readFileSync(`${folder}/${at}`, 'utf8');
    pages.set(id, readPage(text, file, id, names, language, report));
    linksOf.set(
      id,
      [...text.matchAll(/\]\(([^)\s#]+\.md)/g)].map(m =>
        pageId(posix.join(posix.dirname(file), decoded(m[1]!))),
      ),
    );
  }

  const depth = (id: string) => (id ? id.split('/').length : 0);
  const rank = (id: string) => {
    const place = linksOf.get(folderOf(id))?.indexOf(id) ?? -1;
    return place < 0 ? Number.POSITIVE_INFINITY : place;
  };
  const inOrder = ([a]: [string, Page], [b]: [string, Page]) => {
    const [x, y] = [rank(a), rank(b)];
    return depth(a) - depth(b) || (x === y ? a.localeCompare(b) : x - y);
  };
  return new Map([...pages].sort(inOrder));
}

/** The page around a page: "pump" for "pump/rotor", and the first page for "pump". */
export const folderOf = (id: string): string => (id.includes('/') ? id.slice(0, id.lastIndexOf('/')) : '');

function readPage(
  source: string,
  file: string,
  id: string,
  names: Names,
  language: string,
  report: Report,
): Page {
  const at = `${DOCS}/${file}`;
  const card = newDraft(id.split('/').at(-1)!, at);
  // Whatever is wrong in the head of a page may have wanted to close it.
  const wrong = (message: string) => {
    report.error(at, message);
    card.inDoubt = true;
  };
  const { head, text, lines } = splitHead(source, wrong);
  const asks = readHead(card, head, names, wrong);
  readPageText(text, card, lines, names, language, report);
  return { file, card, asks };
}

/** Returns the questions that the page promises to answer. */
function readHead(card: Draft, head: Record<string, unknown>, names: Names, wrong: Tell): Page['asks'] {
  const words = (value: unknown) => list(value).map(String);
  const asText = (value: unknown) =>
    value instanceof Date ? value.toISOString().slice(0, 10) : words(value).join(', ');
  const { access, for: readers, draw, asks, draft, kind: kindName, state, ...others } = head;
  card.access = words(access);
  card.for = words(readers);
  card.draw = names.drawing(draw === undefined ? undefined : asText(draw), wrong);
  card.draft = !!draft;
  if (access !== undefined && !card.access.length)
    wrong('access names nobody: leave it out, and the page is for the company');

  const kind = kindName === undefined ? PLAIN : names.find(asText(kindName), 'kind');
  if (typeof kind === 'string') wrong(kind);
  else {
    const written = Object.fromEntries(Object.entries(others).map(([name, value]) => [name, asText(value)]));
    card.kind = kind;
    card.fields = checkFields(kind.kind.fields, written, wrong, true);
    if (state !== undefined && kind.kind.state)
      wrong(`the state of a "${kind.name}" is worked out: nobody writes it`);
    else if (state !== undefined) card.state = String(state);
  }

  if (asks === undefined) return [];
  if (typeof asks !== 'object' || !asks || Array.isArray(asks)) {
    wrong('asks holds questions, each with a link: "Why is it bitter?": grinder.md');
    return [];
  }
  return Object.entries(asks).map(([question, to]) => ({ question, to: String(to) }));
}

/** Nobody sees what is above a head: empty lines, a comment, the sign that some editors put first. */
const ABOVE = /^\uFEFF?(?:\s|<!--(?:(?!-->)[\s\S])*-->)*(?=---[ \t]*\n)/;
const HEAD = /^---[ \t]*\n(?:([\s\S]*?)\n)?---[ \t]*(?:\n|$)/;

/** An `access` in the first lines of a page: with other lines around, in code, in bold, or below the title. */
const SEEMS_HEAD =
  /^(?:.*\n){0,12}?[ \t>*_`]*(?:access[*_` \t]*[:=][*_` \t]*(?:\[.*\]|["']?[\w-]*["']?)|draft[ \t]*[:=][ \t]*(?:true|yes))[*_` \t]*(?:\n|$)/i;

/** The head of a page is YAML between two lines `---`. Without it the page is closed. */
function splitHead(source: string, wrong: Tell) {
  const file = source.replace(/\r\n?/g, '\n');
  const above = ABOVE.exec(file)?.[0] ?? '';
  const text = file.slice(above.length);
  const nothing = { head: {} as Record<string, unknown>, text, lines: 0 };
  const match = HEAD.exec(text);
  if (!match) {
    if (/^---[ \t]*\n/.test(text)) wrong('its head does not end: write --- below it');
    else if (SEEMS_HEAD.test(text)) wrong('its head goes first, between two lines ---');
    return nothing;
  }
  let head: unknown;
  try {
    // A warning would print what is in the page.
    head = parseYaml(match[1] ?? '', { logLevel: 'error' }) ?? {};
    if (typeof head !== 'object' || Array.isArray(head)) throw Error('it is no list of "name: value"');
  } catch (error) {
    wrong(`its head cannot be read: ${(error as Error).message.split('\n')[0]}`);
    head = {};
  }
  const read = above + match[0];
  return {
    head: head as Record<string, unknown>,
    text: file.slice(read.length),
    lines: read.split('\n').length - 1,
  };
}
