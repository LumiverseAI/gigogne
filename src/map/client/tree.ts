// The cards of the map, and which of them this reader wants to see.
import { decoded } from '../../build/values.ts';
import type { PageCard, PageData } from '../data.ts';
import type { Area, Place } from './math.ts';

/** Where a drawing shows a card, in shares of its size: a place, or a point when its link is small. */
export type Spot = [x: number, y: number] | [x: number, y: number, width: number, height: number];

export interface Node {
  readonly card: PageCard;
  readonly up: Node | null;
  readonly depth: number;
  readonly kids: Node[];
  /** The paper it is made of, when its kind says nothing: it changes from one depth to the next. */
  readonly paper: 'root' | 'top' | 'paper' | 'tint';
  readonly color: [light: string, dark: string] | undefined;

  /** The cards of its drawing, and where the drawing shows each of them, by address. */
  shown: Node[];
  spots: Record<string, Spot>;
  /** Some cards of its drawing are nowhere on it: they are its steps. */
  hasSteps: boolean;
  /** The other card that this one shows. */
  twin: Node | null;
  /** This row has no card of its own: the card it shows is already there. */
  isHidden: boolean;

  /** Inside its parent. Absent: there is no room for it, or nobody wants it. */
  box?: Place;
  /** In the world: where it goes, and where it is now. */
  goal?: Place;
  place?: Place;
  /** Inside its parent: its title and what it says, beside it. Absent: it is not in a list. */
  row?: Area;
  /** Inside the card: its words. The height is what they may take before the paper gets longer. */
  bodyArea?: Area;
  /** Inside the card: its drawing. */
  drawingArea?: Area;
  /** Inside the card: its title and its sentence, seen from far. They leave free what the card shows from there. */
  farArea: Area;
  /** Seen from far, it is a small picture of itself: what it holds is there, in its place. */
  isPicture: boolean;
  /** That picture is only its words. */
  isText: boolean;
  /** So small in its parent that only its title is read from there. */
  isTiny: boolean;
  headWidth: number;
  headScale: number;
  /** What its head and its words take, once they are written: until then it is guessed. */
  headHeight?: number;
  bodyHeight?: number;
  /** Its words had no room above its cards, or above its drawing: they are below. */
  isBodyLast: boolean;
  /** How long its paper is. A long one is seen whole only by who reads it: `unrolled` goes from 0 to 1. */
  length: number;
  unrolled: number;
  /** How far its paper goes for a long card in it that is unrolled. */
  reach: number;
  /** From 0, it is too small to be drawn, to 1. Absent: it is not on the screen. */
  seen?: number;
  /** How its drawing shows its cards. */
  mode: 'none' | 'places' | 'points';
}

const COLORS: [string, string][] = [
  ['#ffd43b', '#d6a800'],
  ['#8ecae6', '#5aa0c0'],
  ['#95d5b2', '#5fa980'],
  ['#ffb4a2', '#d17e6a'],
  ['#cdb4db', '#9d80b0'],
  ['#f4a261', '#c67c40'],
  ['#b8c0ff', '#838cd6'],
  ['#e9c46a', '#b8953c'],
];

export class Tree {
  readonly root: Node;
  readonly nodes: Node[] = [];
  readonly byAddress = new Map<string, Node>();
  /** What the reader chose, by the name of the choice. */
  readonly chosen: Record<string, string | undefined> = {};
  /** The cards that a choice puts aside, and that the reader opened all the same. */
  readonly #anyway = new Set<Node>();
  readonly #byName = new Map<string, Node>();
  readonly #data: PageData;

  constructor(data: PageData) {
    this.#data = data;
    this.root = this.#grow(data.card, null, undefined);
    for (const node of this.nodes) this.#findTwins(node);
  }

  #grow(card: PageCard, up: Node | null, color: Node['color']): Node {
    const paper = !up ? 'root' : up.paper === 'root' ? 'top' : up.paper === 'paper' ? 'tint' : 'paper';
    const node: Node = {
      card,
      up,
      depth: up ? up.depth + 1 : 0,
      kids: [],
      paper,
      color,
      shown: [],
      spots: {},
      hasSteps: false,
      twin: null,
      isHidden: false,
      farArea: [0, 0, 0, 0],
      isPicture: false,
      isText: false,
      isTiny: false,
      headWidth: 0,
      headScale: 1,
      isBodyLast: false,
      length: 0,
      unrolled: 0,
      reach: 0,
      mode: 'none',
    };
    this.nodes.push(node);
    this.byAddress.set(card.address, node);
    for (const name of card.names ?? []) this.#byName.set(name, node);
    for (const [i, kid] of card.cards.entries())
      node.kids.push(
        this.#grow(kid, node, up ? color : (this.#data.colors[kid.address] ?? COLORS[i % COLORS.length])),
      );
    return node;
  }

  #findTwins(node: Node) {
    if (!node.card.drawing) return;
    node.shown = node.card.drawing.cards.flatMap(address => this.byAddress.get(address) ?? []);
    for (const [i, row] of node.shown.entries()) {
      const { same } = row.card;
      row.twin = same === undefined ? null : (this.byAddress.get(same) ?? null);
      const isThere = row.twin?.up === node || node.shown.slice(0, i).some(other => other.twin === row.twin);
      row.isHidden = !!row.twin && isThere;
    }
  }

  /** The card that stands for a row of a drawing: another card inside the same one, or itself. */
  standFor(row: Node): Node {
    return row.twin && row.twin.up === row.up ? row.twin : row;
  }

  isWanted(node: Node): boolean {
    if (node.isHidden) return false;
    const { for: readers } = node.card;
    if (!readers || this.#anyway.has(node)) return true;
    return this.#data.choices.every(({ name, options }) => {
      const choice = this.chosen[name];
      return !choice || !options.some(o => readers.includes(o.name)) || readers.includes(choice);
    });
  }

  wantedKids(node: Node): Node[] {
    return node.kids.filter(kid => this.isWanted(kid));
  }

  /** The cards inside that the choice of the reader puts aside. */
  asideIn(node: Node): Node[] {
    return node.kids.filter(kid => !kid.isHidden && !this.isWanted(kid));
  }

  /** Shows a card whatever the reader chose. Returns whether that changes something. */
  showAnyway(node: Node): boolean {
    if (this.isWanted(node)) return false;
    this.#anyway.add(node);
    return !node.isHidden;
  }

  forgetAnyway() {
    this.#anyway.clear();
  }

  /** The cards around it, from the first one, and itself. */
  pathTo(node: Node): Node[] {
    return node.up ? [...this.pathTo(node.up), node] : [node];
  }

  /** The card of "#pump/rotor", as a drawing links to it. Its author may have encoded the address. */
  linked(href: string): Node | undefined {
    const address = href.slice(1);
    return this.byAddress.get(address) ?? this.byAddress.get(decoded(address));
  }

  /** The card of "#/pump/rotor". An address that is gone opens the card that was around it. */
  atHash(hash: string): Node | undefined {
    if (!hash) return this.root;
    if (!hash.startsWith('#/')) return;
    let address = hash.slice(2);
    try {
      address = decodeURI(address);
    } catch {
      // It has a "%" of its own.
    }
    const named = this.byAddress.get(address) ?? this.#byName.get(address.split(/[/#]/).at(-1)!);
    if (named) return named;
    while (/[/#]/.test(address)) {
      address = address.replace(/[/#][^/#]*$/, '');
      const around = this.byAddress.get(address);
      if (around) return around;
    }
    return;
  }
}

export const hashOf = (node: Node) => `#/${encodeURI(node.card.address)}`;
