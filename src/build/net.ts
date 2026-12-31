// A net under the locks: a source may copy the words of a hidden card in an open one, "Last closed: <a hidden title>".
//
// What each open card says is compared with what the sources hide. The card that tells stays inside. It is only a
// net: it finds a copy, not a hint, and SECURITY.md says what goes through it.
import type { ReleaseCard } from '../release.ts';
import { everyCard } from '../release.ts';
import { type Draft, isOurs } from './draft.ts';
import { wordsIn } from './markdown.ts';
import type { Report } from './report.ts';
import type { Tree } from './tree.ts';
import { bareWords } from './values.ts';

/** Shorter titles are too common: "To do" is no secret. */
const TITLE_WORDS = 4;
/** So many words in a row are a copy. */
const COPIED_WORDS = 10;
/** What so many open cards say is a form that everybody fills, "I have searched the existing issues". */
const FORM = 3;

/** Returns whether a card was taken away from this audience: its site must then be finished again. */
export function closeWhatTells(finished: ReleaseCard, audience: string, tree: Tree, report: Report): boolean {
  const cards = [...tree.cards.values()];
  const isOpen = (card: Draft) => tree.isOpenTo(card, audience);
  const theirs = cards.filter(card => !isOurs(card));
  const hidden = theirs.filter(card => !isOpen(card));
  if (!hidden.length || hidden.length === theirs.length) return false;

  const said = new Map(everyCard(finished).map(card => [tree.cards.get(card.address)!, wordsOf(card)]));
  const clues = hidden.flatMap(cluesOf);
  const sayers = whoSays(new Set(clues.map(clue => clue.start)), theirs.filter(isOpen), said);
  // The author of a page may say what they want.
  const saidByUs = cards.filter(card => isOurs(card) && isOpen(card)).map(card => said.get(card) ?? '');
  const ourWords = saidByUs.join('|');

  let closed = false;
  // A title that is open somewhere is no secret. A card that is closed here may have been the only one that had it:
  // the others are then looked at again.
  for (let isDone = false; !isDone; ) {
    isDone = true;
    const open = theirs.filter(isOpen);
    const titles = new Set(open.filter(card => !card.isPart).map(card => bareWords(card.title)));
    const headings = new Set(open.map(card => bareWords(card.title)));
    for (const { secret, words, start, of } of clues) {
      if ((of === 'title' && titles.has(words)) || (of === 'heading' && headings.has(words))) continue;
      const isTold = (card: Draft) =>
        isOpen(card) &&
        // Two services may hold the same text, one open and one not: only a title is compared between them.
        (of !== 'text' || card.origin!.source === secret.origin!.source) &&
        said.get(card)!.includes(words);
      const enough = of === 'title' ? Number.POSITIVE_INFINITY : FORM;
      const tellers = [...(sayers.get(start) ?? []).values().filter(isTold).take(enough)];
      if (!tellers.length || tellers.length === enough || ourWords.includes(words)) continue;
      for (const card of tellers) {
        [closed, isDone] = [true, false];
        tree.close(card, audience);
        const address = tree.addressOf(secret);
        report.warn(
          card.at,
          `it says the words of "${address}", which "${audience}" may not see: it stays inside`,
        );
      }
    }
  }
  return closed;
}

/** Everything that a finished card says, in one piece; then once more without what is only in its links and tags. */
function wordsOf({ address, title, summary, body, url = '', names = [], fields }: ReleaseCard): string {
  const text = `${title} ${summary} ${body}`;
  const shown = text.replace(/\]\([^)]*\)/g, ']').replace(/\\?<[^>]*>/g, ' ');
  return [text, shown, address, url, ...names, ...fields.map(field => field.value)].map(wordsIn).join('|');
}

const split = (words: string) => words.trim().split(' ');
const runsOf = (words: string[], length: number): string[] =>
  words.slice(length - 1).map((_, i) => words.slice(i, i + length).join(' '));

interface Clue {
  secret: Draft;
  words: string;
  /** Its first words, or all of them: only the cards that say them are compared in full. */
  start: string;
  of: 'title' | 'heading' | 'text';
}

/** What nobody writes by chance: its title, and every run of words of its text. */
function cluesOf(secret: Draft): Clue[] {
  const title = bareWords(secret.title);
  const start = split(title).slice(0, TITLE_WORDS).join(' ');
  const runs = [secret.summary, secret.body].flatMap(text => runsOf(split(wordsIn(text)), COPIED_WORDS));
  const clues = runs.map((run): Clue => ({ secret, words: ` ${run} `, start: run, of: 'text' }));
  if (split(title).length >= TITLE_WORDS)
    clues.push({ secret, words: title, start, of: secret.isPart ? 'heading' : 'title' });
  return clues;
}

/** The cards that say each of these runs of words. */
function whoSays(runs: Set<string>, cards: Draft[], said: Map<Draft, string>): Map<string, Set<Draft>> {
  const sayers = new Map<string, Set<Draft>>();
  for (const card of cards)
    for (const part of said.get(card)?.split('|') ?? [])
      for (const length of [TITLE_WORDS, COPIED_WORDS])
        for (const run of runsOf(split(part), length)) {
          if (!runs.has(run)) continue;
          const who = sayers.get(run);
          if (who) who.add(card);
          else sayers.set(run, new Set([card]));
        }
  return sayers;
}
