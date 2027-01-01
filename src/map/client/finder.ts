// The search panel: while one types, the map flies to the card that is chosen.

import { makeSearch, matchingParts, type Searchable, WORTH } from '../../search.ts';
import type { PageData } from '../data.ts';
import { escapeHtml } from '../escape.ts';
import { byId } from './dom.ts';
import type { Node, Tree } from './tree.ts';
import type { MapWords } from './words.ts';

interface Item extends Searchable {
  node: Node;
  /** "Ticket", or "Answer" for a question of a reader. */
  kind: string;
  /** The titles of the cards around it. */
  around: string;
}

const MOST_HITS = 30;
const MOST_KINDS = 6;
/** How long after a letter the map goes to the best answer. */
const TYPING_MS = 280;
const PICKING_MS = 60;

export class Finder {
  readonly #query = byId<HTMLInputElement>('query');
  readonly #panel = byId('results');
  readonly #hits = byId('hits');
  readonly #kinds = byId('kinds');
  readonly #words: MapWords;
  readonly #items: Item[];
  readonly #search: (question: string) => Item[];
  readonly #here: () => Node;
  /** `isPreview`: the reader only looks, and may still come back. */
  readonly #go: (node: Node, isPreview: boolean) => void;
  #kind = '';
  #found: Item[] = [];
  #picked = 0;
  #from: Node | null = null;
  #timer = 0;

  constructor(
    data: PageData,
    tree: Tree,
    words: MapWords,
    here: () => Node,
    go: (node: Node, isPreview: boolean) => void,
  ) {
    this.#words = words;
    this.#here = here;
    this.#go = go;
    this.#items = [...cardItems(tree), ...questionItems(data, tree, words.answer)];
    this.#search = makeSearch(this.#items);

    this.#query.placeholder = words.search;
    this.#query.ariaLabel = words.search;
    byId('nothing').textContent = words.nothing;
    this.#listen();
  }

  get isOpen(): boolean {
    return !this.#panel.hidden;
  }

  focus() {
    this.#query.focus();
    this.#query.select();
  }

  /** `stay`: the reader keeps the place that the map shows, instead of the one they came from. */
  close(stay: boolean) {
    if (!this.isOpen) return;
    clearTimeout(this.#timer);
    this.#query.blur();
    this.#query.value = '';
    this.#kind = '';
    this.#show(false);
    if (!stay && this.#from) this.#go(this.#from, true);
  }

  #open() {
    if (this.isOpen) return;
    this.#from = this.#here();
    this.#show(true);
    this.#writeKinds();
    this.#look(false);
    this.#go(this.#from, true);
  }

  #show(isOpen: boolean) {
    this.#panel.hidden = !isOpen;
    byId('zoom').hidden = isOpen;
    this.#query.ariaExpanded = String(isOpen);
  }

  #listen() {
    this.#query.onfocus = () => this.#open();
    this.#query.oninput = () => {
      this.#open();
      this.#look(true);
    };
    this.#query.onkeydown = event => {
      const action = {
        ArrowDown: () => this.#pick(this.#picked + 1, PICKING_MS),
        ArrowUp: () => this.#pick(this.#picked - 1, PICKING_MS),
        Enter: () => this.#take(this.#picked),
        Escape: () => this.close(false),
      }[event.key];
      if (!action) return;
      event.preventDefault();
      event.stopPropagation();
      action();
    };
    // A click in the panel does not take the letters away from the field.
    for (const list of [this.#hits, this.#kinds]) list.onmousedown = event => event.preventDefault();
    this.#hits.onclick = event => {
      const hit = (event.target as Element).closest('li');
      if (hit) this.#take([...this.#hits.children].indexOf(hit));
    };
    this.#kinds.onclick = event => {
      const button = (event.target as Element).closest('button');
      if (!button) return;
      this.#kind = button.dataset.kind!;
      for (const b of this.#kinds.querySelectorAll('button')) b.ariaPressed = String(b === button);
      this.#look(true);
    };
  }

  /** The kinds that are there most often: one looks only among them. */
  #writeKinds() {
    const counts = new Map<string, number>();
    for (const { kind } of this.#items) if (kind) counts.set(kind, (counts.get(kind) ?? 0) + 1);
    const most = [...counts].sort((a, b) => b[1] - a[1]).slice(0, MOST_KINDS);
    const kinds = ['', ...most.map(([kind]) => kind)];
    this.#kinds.innerHTML = kinds
      .map(kind => {
        const label = escapeHtml(kind || this.#words.all);
        return `<button type="button" data-kind="${escapeHtml(kind)}" aria-pressed="${!kind}">${label}</button>`;
      })
      .join('');
  }

  #look(moves: boolean) {
    const question = this.#query.value.trim();
    const isOfKind = (item: Item) => !this.#kind || item.kind === this.#kind;
    const isFirst = (item: Item) => item.kind === this.#words.answer || item.node.depth === 1;
    const all = question ? this.#search(question) : this.#kind ? this.#items : this.#items.filter(isFirst);
    this.#found = all.filter(isOfKind).slice(0, MOST_HITS);
    this.#hits.innerHTML = this.#found.map((item, i) => hitHtml(item, i, question)).join('');
    byId('nothing').hidden = !!this.#found.length;
    byId('count').textContent = String(this.#found.length);
    this.#pick(0, moves && (question || this.#kind) ? TYPING_MS : null);
  }

  /** `delay`: the map goes there after so many milliseconds, or stays. */
  #pick(wanted: number, delay: number | null) {
    clearTimeout(this.#timer);
    if (!this.#found.length) return;
    this.#picked = (wanted + this.#found.length) % this.#found.length;
    const { children } = this.#hits;
    for (const [i, hit] of [...children].entries()) hit.ariaSelected = String(i === this.#picked);
    this.#query.setAttribute('aria-activedescendant', `hit${this.#picked}`);
    if (delay === PICKING_MS) children[this.#picked]!.scrollIntoView({ block: 'nearest' });
    if (delay !== null)
      this.#timer = window.setTimeout(() => this.#go(this.#found[this.#picked]!.node, true), delay);
  }

  #take(n: number) {
    const item = this.#found[n];
    if (!item) return;
    this.close(true);
    this.#go(item.node, false);
  }
}

const titlesAround = (tree: Tree, node: Node) =>
  tree
    .pathTo(node)
    .slice(1, -1)
    .map(n => n.card.title)
    .join(' › ');

const cardItems = (tree: Tree): Item[] =>
  tree.nodes.slice(1).map(node => {
    const { label, title, summary, body, fields, drawing, names = [], brought } = node.card;
    return {
      node,
      title,
      kind: label,
      names: [label, ...names].join(' '),
      summary: summary.text || body.text.slice(0, 200),
      body: [body.text, drawing?.text, ...Object.values(fields).flat()].join(' '),
      weight: brought ? WORTH.brought : WORTH.written,
      around: titlesAround(tree, node),
    };
  });

const questionItems = (data: PageData, tree: Tree, kind: string): Item[] =>
  data.asks.flatMap(({ question, to }) => {
    const node = tree.byAddress.get(to);
    if (!node) return [];
    const around = titlesAround(tree, node);
    return [
      {
        node,
        title: question,
        kind,
        names: '',
        summary: node.card.summary.text,
        body: '',
        weight: WORTH.question,
        around,
      },
    ];
  });

function hitHtml({ kind, around, title, summary }: Item, n: number, question: string): string {
  const marked = (text: string) =>
    matchingParts(text, question)
      .map(part => (part.isMatch ? `<u>${escapeHtml(part.text)}</u>` : escapeHtml(part.text)))
      .join('');
  const where = escapeHtml([kind, around].filter(Boolean).join(', '));
  return `<li role="option" id="hit${n}"><p class="where">${where}</p><b>${marked(title)}</b><p>${marked(summary)}</p></li>`;
}
