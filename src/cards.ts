// A finished site as a program reads it: find a card by its address, or by a question.
import { everyCard, type Release, type ReleaseCard } from './release.ts';
import { makeSearch, WORTH } from './search.ts';

/** The words of a card, in Markdown: its sentence, its fields, its text and where it lives. */
export function markdownOf({ summary, fields, body, url, drawing }: ReleaseCard): string {
  const drawn = drawing?.text && `\`\`\`${drawing.name}\n${drawing.text}\n\`\`\``;
  const values = fields.map(field => `${field.label}: ${field.value}`).join('\n');
  return [summary, values, drawn, body, url && `See ${url}`].filter(Boolean).join('\n\n');
}

export class Library {
  readonly release: Release;
  readonly cards: ReleaseCard[];
  readonly #byAddress: Map<string, ReleaseCard>;
  readonly #around = new Map<ReleaseCard, ReleaseCard>();
  readonly #search: (question: string) => { card: ReleaseCard }[];

  constructor(release: Release) {
    this.release = release;
    this.cards = everyCard(release.card);
    this.#byAddress = new Map(this.cards.map(card => [card.address, card]));
    for (const card of this.cards) for (const inside of card.cards) this.#around.set(inside, card);
    this.#search = makeSearch([...this.cards.map(card => this.#item(card)), ...this.#questions()]);
  }

  at(address: string): ReleaseCard | undefined {
    return this.#byAddress.get(address);
  }

  /** The cards around it, from the first one. */
  pathTo(card: ReleaseCard): ReleaseCard[] {
    const around = this.#around.get(card);
    return around ? [...this.pathTo(around), around] : [];
  }

  /** The cards that answer a question, the best first. */
  find(question: string): ReleaseCard[] {
    return [...new Set(this.#search(question).map(({ card }) => card))];
  }

  #item(card: ReleaseCard) {
    const { title, summary, label, names = [] } = card;
    const weight = card.brought ? WORTH.brought : WORTH.written;
    return { card, title, summary, body: markdownOf(card), names: [label, ...names].join(' '), weight };
  }

  /** The questions that the authors promise to answer. */
  #questions() {
    return this.release.asks.flatMap(({ question, to }) => {
      const card = this.at(to);
      return card
        ? [{ card, title: question, summary: '', body: '', names: '', weight: WORTH.question }]
        : [];
    });
  }
}
