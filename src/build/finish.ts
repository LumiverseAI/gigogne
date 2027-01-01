// The finished site of one audience, in the format that every program reads.
import type { Site } from '../index.ts';
import type { Release, ReleaseCard } from '../release.ts';
import type { Audiences } from './audiences.ts';
import { type Draft, everyDraft } from './draft.ts';
import type { Links } from './links.ts';
import { BASICS, fullName, type NamedDrawing, type Names, PLAIN } from './names.ts';
import type { Page } from './pages.ts';
import type { Report } from './report.ts';
import type { Tree } from './tree.ts';
import { checkFields, list } from './values.ts';
import { fieldsOf, type Viewed, type Views } from './views.ts';
import { labelOf } from './words.ts';

interface Drawn {
  drawing: NamedDrawing;
  cards: Draft[];
  text?: string | undefined;
}

export class Finisher {
  readonly #site: Site;
  readonly #language: string;
  readonly #pages: Map<string, Page>;
  readonly #names: Names;
  readonly #tree: Tree;
  readonly #links: Links;
  readonly #views: Views;
  readonly #audiences: Audiences;
  readonly #report: Report;
  readonly #made = new Date().toISOString();

  constructor(
    site: Site,
    language: string,
    pages: Map<string, Page>,
    names: Names,
    tree: Tree,
    links: Links,
    views: Views,
    audiences: Audiences,
    report: Report,
  ) {
    this.#site = site;
    this.#language = language;
    this.#pages = pages;
    this.#names = names;
    this.#tree = tree;
    this.#links = links;
    this.#views = views;
    this.#audiences = audiences;
    this.#report = report;
  }

  finish(audience: string): Release {
    const colors = this.#colors(audience);
    return {
      gigogne: 1,
      title: this.#site.title,
      audience,
      language: this.#language,
      made: this.#made,
      asks: this.#asks(audience),
      choices: this.#choices(audience),
      ...(colors && { colors }),
      card: this.#card(this.#views.seenBy(audience), audience),
    };
  }

  #card(view: Viewed, audience: string): ReleaseCard {
    const { draft } = view;
    const isCompany = this.#audiences.isCompany(audience);
    // The first card is always there: when it is closed, not even its kind is told.
    const isOpen = this.#tree.isOpenTo(draft, audience);
    const named = isOpen ? draft.kind : PLAIN;
    const { kind, name, extension } = named;
    const isBasic = extension === BASICS;
    const label = (word: string) => labelOf(word, this.#language, isBasic);
    const sign = view.state && kind.states?.[view.state];
    const same = this.#same(draft, audience);
    const drawing = this.#drawingOf(draft);
    const showsNames = isOpen && draft.names.length && (isCompany || kind.published?.includes('names'));
    return {
      address: view.address,
      kind: isCompany ? fullName(named) : name,
      label: named === PLAIN ? '' : label(name),
      title: view.title,
      summary: view.summary || this.#count(view.cards),
      body: view.body,
      ...(sign && { state: { name: view.state!, label: label(view.state!), sign } }),
      fields: this.#fields(view),
      ...(view.url && { url: view.url }),
      ...(showsNames && { names: draft.names }),
      ...(draft.for.length && isOpen && { for: draft.for }),
      ...(kind.look && { look: kind.look }),
      ...(same !== undefined && { same }),
      ...(draft.origin && isOpen && { brought: this.#brought(draft, isCompany) }),
      ...(drawing && isOpen && { drawing: this.#drawing(drawing, audience) }),
      cards: view.cards.map(card => this.#card(card, audience)),
    };
  }

  /** Outside the company nobody learns which tool is behind. */
  #brought({ origin }: Draft, isCompany: boolean): NonNullable<ReleaseCard['brought']> {
    const { source, ...rest } = origin!;
    return { by: isCompany ? source : 'elsewhere', ...rest };
  }

  #fields({ draft, fields }: Viewed): ReleaseCard['fields'] {
    const types = fieldsOf(draft);
    const isBasic = draft.kind.extension === BASICS;
    return Object.entries(fields).flatMap(([name, value]) =>
      list(value as string | number | string[]).map(v => {
        const type = types[name]!;
        const target = type === 'link' ? this.#tree.cards.get(String(v)) : undefined;
        return {
          name,
          label: labelOf(name, this.#language, isBasic),
          type,
          value: target ? target.title : String(v),
          ...(target && { to: String(v) }),
        };
      }),
    );
  }

  /** The card that a row speaks of, when its title is a link. */
  #same(draft: Draft, audience: string): string | undefined {
    if (!draft.same) return;
    const target = this.#links.find(draft.same, draft);
    if (target && this.#tree.isOpenTo(target, audience)) return this.#tree.addressOf(target);
    if (target) this.#links.closed(draft.same, draft, audience);
    else if (!this.#links.leadsOut(draft.same))
      this.#links.nowhere(draft.same, draft, `the link "${draft.same}" leads nowhere`);
    return;
  }

  /** The drawing of its table, the one that its mark asks for, or that of its kind. */
  #drawingOf(draft: Draft): Drawn | undefined {
    if (draft.table) return { drawing: draft.table.drawing, cards: draft.table.rows };
    const drawing = draft.draw ?? this.#names.drawingOf(draft.kind);
    if (!drawing) return;
    const columns = drawing.drawing.columns ?? {};
    for (const card of draft.cards) {
      const read = Object.fromEntries(Object.entries(card.fields).filter(([field]) => field in columns));
      checkFields(columns, read, m =>
        this.#report.warn(card.at, `the drawing "${drawing.name}" cannot show it: ${m}`),
      );
    }
    return { drawing, cards: draft.cards, text: draft.drawn };
  }

  #drawing({ drawing, cards, text }: Drawn, audience: string) {
    const open = cards.filter(card => this.#tree.isOpenTo(card, audience));
    const isCompany = this.#audiences.isCompany(audience);
    return {
      name: isCompany ? fullName(drawing) : this.#names.outside(drawing),
      cards: open.map(card => this.#tree.addressOf(card)),
      ...(text && { text }),
    };
  }

  /** What a card without a summary says from far, of the cards that this reader sees in it: "Doing 2 · Done 5". */
  #count(cards: Viewed[]): string {
    const counts = new Map<string, number>();
    const rank = ({ draft, state }: Viewed) => Object.keys(draft.kind.kind.states ?? {}).indexOf(state!);
    for (const card of cards.filter(c => c.state).sort((a, b) => rank(a) - rank(b))) {
      const label = labelOf(card.state!, this.#language, card.draft.kind.extension === BASICS);
      counts.set(label, (counts.get(label) ?? 0) + 1);
    }
    // The number comes after: no language then needs the plural of a state. A line never ends between the two.
    return [...counts].map(([label, n]) => `${label}\u00a0${n}`).join(' · ');
  }

  #asks(audience: string): Release['asks'] {
    return [...this.#pages.values()].flatMap(({ card, asks }) =>
      asks.flatMap(({ question, to }) => {
        if (!this.#tree.has(card)) return [];
        const target = this.#links.find(to, card);
        if (!target) this.#links.nowhere(to, card, `the answer "${to}" leads nowhere`);
        if (!target || !this.#tree.isOpenTo(target, audience) || !this.#tree.isOpenTo(card, audience))
          return [];
        return [{ question, to: this.#tree.addressOf(target) }];
      }),
    );
  }

  /**
   * What only hidden cards use is not offered: it would tell that they are there. And with one thing to choose, no
   * card would step aside.
   */
  #choices(audience: string): Release['choices'] {
    const cards = everyDraft(this.#tree.top).filter(card => this.#tree.isOpenTo(card, audience));
    const used = new Set(cards.flatMap(card => card.for));
    const offered = Object.entries(this.#site.choices ?? {}).map(([name, all]) => {
      return [name, all.filter(choice => used.has(choice))] as const;
    });
    return Object.fromEntries(offered.filter(([, all]) => all.length > 1));
  }

  /** The next colour for the next page that this audience sees: a colour that is missing would tell a page is there. */
  #colors(audience: string): Release['colors'] {
    const { colors } = this.#site;
    if (!colors?.length) return;
    const isOpen = ({ card }: Page) => this.#tree.has(card) && this.#tree.isOpenTo(card, audience);
    const top = [...this.#pages.keys()].filter(id => id && !id.includes('/') && isOpen(this.#pages.get(id)!));
    return Object.fromEntries(top.map((id, i) => [id, colors[i % colors.length]!]));
  }
}
