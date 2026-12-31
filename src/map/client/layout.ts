// Where each card is inside its parent, in the units of the parent; then in the world.
import type { Area, Place } from './math.ts';
import type { Node, Tree } from './tree.ts';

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

  /** Gives every card its place. The cards then move to it, or are there at once. */
  arrange(screenWidth: number, atOnce: boolean) {
    this.isTall = screenWidth < 760;
    [this.width, this.height] = this.isTall ? [800, 1240] : [1600, 1000];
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
    const kids = this.#tree.wantedKids(node);
    const hasBody = !!node.card.body.html;
    Object.assign(node, {
      headWidth: this.isTall ? 340 : 520,
      headScale: this.isTall ? 1.5 : 1,
      bodyArea: undefined,
      drawingArea: undefined,
      isTiny: !!node.up && (node.box?.[2] ?? 0) < (this.isTall ? 300 : 205),
      mode: 'none',
    });
    for (const kid of node.kids) kid.box = undefined;

    if (this.isTall) this.#tall(node, kids, hasBody);
    else if (node === this.#tree.root) {
      node.headWidth = 500;
      if (hasBody) node.bodyArea = [60, 0, 500, 0];
      this.#grid(kids, [620, 30, 940, 940], 0.42);
    } else if (node.card.drawing) this.#drawn(node, kids, hasBody);
    else if (kids.length) {
      const isWide = /<(pre|table)/.test(node.card.body.html);
      const left = isWide ? 800 : kids.length > 9 ? 560 : 660;
      node.headWidth = Math.min(node.headWidth, left - 100);
      if (hasBody) node.bodyArea = [60, 0, left - 100, 0];
      this.#grid(kids, [left, 50, 1550 - left, 900]);
    } else if (hasBody) node.bodyArea = [650, 66, 890, 880];
    else node.headScale = 1.9;

    this.#fromFar(node, kids);
    for (const kid of kids) this.inside(kid);
  }

  /** The room of the title seen from far: beside or above what the card shows, or all of it when it shows nothing. */
  #fromFar(node: Node, kids: Node[]) {
    const [left, top] = this.isTall ? [50, 44] : [60, 52];
    const areas = kids.flatMap(({ box }) => (box ? [[box[0], box[1]]] : []));
    if (node.drawingArea) areas.push(node.drawingArea);
    // A card that has a sentence is known by it. Without one, its words are its picture.
    node.isText = !areas.length && !!node.bodyArea && !node.card.summary.html;
    if (node.isText) areas.push(node.bodyArea!);

    node.isPicture = areas.length > 0 && (this.isTall || !node.isTiny);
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

  /** On a phone, one thing is under the other: the title, the drawing, the words, the cards. */
  #tall(node: Node, kids: Node[], hasBody: boolean) {
    const isDrawn = !!node.card.drawing;
    const top = isDrawn ? (hasBody ? 900 : 700) : hasBody ? 640 : 400;
    if (isDrawn) node.drawingArea = [50, 330, 700, 340];
    if (hasBody) node.bodyArea = [50, isDrawn ? 690 : 0, 700, kids.length ? top - 14 : 0];
    this.#grid(kids, [50, top, 700, this.height - 40 - top], 0.62);
  }

  #drawn(node: Node, kids: Node[], hasBody: boolean) {
    const shown = this.onDrawing(node);
    const others = kids.filter(kid => !shown.some(s => s.node === kid));
    if (shown.some(({ spot }) => spot.length === 4)) this.#onPlaces(node, shown, others, hasBody);
    else if (shown.length) this.#besidePoints(node, shown, others, hasBody);
    else {
      if (hasBody) node.bodyArea = [60, 0, 520, 0];
      node.drawingArea = kids.length ? [600, 50, 940, 430] : [610, 60, 930, 880];
      this.#grid(kids, [600, 500, 940, 460]);
    }
  }

  /** The drawing has a place for each card: the card is laid on it. */
  #onPlaces(node: Node, shown: ReturnType<Layout['onDrawing']>, others: Node[], hasBody: boolean) {
    const [left, top, width, height] = [60, 310, 1480, 640];
    node.mode = 'places';
    node.drawingArea = [left, top, width, height];
    if (hasBody) node.bodyArea = [640, 56, others.length ? 380 : 900, 230];
    for (const { node: kid, spot } of shown) {
      const [x, y, w = 0.1, h = 0.1] = spot;
      const size = Math.min(w * width, (h * height * this.width) / this.height);
      const middle = [left + (x + w / 2) * width, top + (y + h / 2) * height] as const;
      kid.box = [middle[0] - size / 2, middle[1] - this.tallness(size) / 2, size];
    }
    this.#grid(others, hasBody ? [1060, 40, 480, 250] : [640, 40, 900, 250], 0.24);
  }

  /** The drawing shows a point for each card: the cards are on both sides, each with a line to its point. */
  #besidePoints(node: Node, shown: ReturnType<Layout['onDrawing']>, others: Node[], hasBody: boolean) {
    node.mode = 'points';
    node.drawingArea = hasBody ? [430, 330, 740, 640] : [400, 200, 800, 760];
    if (hasBody) node.bodyArea = [640, 56, 900, 240];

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
      const top = 330;
      const room = (960 - top) / side.length;
      const size = Math.min(310, ((room - 24) * this.width) / this.height);
      side.sort((a, b) => (spotOf.get(a)?.[1] ?? 1) - (spotOf.get(b)?.[1] ?? 1));
      for (const [i, kid] of side.entries())
        kid.box = [x + (310 - size) / 2, top + i * room + (room - this.tallness(size)) / 2, size];
    }
  }

  /**
   * As many columns as make the cards the biggest, and never wider than `most` of their parent. Every other column is
   * a little lower: the cards float, they are no table.
   */
  #grid(kids: Node[], [left, top, width, height]: Area, most = 0.36) {
    if (!kids.length) return;
    const shape = this.width / this.height;
    const gapFor = (columns: number) => Math.min(44, (width / columns) * 0.13);
    let [columns, best] = [1, 0];
    for (let c = 1; c <= kids.length; ++c) {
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
  }
}
