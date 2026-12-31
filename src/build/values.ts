// Values: what a mark, a table or a source gives, checked against what was declared.
import type { Fields } from '../index.ts';
import type { Tell } from './report.ts';

export const list = <T>(value: T | T[] | undefined | null): T[] =>
  value == null ? [] : Array.isArray(value) ? value : [value];

/** "a, b" gives two words. */
export const commaList = (text: string | undefined): string[] => (text ? text.split(/\s*,\s*/) : []);

/** The end of an address, made of a title. */
export const slug = (title: string): string =>
  title
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '') || 'x';

/** Any text can be an id: only what would cut an address in two is written another way. */
export const inAddress = (id: string): string =>
  id.replace(/[\s#?%<>"'`|\\]/g, c => {
    const encoded = encodeURIComponent(c);
    return encoded === c ? `%${c.charCodeAt(0).toString(16)}` : encoded;
  });

/** " leave the pump supplier ": without accents, signs or capitals, and a space around each word. */
export function bareWords(text: string): string {
  const plain = text.normalize('NFKD').replace(/[\p{M}\u200b\u00ad]/gu, '');
  return ` ${(plain.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).join(' ')} `;
}

/** "leave%20us.md" is the file "leave us.md". */
export function decoded(path: string): string {
  try {
    return decodeURIComponent(path);
  } catch {
    // It has a "%" of its own.
    return path;
  }
}

/** Is it a link that a browser may follow, and not one that runs? */
export const isSafeUrl = (url: string): boolean =>
  // biome-ignore lint/suspicious/noControlCharactersInRegex: a browser skips them, so "java\nscript:" runs.
  !/^(javascript|data|vbscript|blob|file|about|filesystem):/i.test(url.replace(/[\u0000-\u0020]/g, ''));

const unknownName = (name: string, known: string[]) =>
  `nothing is called "${name}" here${known.length ? `: there is ${known.join(', ')}` : ''}`;

/** A word we do not know is refused everywhere: it may mean something one day. */
export function onlyKeys(what: string, value: object, known: string[], tell: Tell) {
  for (const key of Object.keys(value))
    if (!known.includes(key)) tell(`${what} has no "${key}": there is ${known.join(', ')}`);
}

const TYPE_NAMES = { text: 'a text', number: 'a number', date: 'a date, "2026-12-31"', link: 'a link' };
const DATE = /^\d{4}-\d\d-\d\d(T[\d:.]+(Z|[+-]\d\d:?\d\d)?)?$/;

function hasType(type: Fields[string], value: unknown): boolean {
  if (type === 'number') return Number.isFinite(value);
  if (typeof value !== 'string') return false;
  if (type === 'date') return DATE.test(value) && !Number.isNaN(Date.parse(value));
  return type === 'text' || isSafeUrl(value);
}

/**
 * Keeps the fields that hold, and says a word about each that does not. `written`: they come from a page, as text.
 * A link is always a list.
 */
export function checkFields(
  declared: Fields = {},
  given: Record<string, unknown> = {},
  tell: Tell,
  written = false,
): Record<string, unknown> {
  const kept: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(given ?? {})) {
    const type = Object.hasOwn(declared, name) ? declared[name] : undefined;
    if (!type) {
      tell(unknownName(name, Object.keys(declared)));
      continue;
    }
    if (value == null || value === '') continue;
    let all: unknown[] = [value];
    if (type === 'link') all = written ? commaList(String(value)) : list(value);
    else if (type === 'number' && written) all = [Number(value)];
    const wrong = all.findIndex(v => !hasType(type, v));
    if (wrong >= 0)
      tell(`"${name}" is ${JSON.stringify(written ? value : all[wrong])}, not ${TYPE_NAMES[type]}`);
    else if (all.length) kept[name] = type === 'link' ? all : all[0];
  }
  return kept;
}

/** The options of a mark: each is given, and no other. */
export function checkOptions(declared: string[] = [], given: Record<string, string>, tell: Tell) {
  for (const name of Object.keys(given)) if (!declared.includes(name)) tell(unknownName(name, declared));
  for (const name of declared) if (!given[name]) tell(`"${name}" is missing`);
}
