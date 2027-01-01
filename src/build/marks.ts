// A mark: an invisible comment, just above the one thing it speaks of.
//
//   <!-- @issue #noise since=2.1 access=public -->
//   ## It whistles in the morning
//
// A mark may have been written to close the thing below it. So a mistake in it closes that thing, whatever the
// mistake is; and a mark that is above nothing closes its whole page.
import { type Names, PLAIN } from './names.ts';
import type { Report } from './report.ts';

export interface Mark {
  name: string;
  id?: string;
  options: Record<string, string>;
  at: string;
  /** Something in it is wrong. */
  isWrong: boolean;
}

const PART = /#([\p{L}\p{N}_-]+)|([\p{L}\p{N}_-]+)=(?:"([^"]*)"|([^\s"]+))/gu;
const EXAMPLE = '<!-- @plain access=internal -->';

/** Only pairs, "acess=internal": a mark that lost its name. */
const PAIRS = /^(?:#\S+\s+)?(?:[\p{L}\p{N}_-]+\s*=\s*(?:"[^"]*"|[^\s"]+)(?:\s+|$))+$/u;
/** The words of a head, among others. */
const LOCKING = /\baccess=|^access\s*[:=]|^draft\s*[:=]\s*(true|yes)\b/i;
/** What other tools and people write after the same sign. */
const NOTES = new Set(['format', 'noformat', 'prettier', 'noprettier', 'generated', 'todo', 'fixme']);

/** "@issue #noise since=2.1" in three pieces: the sign, the name and the rest. */
function cut(comment: string) {
  const words = comment.replace(/^<!--\s*/, '').replace(/\s*(-->)?$/, '');
  const [, sign, name = '', rest = ''] = /^(@?)\s*([\p{L}\p{N}_/-]*)\s*([\s\S]*)$/u.exec(words)!;
  return { words, isSigned: !!sign, name, rest };
}

/** Why a comment is no mark, although it seems that somebody meant one; or that it is one, or an ordinary comment. */
function readingOf(comment: string, names: Names): 'mark' | 'comment' | { wrong: string } {
  const { words, isSigned, name, rest } = cut(comment);
  const isLock = (text: string) => names.locks.has(text.toLowerCase().replace(/ only$/, ''));
  // "issue #12 must be closed first" speaks of a ticket.
  const hasParts = /^(#(?!\d+\s+[^\s=]+(\s|$))|[\p{L}\p{N}_-]+\s*=)/u.test(rest);
  const isKnown = names.knows(name);
  const isNear = name !== '' && names.near(name).length > 0;
  const [, colon, value = ''] = /^([:=]?)\s*([\s\S]*)$/.exec(rest)!;

  // "@ada please check" speaks to somebody. "@isue", "@foo access=public" and "@plian internal" are marks.
  if (isSigned && name) {
    if (!rest) return isKnown || !NOTES.has(name.toLowerCase()) ? 'mark' : 'comment';
    if (hasParts || isNear || isLock(name) || isLock(value)) return 'mark';
  }
  // "(@issue)", "@@issue", "note: @issue #noise".
  const inside = [...words.matchAll(/(?<![\p{L}\p{N}.])[@＠]([\p{L}\p{N}_/-]+)/gu)].map(
    ([, found]) => found!,
  );
  if (inside.some(found => names.knows(found))) return { wrong: 'nothing goes before the "@" of a mark' };
  // "internal", "access internal", "plain internal", "visibility: internal", "kind: planned".
  const isClosing = isLock(value) && (colon || isKnown || name.toLowerCase() === 'access');
  const isNamed = !!colon && names.knows(value);
  if (isLock(words) || isClosing || isNamed || PAIRS.test(words) || LOCKING.test(words))
    return { wrong: `a mark begins with "@" and a name: ${EXAMPLE}` };
  if (rest ? isNear && hasParts : isKnown && name.toLowerCase() !== PLAIN.name)
    return { wrong: `a mark begins with "@": @${name}` };
  return 'comment';
}

/** Does a comment try to be a mark? It is told when it stands where no mark is read. */
export const looksLikeMark = (comment: string, names: Names): boolean =>
  readingOf(comment, names) !== 'comment';

/** Nothing, when it is an ordinary comment. */
export function readMark(comment: string, at: string, names: Names, report: Report): Mark | undefined {
  const reading = readingOf(comment, names);
  if (reading === 'comment') return undefined;
  const { name, rest } = cut(comment);
  const mark: Mark = { name, options: Object.create(null), at, isWrong: false };
  const wrong = (message: string) => {
    report.error(at, message);
    mark.isWrong = true;
  };
  if (reading !== 'mark') {
    wrong(reading.wrong);
    return { ...mark, name: PLAIN.name };
  }

  const left = rest
    .replace(PART, (_, id, option, quoted, plain = '') => {
      const value = quoted ?? plain;
      if (id ? mark.id : option in mark.options) wrong(`"${id ? `#${id}` : option}" is there twice, or more`);
      else if (id) mark.id = id;
      else if (!value.trim()) wrong(`"${option}" is empty`);
      else if (/,[\p{L}\p{N}_-]+=/u.test(plain))
        wrong(`"${plain}" could be two things: write a space, or quotes`);
      else mark.options[option] = value;
      return '';
    })
    .trim();
  if (left) wrong(`"${left}" means nothing in a mark: write name=value, or name="two words"`);
  return mark;
}
