// The site as one audience sees it, in the shape that a function of an extension receives.
import type { Cards, Fields, SiteCard } from '../index.ts';
import type { Audiences } from './audiences.ts';
import { type Draft, insideOf, isOurs } from './draft.ts';
import type { Links } from './links.ts';
import { type AnyKind, fullName, type Names } from './names.ts';
import type { Report } from './report.ts';
import type { Tree } from './tree.ts';

/** The one who sees every card: a state and a rule are worked out with these eyes. */
const EVERYTHING = null;

export type Viewed = Omit<SiteCard, 'cards'> & { draft: Draft; cards: Viewed[] };

/** What each card holds: the columns of its drawing for a row, the fields of its kind for another. */
export const fieldsOf = (card: Draft): Fields => card.columns ?? card.kind.kind.fields ?? {};

export class Views {
  readonly #names: Names;
  readonly #tree: Tree;
  readonly #links: Links;
  readonly #audiences: Audiences;
  readonly #report: Report;
  readonly #title: string;
  readonly #states = new Map<Draft, string | undefined>();

  constructor(title: string, names: Names, tree: Tree, links: Links, audiences: Audiences, report: Report) {
    this.#title = title;
    this.#names = names;
    this.#tree = tree;
    this.#links = links;
    this.#audiences = audiences;
    this.#report = report;
    const { all, cards } = this.#lookAtEverything();
    this.#workOutStates(all, cards);
    this.#runRules(all, cards);
  }

  /** The first card as this audience sees it, with the cards inside it. */
  seenBy(audience: string): Viewed {
    return this.#view(this.#tree.top, audience, () => {});
  }

  #lookAtEverything() {
    const all: Viewed[] = [];
    const byKind = new Map<string, Viewed[]>();
    this.#view(this.#tree.top, EVERYTHING, card => {
      all.push(card);
      const kind = fullName(card.draft.kind);
      byKind.set(kind, [...(byKind.get(kind) ?? []), card]);
    });
    const cards = ((kind: AnyKind) =>
      this.#names.namesOfKind(kind).flatMap(n => byKind.get(n) ?? [])) as Cards;
    return { all, cards };
  }

  #view(draft: Draft, audience: string | null, note: (card: Viewed) => void): Viewed {
    const isOpen = (card: Draft) => audience === EVERYTHING || this.#tree.isOpenTo(card, audience);
    const text = (words: string) =>
      audience === EVERYTHING ? words : this.#links.textFor(words, draft, audience);
    // The first card is always there. When it is closed, this audience only sees the title of the site.
    const isClosed = !isOpen(draft);
    const leaves = (name: string) => this.#leaves(draft, name, audience);
    const state = this.#states.get(draft);
    const card: Viewed = {
      draft,
      address: this.#tree.addressOf(draft),
      kind: draft.kind.name,
      title: isClosed ? this.#title : draft.title,
      summary: isClosed ? '' : text(draft.summary),
      body: isClosed ? '' : text(draft.body),
      fields: isClosed ? {} : this.#fields(draft, leaves, isOpen),
      ...(draft.url && !isClosed && leaves('url') && { url: draft.url }),
      ...(state && !isClosed && leaves('state') && { state }),
      cards: [],
    };
    // An extension receives this card: what the core keeps in it is not shown.
    Object.defineProperty(card, 'draft', { enumerable: false });
    note(card);
    card.cards = insideOf(draft)
      .filter(isOpen)
      .map(inside => this.#view(inside, audience, note));
    return card;
  }

  /** In the company everything is shown. Outside, only what the kind publishes, and the columns of a drawn table. */
  #leaves(card: Draft, name: string, audience: string | null): boolean {
    if (audience === EVERYTHING || this.#audiences.isCompany(audience)) return true;
    return (!!card.columns && name in card.columns) || !!card.kind.kind.published?.includes(name);
  }

  #fields(
    card: Draft,
    leaves: (name: string) => boolean,
    isOpen: (card: Draft) => boolean,
  ): SiteCard['fields'] {
    const types = fieldsOf(card);
    const fields: Record<string, unknown> = {};
    for (const [name, value] of Object.entries(card.fields)) {
      if (!leaves(name)) continue;
      const kept = types[name] === 'link' ? this.#linked(card, name, value as string[], isOpen) : value;
      if (!Array.isArray(kept) || kept.length) fields[name] = kept;
    }
    return fields as SiteCard['fields'];
  }

  /** The addresses of the things a field leads to, without those that this audience may not see. */
  #linked(card: Draft, name: string, links: string[], isOpen: (card: Draft) => boolean): string[] {
    return links.flatMap(to => {
      const target = this.#links.find(to, card);
      if (target) return isOpen(target) ? [this.#tree.addressOf(target)] : [];
      if (this.#links.leadsOut(to)) return [to];
      const message = `"${name}" leads nowhere: "${to}"`;
      if (isOurs(card)) this.#links.nowhere(to, card, message);
      else this.#report.warn(card.at, message);
      return [];
    });
  }

  /** One state may need another, which is then worked out first. */
  #workOutStates(all: Viewed[], cards: Cards) {
    const busy = new Set<Draft>();
    const stateOf = (card: Viewed): string | undefined => {
      const { draft } = card;
      if (this.#states.has(draft)) return this.#states.get(draft);
      if (busy.has(draft)) {
        this.#report.error(draft.at, 'its state depends on itself');
        return undefined;
      }
      busy.add(draft);
      const state = this.#stateFrom(card, cards);
      this.#states.set(draft, state);
      return state;
    };
    for (const card of all) {
      const isWorkedOut = !!card.draft.kind.kind.state;
      if (!isWorkedOut) this.#states.set(card.draft, card.draft.state);
      Object.defineProperty(card, 'state', {
        enumerable: true,
        configurable: true,
        get: () => stateOf(card),
      });
    }
    for (const card of all) stateOf(card);
  }

  #stateFrom(card: Viewed, cards: Cards): string | undefined {
    const { kind, name } = card.draft.kind;
    const error = (message: string) => this.#report.error(card.draft.at, message);
    try {
      const state = kind.state?.(card, cards);
      if (!state || Object.hasOwn(kind.states ?? {}, state)) return state;
      error(`"${name}" has no state "${state}"`);
    } catch (e) {
      error(`the state of a "${name}" cannot be worked out: ${(e as Error).message}`);
    }
    return undefined;
  }

  #runRules(all: Viewed[], cards: Cards) {
    for (const card of all)
      for (const { extension, rule } of this.#names.rules) {
        const seen = Object.defineProperties({}, Object.getOwnPropertyDescriptors(card)) as SiteCard;
        let wrong: string | undefined;
        try {
          wrong = rule(Object.assign(seen, { access: [...this.#tree.readersOf(card.draft)] }), cards);
        } catch (error) {
          wrong = `it fails, ${(error as Error).message}`;
        }
        if (!wrong) continue;
        const message = `${wrong} (a rule of "${extension}")`;
        if (isOurs(card.draft)) this.#report.error(card.draft.at, message);
        else this.#report.warn(card.draft.at, message);
      }
  }
}
