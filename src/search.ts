// A search without a server: a word matches from its first letters, a wrong letter is forgiven, and accents do not
// count.
const SMALL_WORDS = new Set(
  [
    'a an and are at be by can do does for from how i in is it my of on or that the this to was what when where',
    'which who why with you your',
    'au aux ce ca c d dans de des du elle en est et il je l la le les ma mes mon ne on ou par pas pour qu que quel',
    'quelle qui quoi s sa se ses son sur ta tes ton un une vous y',
  ]
    .join(' ')
    .split(' '),
);

const withoutAccents = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '');
/** "PlacedRows" is found by "rows" too. */
const wordsOf = (text: string): string[] =>
  withoutAccents(text)
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .match(/[\p{L}\p{N}]+/gu) ?? [];

/** The words that count in a question. When there are only small ones, they count. */
export function wordsAsked(question: string): string[] {
  const all = wordsOf(question);
  const kept = all.filter(word => !SMALL_WORDS.has(word));
  return kept.length ? kept : all;
}

/** Cuts a text in parts: those that the question names are marked. */
export function matchingParts(text: string, question: string): { text: string; isMatch: boolean }[] {
  const asked = wordsAsked(question).filter(word => word.length > 1);
  return text.split(/([\p{L}\p{N}]+)/u).map(part => {
    const word = withoutAccents(part).toLowerCase();
    return { text: part, isMatch: asked.some(a => word.startsWith(a)) };
  });
}

export interface Searchable {
  title: string;
  summary: string;
  body: string;
  /** Its kind and its other names. */
  names: string;
  /** How much it counts beside the others. */
  weight: number;
}

/**
 * A question that the authors promise to answer comes first. What a source brought counts for half: anybody may have
 * written it, and saying the same words again does not bring it to the top.
 */
export const WORTH = { question: 1.5, written: 1, brought: 0.5 };

const WEIGHTS = { title: 8, summary: 3, names: 2, body: 1 };
/** A word that is there many times does not count for ever. */
const MOST = 14;

/** Returns the items that answer a question, the best first. */
export function makeSearch<T extends Searchable>(items: T[]): (question: string) => T[] {
  /** For each word, the items that have it, and how much it counts there. */
  const index = new Map<string, Map<number, number>>();
  const add = (word: string, item: number, weight: number) => {
    const at = index.get(word) ?? new Map<number, number>();
    index.set(word, at);
    at.set(item, Math.min(Math.max(at.get(item) ?? 0, weight) + 0.5, MOST));
  };
  for (const [i, item] of items.entries()) {
    for (const part of ['body', 'summary', 'names', 'title'] as const)
      for (const word of wordsOf(item[part])) add(word, i, WEIGHTS[part]);
    add(item.title.toLowerCase(), i, MOST);
  }
  const vocabulary = [...index.keys()].sort();

  return question => {
    const words = new Set([...wordsAsked(question), question.trim().toLowerCase()].filter(Boolean));
    const scores = new Map<number, { score: number; hits: number }>();
    for (const word of words) {
      const best = new Map<number, number>();
      for (const [found, share] of matches(word, vocabulary)) {
        const at = index.get(found)!;
        const rarity = Math.log(1 + items.length / at.size);
        for (const [i, weight] of at) best.set(i, Math.max(best.get(i) ?? 0, weight * share * rarity));
      }
      for (const [i, score] of best) {
        const known = scores.get(i) ?? { score: 0, hits: 0 };
        scores.set(i, { score: known.score + score, hits: known.hits + 1 });
      }
    }
    // An item that has two words of the question is worth more than one that has the same word twice.
    const ranked = [...scores]
      .map(([i, { score, hits }]) => ({ item: items[i]!, score: score * hits * items[i]!.weight }))
      .sort((a, b) => b.score - a.score);
    return ranked.filter(({ score }) => score > ranked[0]!.score * 0.2).map(({ item }) => item);
  };
}

/** The words of the site that a word of the question means, and how surely. */
function matches(word: string, vocabulary: string[]): [found: string, share: number][] {
  const found = startingWith(word, vocabulary).map(w => [w, w === word ? 1.7 : 1] as [string, number]);
  // "grinding" also finds "grinds".
  if (word.length > 5) for (const w of startingWith(word.slice(0, -2), vocabulary)) found.push([w, 0.6]);
  if (found.length || word.length < 4) return found;
  const allowed = word.length > 6 ? 2 : 1;
  return vocabulary.filter(w => mistakesBetween(word, w) <= allowed).map(w => [w, 0.6]);
}

function startingWith(start: string, vocabulary: string[]): string[] {
  let [low, high] = [0, vocabulary.length];
  while (low < high) {
    const middle = (low + high) >> 1;
    if (vocabulary[middle]! < start) low = middle + 1;
    else high = middle;
  }
  let end = low;
  while (vocabulary[end]?.startsWith(start)) ++end;
  return vocabulary.slice(low, end);
}

/** How many letters to add, to take away or to change between two words (V. Levenshtein, 1966). */
export function mistakesBetween(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return Number.POSITIVE_INFINITY;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; ++i) {
    const next = [i];
    for (let j = 1; j <= b.length; ++j)
      next.push(Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1)));
    row = next;
  }
  return row[b.length]!;
}
