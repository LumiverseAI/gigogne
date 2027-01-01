// Asks each source for its cards. An extension only has what this file hands to it.
import { globSync, readFileSync } from 'node:fs';
import type { Card, ReadContext, Site } from '../index.ts';
import { type Audiences, NOBODY } from './audiences.ts';
import { type Draft, newDraft, type Origin } from './draft.ts';
import { fullName, type Names } from './names.ts';
import { Network, type Transport } from './network.ts';
import type { Report } from './report.ts';
import type { Answer, Store } from './store.ts';
import { readSourceText } from './text.ts';
import { checkFields, isSafeUrl, list } from './values.ts';

/** A source that says nothing for so long is given up. */
const SILENCE_MS = 60_000;
/**
 * An answer that lost more than half of its cards is not believed: a service often answers less, and rarely fails.
 * When fewer than these are gone, the work may just be done.
 */
const ENOUGH_TO_DOUBT = 5;

const CARD_KEYS = [
  'id',
  'title',
  'summary',
  'body',
  'url',
  'names',
  'access',
  'kind',
  'state',
  'fields',
  'cards',
] satisfies (keyof Card)[];

type Asked = Draft & { asks: NonNullable<Draft['asks']> };
export const isAsked = (card: Draft): card is Asked => !!card.asks;

export class Sources {
  readonly #folder: string;
  readonly #site: Site;
  readonly #names: Names;
  readonly #audiences: Audiences;
  readonly #store: Store;
  readonly #report: Report;
  readonly #transport: Transport;
  readonly #offline: boolean;

  constructor(
    folder: string,
    site: Site,
    names: Names,
    audiences: Audiences,
    store: Store,
    report: Report,
    transport: Transport,
    offline: boolean,
  ) {
    this.#folder = folder;
    this.#site = site;
    this.#names = names;
    this.#audiences = audiences;
    this.#store = store;
    this.#report = report;
    this.#transport = transport;
    this.#offline = offline;
  }

  /** Puts in the card of a mark what its source brings. */
  async fill(mark: Asked) {
    const answer = await this.#answer(mark);
    if (!answer) return;
    const { source } = mark.asks;
    const origin: Origin = {
      source: fullName(source),
      at: answer.at,
      ...(answer.old && { old: true }),
    };
    mark.origin = origin;
    const drafts = new SourceCards(mark, origin, this.#names, this.#audiences, this.#report);
    for (const card of answer.cards) drafts.add(card, mark);
  }

  /** The cards of today or, when the source fails, those of the last time it worked. */
  async #answer(mark: Asked): Promise<(Answer & { old?: true }) | undefined> {
    const name = `@${fullName(mark.asks.source)}`;
    const file = this.#store.answerFile(fullName(mark.asks.source), mark.asks.options);
    const last = this.#store.lastAnswer(file);
    const day = last?.at.slice(0, 10);

    if (this.#offline) {
      if (!last) this.#report.warn(mark.at, `${name} was never read, so its cards are not there`);
      else
        this.#report.warn(
          mark.at,
          `${name} is not read: the cards of ${day} are shown, and what was closed since is still open`,
        );
      return last && { ...last, old: true };
    }

    try {
      const answer = await this.#read(mark);
      const { extension } = mark.asks.source;
      const count = (cards: Card[] = []) =>
        countShown(cards, card => !!this.#names.kindFor(extension, card.kind));
      const [now, before] = [count(answer.cards), count(last?.cards)];
      if (last && before - now >= ENOUGH_TO_DOUBT && now < before / 2) {
        const advice = `delete ${this.#store.folder.split('/').at(-1)}/${file} if this is right`;
        this.#report.warn(
          mark.at,
          `${name} brings ${now} cards, and brought ${before}: those of ${day} are shown, ${advice}`,
        );
        return { ...last, cards: closeWhatIsGone(last.cards, answer.cards, this.#audiences), old: true };
      }
      this.#store.keepAnswer(file, answer);
      return answer;
    } catch (error) {
      const why = (error as Error).message;
      if (!last) this.#report.error(mark.at, `${name} failed, and it never worked before: ${why}`);
      else this.#report.warn(mark.at, `${name} failed, so the cards of ${day} are shown: ${why}`);
      return last && { ...last, old: true };
    }
  }

  async #read({ asks }: Asked): Promise<Answer> {
    const network = new Network(this.#site.hosts, this.#transport);
    let waiting = 0;
    let lastSign = Date.now();
    const ctx: ReadContext = {
      fetch: async (url, init) => {
        ++waiting;
        try {
          return await network.call(url, init);
        } finally {
          --waiting;
          lastSign = Date.now();
        }
      },
      files: async pattern => {
        lastSign = Date.now();
        return this.#files(pattern);
      },
      attach: (name, bytes) => this.#store.keepFile(name, bytes, true),
    };

    let timer: NodeJS.Timeout | undefined;
    const silence = new Promise<never>((_, fail) => {
      timer = setInterval(() => {
        if (!waiting && Date.now() - lastSign > SILENCE_MS)
          fail(Error(`nothing for ${SILENCE_MS / 1000} seconds`));
      }, 1000);
    });
    try {
      const cards = await Promise.race([asks.source.source.read(asks.options, ctx), silence]);
      if (!Array.isArray(cards)) throw Error('it brought no list of cards');
      // What a source keeps in its hands cannot change what was read.
      return { at: new Date().toISOString(), cards: structuredClone(cards) };
    } finally {
      clearInterval(timer);
    }
  }

  #files(pattern: string) {
    const paths = globSync(pattern, { cwd: this.#folder }).map(p => p.replaceAll('\\', '/'));
    for (const path of [pattern, ...paths])
      if (!isInProject(path)) throw Error(`"${path}" is not a file of the project`);
    return paths.sort().map(path => ({
      path,
      text: async () => readFileSync(`${this.#folder}/${path}`, 'utf8'),
      bytes: async () => new Uint8Array(readFileSync(`${this.#folder}/${path}`)),
    }));
  }
}

/** Neither above the folder of the site, nor hidden: a hidden file often holds a password. */
const isInProject = (path: string) => !/^[\\/]|^\w:|(^|[\\/])\./.test(path);

/** The cards inside a card. What is no list holds none, and is told when the card is read. */
const inside = (cards: unknown): Card[] => (Array.isArray(cards) ? cards : []);

/** Plain words on one line. */
const titleOf = (card: Card) =>
  String(card?.title ?? '')
    .replace(/\s+/g, ' ')
    .trim();

/** Why a card is not on the map. `seen`: the ids of those before it. */
function whyLeftOut(card: Card, seen: Set<string>): string | undefined {
  const id = String(card?.id ?? '');
  if (!id || !titleOf(card)) return 'a card without id or title is left out';
  if (seen.has(id)) return 'a second card with this id is left out';
  seen.add(id);
  return undefined;
}

/** How many cards of an answer can be shown: a service that fails may send as many as before, and all empty. */
function countShown(cards: Card[], hasKind: (card: Card) => boolean, seen = new Set<string>()): number {
  const shown = cards.filter(card => !whyLeftOut(card, seen) && hasKind(card));
  return shown.reduce((n, card) => n + countShown(inside(card.cards), hasKind, seen), shown.length);
}

/**
 * The cards of last time, for those who may see them both times: the words are those of last time, and the new answer
 * may have closed some of them. A card that it no longer has stays inside the company.
 */
function closeWhatIsGone(before: Card[], now: Card[], audiences: Audiences): Card[] {
  const accessNow = new Map<string, Card['access']>();
  const note = (card: Card) => {
    // Of two with the same id, the first is the card.
    if (!accessNow.has(String(card?.id))) accessNow.set(String(card?.id), card?.access);
    inside(card?.cards).forEach(note);
  };
  now.forEach(note);
  const readersOf = (access: Card['access']) => audiences.meantBy(namesIn(access, audiences));
  const accessBothTimes = (card: Card): Card['access'] => {
    const next = accessNow.get(String(card?.id));
    const [readers, nextReaders] = [readersOf(card?.access), readersOf(next)];
    if (nextReaders.isSubsetOf(readers)) return next;
    return readers.isSubsetOf(nextReaders) ? card?.access : [];
  };
  const close = (card: Card): Card => ({
    ...card,
    access: accessBothTimes(card),
    cards: inside(card?.cards).map(close),
  });
  return before.map(close);
}

/** A group that the site does not know is not counted: when no other is left, nobody sees the card. */
function namesIn(access: Card['access'], audiences: Audiences): string[] {
  if (access == null) return [];
  const known = list(access)
    .map(String)
    .filter(who => audiences.knows(who));
  return known.length ? known : [NOBODY];
}

/** Checks the cards of one answer. What is wrong in one is left out, and the rest of the card stays. */
class SourceCards {
  readonly #mark: Asked;
  readonly #origin: Origin;
  readonly #names: Names;
  readonly #audiences: Audiences;
  readonly #report: Report;
  readonly #seen = new Set<string>();

  constructor(mark: Asked, origin: Origin, names: Names, audiences: Audiences, report: Report) {
    this.#mark = mark;
    this.#origin = origin;
    this.#names = names;
    this.#audiences = audiences;
    this.#report = report;
  }

  add(card: Card, into: Draft) {
    const { source } = this.#mark.asks;
    const id = String(card?.id ?? '');
    const title = titleOf(card);
    const at = `${this.#mark.at} ${fullName(source)} ${id}`.trim();
    const warn = (message: string) => this.#report.warn(at, message);
    const why = whyLeftOut(card, this.#seen);
    if (why) return warn(why);
    for (const key of Object.keys(card))
      if (!(CARD_KEYS as string[]).includes(key)) warn(`a card has no "${key}"`);

    const kind = this.#names.kindFor(source.extension, card.kind);
    if (!kind) {
      const message = `it brings a "${card.kind}", which is no kind of card of "${source.extension}"`;
      this.#report.error(fullName(source), message);
      return;
    }
    const draft = newDraft(id, at, {
      kind,
      title,
      names: list(card.names).map(String),
      access: this.#access(card, warn),
      draft: this.#mark.draft,
      fields: checkFields(kind.kind.fields, card.fields, warn),
      origin: this.#origin,
    });
    if (card.url) {
      if (isSafeUrl(String(card.url))) draft.url = String(card.url);
      else warn('its url is not a link');
    }
    if (card.state && !kind.kind.state) {
      if (Object.hasOwn(kind.kind.states ?? {}, card.state)) draft.state = card.state;
      else warn(`"${kind.name}" has no state "${card.state}"`);
    }
    readSourceText(String(card.summary ?? ''), String(card.body ?? ''), draft, this.#report);
    if (card.cards && !Array.isArray(card.cards)) warn('its cards are no list');
    for (const one of inside(card.cards)) this.add(one, draft);
    into.cards.push(draft);
  }

  #access(card: Card, warn: (message: string) => void): string[] {
    const names = namesIn(card.access, this.#audiences);
    const unknown = list(card.access)
      .map(String)
      .find(who => !this.#audiences.knows(who));
    if (unknown !== undefined)
      warn(
        `the site has no group "${unknown}": ${names.includes(NOBODY) ? 'nobody sees this card' : 'it is not counted'}`,
      );
    return names;
  }
}
