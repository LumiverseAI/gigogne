// One tree: every card has its address, and the set of those who may see it.
import { type Audiences, PUBLIC } from './audiences.ts';
import { type Draft, insideOf, isOurs, newDraft } from './draft.ts';
import { DOCS, folderOf, type Page } from './pages.ts';
import type { Report } from './report.ts';
import { inAddress } from './values.ts';

/** What the cards inside inherit from the one around them. */
interface Around {
  /** The address of the page. */
  page: string;
  readers: ReadonlySet<string>;
  draft: boolean;
  /** The mistake that closed the card around was told: it is not told again for each card inside. */
  inDoubt: boolean;
  /**
   * Inside the mark of a source: its address, and those whom the mark lets in. An id is enough at any depth, so a
   * ticket that moves to another epic keeps its address.
   */
  mark?: { address: string; readers: ReadonlySet<string> };
}

export class Tree {
  readonly top: Draft;
  /** Every card that has a place. */
  readonly cards = new Map<string, Draft>();
  readonly #addresses = new Map<Draft, string>();
  readonly #readers = new Map<Draft, Set<string>>();
  /** The address of a drawn table opens the card that holds it. */
  readonly #tables = new Map<string, Draft>();
  /** The ids, urls and names of the things that sources bring. Null: two things have this name. */
  readonly #names = new Map<string, Draft | null>();
  /** For each source, how many cards may leave while the mark above them stays. */
  readonly #held = new Map<string, number>();
  readonly #audiences: Audiences;
  readonly #choices: ReadonlySet<string>;
  readonly #report: Report;

  constructor(
    title: string,
    pages: Map<string, Page>,
    audiences: Audiences,
    choices: ReadonlySet<string>,
    report: Report,
  ) {
    this.#audiences = audiences;
    this.#choices = choices;
    this.#report = report;

    const everybody = new Set(audiences.all);
    const first = pages.get('');
    if (!first) report.error(`${DOCS}/index.md`, 'the site has no first page');
    this.top = first?.card ?? newDraft('', `${DOCS}/index.md`, { title });
    this.#place(this.top, '', { page: '', readers: everybody, draft: false, inDoubt: false });

    for (const [id, { card, file }] of pages) {
      if (!id) continue;
      const folder = folderOf(id);
      const around = folder ? pages.get(folder)?.card : this.top;
      if (!around || !this.has(around)) {
        report.error(`${DOCS}/${file}`, `its folder has no page: write ${DOCS}/${folder}.md`);
        continue;
      }
      // A first page that stays inside does not close the pages below it: the public then only sees its title.
      const readers = folder ? this.readersOf(around) : everybody;
      const inDoubt = !!folder && around.inDoubt;
      if (this.#place(card, id, { page: id, readers, draft: around.draft, inDoubt })) around.cards.push(card);
    }
    for (const [source, n] of this.#held)
      report.warn(
        source,
        `${n} cards may leave, and the mark above them stays inside: write access=public on it`,
      );
  }

  /** Has it a place? Two cards with one address have not. */
  has(card: Draft): boolean {
    return this.#addresses.has(card);
  }

  addressOf(card: Draft): string {
    return this.#addresses.get(card)!;
  }

  readersOf(card: Draft): ReadonlySet<string> {
    return this.#readers.get(card)!;
  }

  isOpenTo(card: Draft, audience: string): boolean {
    return this.#readers.get(card)!.has(audience);
  }

  /** Takes a card away from an audience, with the cards inside it. */
  close(card: Draft, audience: string) {
    this.#readers.get(card)?.delete(audience);
    for (const inside of insideOf(card)) this.close(inside, audience);
  }

  at(address: string): Draft | undefined {
    return this.cards.get(address) ?? this.#tables.get(address);
  }

  /** The thing of a source that has this id, this url or this name. Null: several have it. */
  named(name: string): Draft | null | undefined {
    return this.#names.get(name);
  }

  #place(card: Draft, address: string, around: Around): boolean {
    const other = this.cards.get(address);
    if (other) {
      const advice = card.columns
        ? 'give its table an id, <!-- @lanes #other-id -->, or this row one in a column `id`'
        : 'give this one an id, <!-- @plain #other-id -->';
      this.#tell(card, `two cards have the address "${address}": ${advice}`);
      return false;
    }
    card.draft ||= around.draft;
    this.cards.set(address, card);
    this.#addresses.set(card, address);
    this.#check(card, around.inDoubt);
    const readers = this.#readersIn(card, around);
    this.#readers.set(card, readers);
    if (!isOurs(card) && !card.isPart)
      for (const name of [card.id, card.url, ...card.names]) this.#name(name, card);

    const inside: Around = { ...around, readers, draft: card.draft, inDoubt: around.inDoubt || card.inDoubt };
    if (card.asks) inside.mark = { address, readers: this.#audiences.meantBy(card.access) };
    card.cards = card.cards.filter(c => this.#place(c, this.#addressIn(c, address, inside), inside));
    if (card.table) {
      const table = `${around.page}#${inAddress(card.table.id)}`;
      this.#tables.set(table, card);
      card.table.rows = card.table.rows.filter(r => this.#place(r, `${table}/${inAddress(r.id)}`, inside));
    }
    return true;
  }

  #addressIn(card: Draft, parent: string, { page, mark }: Around): string {
    if (!mark) return `${page}#${inAddress(card.id)}`;
    return `${card.isPart ? parent : mark.address}/${inAddress(card.id)}`;
  }

  /** Two keys for what a source brings, that of the mark and that of the thing. And nobody sees more than around. */
  #readersIn(card: Draft, { readers: around, mark, inDoubt }: Around): Set<string> {
    let readers = this.#audiences.meantBy(card.access);
    if (mark && !isOurs(card)) {
      const markStays = [...mark.readers].every(a => this.#audiences.isCompany(a));
      if (!card.isPart && markStays && card.access.includes(PUBLIC)) {
        const { source } = card.origin!;
        this.#held.set(source, (this.#held.get(source) ?? 0) + 1);
      }
      readers = readers.intersection(mark.readers);
    }
    const tooMany = [...readers].filter(a => !around.has(a));
    if (card.inDoubt) readers = readers.intersection(this.#audiences.inDoubt);
    if (card.draft) readers = readers.intersection(new Set(this.#audiences.company));
    else if (tooMany.length && !inDoubt && isOurs(card) && card.access.length)
      this.#report.error(card.at, `it is open to ${tooMany.join(', ')}, and the card around it is not`);
    return readers.intersection(around);
  }

  /** What is wrong closes the card: `for=staff,access=internal` wanted to. */
  #check(card: Draft, isTold: boolean) {
    const wrong = (message: string) => {
      if (!isTold) this.#report.error(card.at, message);
      card.inDoubt = true;
    };
    if (isOurs(card))
      for (const name of card.access)
        if (!this.#audiences.knows(name))
          wrong(`no audience is called "${name}": there is ${this.#audiences.all.join(', ')}`);
    for (const choice of card.for) if (!this.#choices.has(choice)) wrong(`no choice is called "${choice}"`);
    const states = Object.keys(card.kind.kind.states ?? {});
    if (isOurs(card) && card.state && !states.includes(card.state)) {
      const known = states.join(', ') || 'none';
      wrong(`"${card.kind.name}" has no state "${card.state}": there is ${known}`);
    }
  }

  /** The same thing under two marks is one thing: the first is kept. */
  #name(name: string | undefined, card: Draft) {
    if (!name) return;
    const known = this.#names.get(name);
    if (known === undefined) this.#names.set(name, card);
    else if (known?.id !== card.id || known.origin?.source !== card.origin?.source)
      this.#names.set(name, null);
  }

  #tell(card: Draft, message: string) {
    if (isOurs(card)) this.#report.error(card.at, message);
    else this.#report.warn(card.at, message);
  }
}
