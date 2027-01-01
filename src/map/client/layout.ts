// Where each card is inside its parent, in the units of the parent; then in the world.

import type { Area, Place } from './math.ts';
import { clamp, mix } from './math.ts';
import type { Node, Tree } from './tree.ts';

/** Where the head of a card begins. */
const HEAD_TOP = 50;
/** The paper goes on this much after the last thing on it. */
const END = 50;
/** So many cards are easier to read one under the other, each with its title beside it. */
const MANY = { tall: 6, wide: 9 };
/** On a phone, the least width of a card whose title is read from its parent, and an easy one. */
const LEAST_WIDE = 260;
const EASY_WIDE = 328;
/** Words so long that a card gives them more room than its cards: a screen of them. */
const LONG_WORDS = 700;

/** A list, in the units of a card: `card` is how wide each card is, and the letters beside it. */
const LIST = {
  tall: { card: 86, gap: 32, title: 34, says: 29, titleLines: 3, saysLines: 4 },
  wide: { card: 118, gap: 24, title: 25, says: 20, titleLines: 2, saysLines: 2 },
};
/** How wide a letter is, in shares of its size. */
const LETTER = 0.5;
const LINE = 1.25;

export class Layout {
  /** The size of a card, in its own units. */
  width = 1600;
  height = 1000;
  /** The cards stand up, for a phone. */
  isTall = false;
  readonly #tree: Tree;

  constructor(tree: Tree) {
    this.#tree = tree;
  }

  /** The smallest letters that one reads without coming nearer, in the units of a card. */
  get letters(): number {
    return this.isTall ? 32 : 21;
  }
  get list() {
    return this.isTall ? LIST.tall : LIST.wide;
  }

  /** Gives every card its place. The cards then move to it, or are there at once. */
  arrange(screenWidth: number, atOnce: boolean) {
    const isTall = screenWidth < 760;
    if (isTall !== this.isTall)
      for (const node of this.#tree.nodes)
        Object.assign(node, { headHeight: undefined, bodyHeight: undefined, isBodyLast: false });
    this.isTall = isTall;
    [this.width, this.height] = isTall ? [800, 1240] : [1600, 1000];
    const { root } = this.#tree;
    this.inside(root);
    root.goal = root.place = [0, 0, this.width];
    this.#toWorld(root, atOnce);
  }

  #toWorld(node: Node, atOnce: boolean) {
    const [left, top, width] = node.goal!;
    const unit = width / this.width;
    for (const kid of node.kids) {
      if (!kid.box || !this.#tree.isWanted(kid)) {
        kid.goal = undefined;
        continue;
      }
      const [x, y, w] = kid.box;
      kid.goal = [left + x * unit, top + y * unit, w * unit];
      if (atOnce || !kid.place) kid.place = [...kid.goal];
      this.#toWorld(kid, atOnce);
    }
  }

  /** The height of something as wide as this, and of the shape of a card. */
  tallness(width: number): number {
    return (width * this.height) / this.width;
  }

  /** How much of its paper is seen, in its own units. */
  heightOf(node: Node): number {
    return Math.max(node.reach, mix(this.height, node.length, node.unrolled));
  }

  /** The papers around a card that unrolls get longer with it. */
  reachFor(node: Node) {
    for (let inner = node; inner.up && inner.box; inner = inner.up) {
      const [, top, width] = inner.box;
      const end = top + (this.heightOf(inner) * width) / this.width + END;
      if (end > this.height) inner.up.reach = Math.max(inner.up.reach, end);
    }
  }

  /** The cards that its drawing shows somewhere, each once. */
  onDrawing(node: Node): { node: Node; spot: NonNullable<Node['spots'][string]> }[] {
    const found = new Map<Node, NonNullable<Node['spots'][string]>>();
    for (const row of node.shown) {
      const spot = node.spots[row.card.address];
      const stand = this.#tree.standFor(row);
      if (spot && !found.has(stand) && this.#tree.isWanted(stand)) found.set(stand, spot);
    }
    return [...found].map(([shown, spot]) => ({ node: shown, spot }));
  }

  /** Lays out a card and everything inside it. */
  inside(node: Node) {
    this.#lay(node);
    for (const kid of this.#tree.wantedKids(node)) this.inside(kid);
  }

  /** The words of a card are written, and take this much. Returns whether it is news: something may have moved. */
  measured(node: Node, part: 'headHeight' | 'bodyHeight', height: number): boolean {
    if (Math.abs((node[part] ?? Infinity) - height) < 1) return false;
    node[part] = height;
    this.#lay(node);
    if (node.goal) this.#toWorld(node, true);
    return true;
  }

  #lay(node: Node) {
    const kids = this.#tree.wantedKids(node);
    const hasBody = !!node.card.body.html;
    Object.assign(node, {
      headWidth: this.isTall ? 700 / 1.5 : 520,
      headScale: this.isTall ? 1.5 : 1,
      bodyArea: undefined,
      drawingArea: undefined,
      isTiny: !!node.up && (node.box?.[2] ?? 0) < (this.isTall ? LEAST_WIDE : 205),
      mode: 'none',
    });
    for (const kid of node.kids) kid.box = kid.row = undefined;

    if (this.isTall) this.#tall(node, kids, hasBody);
    else if (node === this.#tree.root && !node.card.drawing) {
      node.headWidth = 500;
      if (hasBody) node.bodyArea = this.#underHead(node, 500);
      this.#cards(kids, [620, 30, 940, 940], 0.42);
    } else if (node.card.drawing) this.#drawn(node, kids, hasBody);
    else if (kids.length) this.#besideCards(node, kids, hasBody);
    else if (hasBody) node.bodyArea = [650, 66, 890, 884];
    else node.headScale = Math.min(1.9, 870 / (node.headHeight ?? 1));

    this.#fromFar(node, kids);
    this.#endPaper(node, kids);
  }

  /** The words are on the left, and the cards on the right. */
  #besideCards(node: Node, kids: Node[], hasBody: boolean) {
    const { html, text } = node.card.body;
    const isWide = text.length > LONG_WORDS || /<(pre|table>)/.test(html);
    const width = isWide ? 800 : kids.length > MANY.wide ? 440 : 500;
    node.headWidth = isWide ? 700 : width;
    if (hasBody) node.bodyArea = this.#underHead(node, width);
    this.#cards(kids, [width + 120, HEAD_TOP, 1430 - width, 900]);
  }

  /** The room under the title, down to the end of the card. */
  #underHead(node: Node, width: number): Area {
    const top = HEAD_TOP + this.#headHeight(node) + 26;
    return [this.isTall ? 50 : 60, top, width, Math.max(0, this.height - END - top)];
  }

  #headHeight(node: Node): number {
    if (node.headHeight !== undefined) return node.headHeight;
    const { title, summary } = node.card;
    const [big, small] = this.isTall ? [60, 33] : [56, 30];
    const width = node.headWidth * node.headScale;
    return 40 + linesOf(title, big, width) * big + linesOf(summary.text, small, width) * small * 1.36;
  }

  #endPaper(node: Node, kids: Node[]) {
    const { bodyArea, drawingArea, bodyHeight = 0 } = node;
    const ends = [
      bodyArea && bodyArea[1] + bodyHeight,
      drawingArea && drawingArea[1] + drawingArea[3],
      ...kids.map(({ box, row }) =>
        Math.max(box ? box[1] + this.tallness(box[2]) : 0, row ? row[1] + row[3] : 0),
      ),
    ];
    const end = Math.max(0, ...ends.map(y => y ?? 0)) + END;
    // A few units more are not worth a page to turn: the margin gives them.
    node.length = end > this.height + END / 2 ? end : this.height;
  }

  /** The room of the title seen from far: beside or above what the card shows, or all of it when it shows nothing. */
  #fromFar(node: Node, kids: Node[]) {
    const [left, top] = this.isTall ? [50, 44] : [60, 52];
    const areas = kids.flatMap(({ box, row }) => {
      const y = Math.min(box?.[1] ?? Infinity, row?.[1] ?? Infinity);
      return box && y < this.height ? [[box[0], y]] : [];
    });
    if (node.drawingArea) areas.push(node.drawingArea);
    // A card that has a sentence is known by it. Without one, or in a list, its words are its picture.
    node.isText = !areas.length && !!node.bodyArea && (!node.card.summary.html || !!node.row);
    if (node.isText) areas.push(node.bodyArea!);

    node.isPicture = areas.length > 0 && (this.isTall || !!node.row || !node.isTiny);
    let [right, bottom] = [this.width - left, this.height - top];
    if (node.isPicture) {
      const isBeside = !this.isTall && areas.every(([x]) => x! > this.width * 0.3);
      if (isBeside) right = Math.min(...areas.map(([x]) => x!)) - 40;
      else {
        bottom = Math.min(...areas.filter(([x]) => x! < this.width * 0.3).map(([, y]) => y!)) - 16;
        const beside = areas.filter(([x, y]) => x! >= this.width * 0.3 && y! < bottom);
        right = Math.min(right, ...beside.map(([x]) => x! - 40));
      }
    }
    node.farArea = [left, top, right - left, bottom - top];
  }

  /**
   * On a phone, one thing is under the other: the title, the drawing, the words, the cards. The cards come before
   * words that take more than a screen: nobody would know that they are there.
   */
  #tall(node: Node, kids: Node[], hasBody: boolean) {
    let [left, top] = this.#underHead(node, 700);
    if (node.card.drawing) {
      // Alone, it is what one came for: a finger needs room on it.
      const tallness = kids.length ? 380 : 700;
      node.drawingArea = [left, top, 700, tallness];
      top += tallness + 30;
    }
    const { text } = node.card.body;
    node.isBodyLast ||= kids.length > 0 && (text.length > LONG_WORDS || (node.bodyHeight ?? 0) > 800);
    const words: Area = [left, top, 700, kids.length ? 0 : Math.max(0, this.height - END - top)];
    if (hasBody && !node.isBodyLast) {
      node.bodyArea = words;
      top += (node.bodyHeight ?? linesOf(text, this.letters, 700) * this.letters * 1.45) + 34;
    }
    if (!kids.length) return;

    if (kids.length > MANY.tall) top = this.#list(kids, [left, top, 700]);
    else {
      let room = this.height - END - top;
      const isShort = node.isBodyLast || this.#grid(kids, [left, top, 700, room], 0.62) < LEAST_WIDE;
      if (isShort) {
        const columns = Math.min(2, kids.length);
        room = Math.ceil(kids.length / columns) * (this.tallness(EASY_WIDE) + 40);
        this.#grid(kids, [left, top, 700, room], 0.62, columns);
      }
      top += room;
    }
    if (hasBody && node.isBodyLast) node.bodyArea = [left, top + 34, 700, 0];
  }

  #drawn(node: Node, kids: Node[], hasBody: boolean) {
    const shown = this.onDrawing(node);
    const others = kids.filter(kid => !shown.some(s => s.node === kid));
    if (shown.some(({ spot }) => spot.length === 4)) this.#onPlaces(node, shown, others, hasBody);
    else if (shown.length) this.#besidePoints(node, shown, others, hasBody);
    else if (!kids.length && node.card.drawing!.picture?.startsWith('<video')) this.#film(node, hasBody);
    else {
      if (hasBody) node.bodyArea = this.#underHead(node, 520);
      node.drawingArea = kids.length ? [600, 50, 940, 430] : [610, 60, 930, 880];
      this.#cards(kids, [600, 500, 940, 450]);
    }
  }

  /** One came for the film: it has the whole card, under its title. More words are further down. */
  #film(node: Node, hasBody: boolean) {
    node.headWidth = 1480;
    const top = this.#underHead(node, 0)[1];
    node.drawingArea = [60, top, 1480, Math.max(480, 950 - top)];
    if (hasBody) node.bodyArea = [60, this.height, 1100, 0];
  }

  /** Where a drawing begins: lower when the sentence of the card is long, but it keeps half of the card. */
  #underTitle(node: Node, top: number): number {
    return clamp(top, this.#underHead(node, 0)[1], 480);
  }

  /** Beside the title when they fit there, or else under all the rest. */
  #wordsAround(node: Node, beside: Area) {
    node.isBodyLast ||= (node.bodyHeight ?? 0) > beside[3];
    node.bodyArea = node.isBodyLast ? [60, this.height, 1100, 0] : beside;
  }

  /** The drawing has a place for each card: the card is laid on it. */
  #onPlaces(node: Node, shown: ReturnType<Layout['onDrawing']>, others: Node[], hasBody: boolean) {
    const top = this.#underTitle(node, 310);
    const [left, width, height] = [60, 1480, 950 - top];
    node.mode = 'places';
    node.drawingArea = [left, top, width, height];
    if (hasBody) this.#wordsAround(node, [640, 56, others.length ? 380 : 900, 230]);
    for (const { node: kid, spot } of shown) {
      const [x, y, w = 0.1, h = 0.1] = spot;
      const size = Math.min(w * width, (h * height * this.width) / this.height);
      const middle = [left + (x + w / 2) * width, top + (y + h / 2) * height] as const;
      kid.box = [middle[0] - size / 2, middle[1] - this.tallness(size) / 2, size];
    }
    this.#grid(others, node.bodyArea?.[1] === 56 ? [1060, 40, 480, 250] : [640, 40, 900, 250], 0.24);
  }

  /** The drawing shows a point for each card: the cards are on both sides, each with a line to its point. */
  #besidePoints(node: Node, shown: ReturnType<Layout['onDrawing']>, others: Node[], hasBody: boolean) {
    node.mode = 'points';
    if (hasBody) this.#wordsAround(node, [640, 56, 900, 240]);
    const top = this.#underTitle(node, 330);
    node.drawingArea = node.bodyArea?.[1] === 56 ? [430, top, 740, 970 - top] : [400, 200, 800, 760];

    const spotOf = new Map(shown.map(({ node: kid, spot }) => [kid, spot]));
    const left = [...shown].sort((a, b) => a.spot[0] - b.spot[0]).map(s => s.node);
    const right: Node[] = [];
    const half = Math.ceil((shown.length + others.length) / 2);
    while (left.length > half || (spotOf.get(left.at(-1)!)?.[0] ?? 0) > 0.6) right.push(left.pop()!);
    for (const kid of others) (left.length < right.length ? left : right).push(kid);

    for (const [side, x] of [
      [left, 60],
      [right, 1230],
    ] as const) {
      const room = (960 - top) / side.length;
      const size = Math.min(310, ((room - 24) * this.width) / this.height);
      side.sort((a, b) => (spotOf.get(a)?.[1] ?? 1) - (spotOf.get(b)?.[1] ?? 1));
      for (const [i, kid] of side.entries())
        kid.box = [x + (310 - size) / 2, top + i * room + (room - this.tallness(size)) / 2, size];
    }
  }

  /** Beside one another while each is big enough to be read, or else one under the other. */
  #cards(kids: Node[], area: Area, most?: number) {
    const [left, top, width, height] = area;
    if (kids.length <= MANY.wide) {
      this.#grid(kids, area, most);
      return;
    }
    const half = (width - 40) / 2;
    const room = half - this.list.card - 26;
    const { title, says, titleLines, saysLines } = this.list;
    const hasRoom = ({ card }: Node) =>
      linesOf(card.title, title, room) <= titleLines && linesOf(saidOf(card), says, room) <= saysLines;
    if (width < 850 || kids.filter(hasRoom).length < kids.length * 0.8) {
      this.#list(kids, [left, top, width]);
      return;
    }
    const middle = Math.ceil(kids.length / 2);
    const [first, second] = [kids.slice(0, middle), kids.slice(middle)];
    const end = this.#list(first, [left, top, half]);
    this.#list(second, [left + half + 40, top, half]);
    // A short list is in the middle of the card, as the other cards are.
    const spare = Math.max(0, (height - (end - top)) / 2);
    for (const { box, row } of kids) {
      box![1] += spare;
      row![1] += spare;
    }
  }

  /** Each card small, with its title and what it says beside it. Returns where it ends. */
  #list(kids: Node[], [left, top, width]: [number, number, number]): number {
    const { card, gap, title, says, titleLines, saysLines } = this.list;
    const x = left + card + 26;
    const room = left + width - x;
    let y = top;
    for (const kid of kids) {
      const words =
        Math.min(titleLines, linesOf(kid.card.title, title, room)) * title +
        Math.min(saysLines, linesOf(saidOf(kid.card), says, room)) * says;
      const height = Math.max(this.tallness(card), words * LINE + 8);
      kid.box = [left, y + (height - this.tallness(card)) / 2, card];
      kid.row = [x, y, room, height];
      y += height + gap;
    }
    return y - gap;
  }

  /**
   * As many columns as make the cards the biggest, and never wider than `most` of their parent. Every other column is
   * a little lower: the cards float, they are no table. Returns how wide they are.
   */
  #grid(kids: Node[], [left, top, width, height]: Area, most = 0.36, mostColumns = kids.length): number {
    if (!kids.length) return 0;
    const shape = this.width / this.height;
    const gapFor = (columns: number) => Math.min(44, (width / columns) * 0.13);
    let [columns, best] = [1, 0];
    for (let c = 1; c <= mostColumns; ++c) {
      const rows = Math.ceil(kids.length / c);
      const gap = gapFor(c);
      const size = Math.min((width - (c - 1) * gap) / c, ((height - (rows - 1) * gap) / rows) * shape);
      if (size > best * 1.02) [columns, best] = [c, size];
    }

    const w = Math.min(best, this.width * most);
    const h = w / shape;
    const rows = Math.ceil(kids.length / columns);
    const gap = gapFor(columns);
    const gapX = columns > 1 ? Math.min((width - w * columns) / (columns - 1), gap * 1.8) : 0;
    const gapY = rows > 1 ? Math.min((height - h * rows) / (rows - 1), gap * 1.6) : 0;
    const spare = (height - h * rows - gapY * (rows - 1)) / 2;
    const shift = columns > 1 ? Math.min(gap * 0.32, spare + gap * 0.2) : 0;
    for (const [i, kid] of kids.entries()) {
      const [row, column] = [Math.floor(i / columns), i % columns];
      const inRow = Math.min(columns, kids.length - row * columns);
      const start = left + (width - w * inRow - gapX * (inRow - 1)) / 2;
      kid.box = [
        start + column * (w + gapX),
        top + spare + row * (h + gapY) + (column % 2 ? shift : -shift),
        w,
      ] satisfies Place;
    }
    return w;
  }
}

/** What a list says of a card, under its title. */
const saidOf = ({ state, summary }: Node['card']) => `${state?.label ?? ''} ${summary.text}`.trim();

/** About how many lines these words take, with letters of this size. */
function linesOf(words: string, size: number, width: number): number {
  return words ? Math.ceil((words.length * size * LETTER * 1.06) / width) : 0;
}
