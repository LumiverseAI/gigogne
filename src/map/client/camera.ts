// The eye of the reader: the point of the world in the middle of the map, and how big a unit is on the screen.
import type { Layout } from './layout.ts';
import { clamp, mix, smooth } from './math.ts';
import type { Node, Tree } from './tree.ts';

/** The part of the screen where the map is seen: a panel may stand beside it. */
export interface Region {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface Flight {
  start: number;
  duration: number;
  length: number;
  /** Where one is at this point of the way: the point looked at, and the width seen. */
  at(way: number): [x: number, y: number, width: number];
  end: { x: number; y: number; scale: number };
  regionWidth: number;
}

interface Wheel {
  scale: number;
  screen: [number, number];
  world: [number, number];
}

/** How much a flight rises: more, and it goes higher and faster. */
const RISE = 1.3;
/** How strong the spring of a flight is: more, and it leaves faster and lands more slowly. */
const SPRING = 6.5;

export class Camera {
  x = 0;
  y = 0;
  scale = 1;
  region: Region = { x: 0, y: 0, width: 1, height: 1 };
  readonly #tree: Tree;
  readonly #layout: Layout;
  readonly #regionNow: () => Region;
  /** The reader asked their computer for less movement. */
  readonly #isStill: boolean;
  #flight: Flight | null = null;
  /** The wheel turns by jumps: the eye follows, and the point under the mouse stays under it. */
  #wheel: Wheel | null = null;

  constructor(tree: Tree, layout: Layout, regionNow: () => Region, isStill: boolean) {
    this.#tree = tree;
    this.#layout = layout;
    this.#regionNow = regionNow;
    this.#isStill = isStill;
  }

  get isFlying(): boolean {
    return !!this.#flight;
  }
  get isMoving(): boolean {
    return !!this.#flight || !!this.#wheel;
  }

  stop() {
    this.#flight = null;
    this.#wheel = null;
  }

  /** The scale at which a card fills the map. */
  scaleOf(node: Node, region = this.region): number {
    const width = node.goal![2];
    const margin = node === this.#tree.root ? 0.985 : 0.94;
    return margin * Math.min(region.width / width, region.height / this.#layout.tallness(width));
  }

  middleOf(node: Node): [number, number] {
    const [x, y, width] = node.goal!;
    return [x + width / 2, y + this.#layout.tallness(width) / 2];
  }

  toWorld(x: number, y: number): [number, number] {
    const { region, scale } = this;
    return [
      this.x + (x - region.x - region.width / 2) / scale,
      this.y + (y - region.y - region.height / 2) / scale,
    ];
  }

  /** The card at a point of the world. `isRead`: only when it is big enough to be read. */
  cardAt([x, y]: [number, number], isRead: boolean): Node {
    let node = this.#tree.root;
    for (;;) {
      const kid = this.#tree.wantedKids(node).find(({ goal }) => {
        if (!goal) return false;
        const [left, top, width] = goal;
        return x >= left && y >= top && x <= left + width && y <= top + this.#layout.tallness(width);
      });
      if (!kid || (isRead && this.scale / this.scaleOf(kid) <= 0.62)) return node;
      node = kid;
    }
  }

  /** Is there at once: at the start, or when the window has another size. */
  jumpTo(node: Node, share = 1) {
    this.stop();
    this.region = this.#regionNow();
    [this.x, this.y] = this.middleOf(node);
    this.scale = this.scaleOf(node) * share;
  }

  /**
   * The smoothest way between two views zooms out, slides and zooms in, all at once: one sees where one goes.
   * J. van Wijk and W. Nuij, "Smooth and efficient zooming and panning", 2003.
   */
  flyTo(node: Node) {
    this.stop();
    const region = this.#regionNow();
    const [x, y] = this.middleOf(node);
    const end = { x, y, scale: this.scaleOf(node, region) };
    const [fromWidth, toWidth] = [region.width / this.scale, region.width / end.scale];
    const [dx, dy] = [x - this.x, y - this.y];
    const distance = Math.hypot(dx, dy);
    const start = { x: this.x, y: this.y };

    let length: number;
    let at: Flight['at'];
    if (distance < fromWidth * 1e-6) {
      const rise = Math.log(toWidth / fromWidth) / RISE;
      length = Math.abs(rise);
      at = way => [x, y, fromWidth * Math.exp(Math.sign(rise) * RISE * way)];
    } else {
      const square = RISE * RISE;
      const slope = (width: number, side: number) => {
        const b =
          (toWidth ** 2 - fromWidth ** 2 + side * square ** 2 * distance ** 2) /
          (2 * width * square * distance);
        return Math.log(Math.sqrt(b * b + 1) - b);
      };
      const [r0, r1] = [slope(fromWidth, 1), slope(toWidth, -1)];
      length = (r1 - r0) / RISE;
      at = way => {
        const slide = Math.cosh(r0) * Math.tanh(RISE * way + r0) - Math.sinh(r0);
        const share = (fromWidth / (square * distance)) * slide;
        const width = (fromWidth * Math.cosh(r0)) / Math.cosh(RISE * way + r0);
        return [start.x + share * dx, start.y + share * dy, width];
      };
    }
    if (this.#isStill || !(length > 1e-4)) Object.assign(this, end);
    else {
      const duration = clamp(480, length * 640, 1900);
      this.#flight = { start: performance.now(), duration, length, at, end, regionWidth: region.width };
    }
  }

  /** Zooms at a point of the screen. */
  zoomAt(x: number, y: number, factor: number) {
    this.#flight = null;
    const world = this.toWorld(x, y);
    const card = this.cardAt(world, false);
    const nearest = this.#nearest(card);
    const from = this.#wheel?.scale ?? this.scale;
    // One who is already nearer than that is not pushed back.
    const most = Math.max(nearest, Math.min(from, this.scale * factor));
    this.#wheel = { scale: clamp(this.#farthest, from * factor, most), screen: [x, y], world };
  }

  /** Two fingers: the point of the world between them follows them. */
  pinch(from: [number, number], to: [number, number], factor: number) {
    this.stop();
    const world = this.toWorld(...from);
    const nearest = this.#nearest(this.cardAt(world, false));
    this.scale = clamp(this.#farthest, this.scale * factor, nearest);
    this.#hold(world, to);
  }

  pan(dx: number, dy: number) {
    this.stop();
    this.x = clamp(0, this.x - dx / this.scale, this.#layout.width);
    this.y = clamp(0, this.y - dy / this.scale, this.#layout.height);
  }

  /** One image: `now` and `seconds` since the last one. */
  step(now: number, seconds: number) {
    const goal = this.#regionNow();
    for (const side of ['x', 'y', 'width', 'height'] as const) {
      const gap = Math.abs(goal[side] - this.region[side]);
      const share = this.#flight ? 0.16 : this.#isStill || gap < 0.5 ? 1 : 0.2;
      this.region[side] = mix(this.region[side], goal[side], share);
    }
    if (this.#flight) this.#fly(this.#flight, now);
    else if (this.#wheel) this.#follow(this.#wheel, seconds);
  }

  #fly({ start, duration, length, at, end, regionWidth }: Flight, now: number) {
    const time = clamp(0, (now - start) / duration, 1);
    if (time === 1) {
      Object.assign(this, end);
      this.#flight = null;
      return;
    }
    const [x, y, width] = at(spring(time) * length);
    Object.assign(this, { x, y, scale: regionWidth / width });
  }

  #follow(wheel: Wheel, seconds: number) {
    const share = this.#isStill ? 1 : 1 - Math.exp(-seconds * 13);
    this.scale *= (wheel.scale / this.scale) ** share;
    this.#hold(wheel.world, wheel.screen);
    if (Math.abs(Math.log(wheel.scale / this.scale)) < 0.003) this.#wheel = null;
    // Seen whole, the map comes back to the middle.
    const whole = this.scaleOf(this.#tree.root);
    if (this.scale < whole * 1.5) {
      const pull = smooth(whole * 1.5, whole, this.scale) * 0.25;
      this.x = mix(this.x, this.#layout.width / 2, pull);
      this.y = mix(this.y, this.#layout.height / 2, pull);
    }
  }

  /** Puts a point of the world at a point of the screen. */
  #hold(world: [number, number], [x, y]: [number, number]) {
    const { region, scale } = this;
    this.x = world[0] - (x - region.x - region.width / 2) / scale;
    this.y = world[1] - (y - region.y - region.height / 2) / scale;
  }

  /** With cards inside, one goes to them. Without, one comes near to its words. */
  #nearest(card: Node): number {
    return this.scaleOf(card) * (card.kids.length ? 2.4 : 3);
  }
  get #farthest(): number {
    return this.scaleOf(this.#tree.root) * 0.9;
  }
}

/** From 0 to 1, as a spring that does not swing: it leaves at once, and lands softly. */
function spring(time: number): number {
  const at = (x: number) => 1 - (1 + SPRING * x) * Math.exp(-SPRING * x);
  return at(time) / at(1);
}
