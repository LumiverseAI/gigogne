// The eye of the reader: the point of the world in the middle of the map, and how big a unit is on the screen.
import type { Layout } from './layout.ts';
import { clamp, mix, smooth } from './math.ts';
import type { Node, Tree } from './tree.ts';

/** A card that takes this share of the map is the one that one reads. Seen from its parent, a card alone takes less. */
export const READ = 0.68;

/** The part of the screen where the map is seen: a panel may stand beside it. */
export interface Region {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The point of the world in the middle of the map, and how big the world is drawn. */
interface Place {
  x: number;
  y: number;
  scale: number;
}

/** A flight, for who wants to know where it will be. Times are those of the images. */
export interface Path {
  readonly end: number;
  at(time: number): Place;
}

interface Wheel {
  scale: number;
  screen: [number, number];
  world: [number, number];
}

/** How much a flight rises: more, and it goes higher and faster. */
const RISE = 1.3;
/** The smallest letters of a card that one reads, in pixels. */
const LEAST_LETTERS = 12;
/** Between the paper of a long card and the end of the map, in pixels. */
const MARGIN = 14;
/** A page let go goes on for as long as this, in seconds, at the speed of the finger. */
const SLIDE = 0.32;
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
  #flight: Path | null = null;
  /** The wheel turns by jumps: the eye follows, and the point under the mouse stays under it. */
  #wheel: Wheel | null = null;
  /** The card that the reader reads. When it is longer than the map, it is a page to turn. */
  page: Node;
  /** Where the page goes, and how fast. */
  #turn: { y: number; speed: number } | null = null;
  /** The finger turns the page, and does not move the map. */
  #isOnPage = false;

  constructor(tree: Tree, layout: Layout, regionNow: () => Region, isStill: boolean) {
    this.#tree = tree;
    this.page = tree.root;
    this.#layout = layout;
    this.#regionNow = regionNow;
    this.#isStill = isStill;
  }

  get isFlying(): boolean {
    return !!this.#flight;
  }
  get isMoving(): boolean {
    return !!this.#flight || !!this.#wheel || !!this.#turn;
  }

  /**
   * The flight of which every view to come is known. None while the map has another size than when it left: each image
   * then finds its own.
   */
  get path(): Path | null {
    const goal = this.#regionNow();
    const isSettled = (['x', 'y', 'width', 'height'] as const).every(
      side => Math.abs(goal[side] - this.region[side]) < 0.5,
    );
    return isSettled ? this.#flight : null;
  }

  stop() {
    this.#flight = null;
    this.#wheel = null;
    this.#turn = null;
  }

  /**
   * The scale at which a card fills the map. Where there is little height, as in a window or a phone that lies down,
   * it goes on below: its letters would else be too small, and there is a page to turn.
   */
  scaleOf(node: Node, region = this.region): number {
    const width = node.goal![2];
    const margin = node === this.#tree.root ? 0.985 : 0.94;
    const { isTall, letters } = this.#layout;
    const widest = region.width / width;
    const whole = region.height / this.#layout.tallness(width);
    const least = isTall ? widest : (LEAST_LETTERS / letters) * (this.#layout.width / width);
    return margin * Math.min(widest, Math.max(whole, least));
  }

  /** Whether a card is a page to turn: its paper is longer than the map. */
  #isPage(node: Node, scale = this.scaleOf(node), region = this.region): boolean {
    return ((node.length * node.goal![2]) / this.#layout.width) * scale > region.height;
  }

  /** Where the eye is to read a card. A long one is read from its beginning. */
  #restAt(node: Node, region: Region) {
    const [x, y, width] = node.goal!;
    const scale = this.scaleOf(node, region);
    const middle = y + this.#layout.tallness(width) / 2;
    const isPage = this.#isPage(node, scale, region);
    return { x: x + width / 2, y: isPage ? this.#endsOf(node, scale, region)[0] : middle, scale };
  }

  /** The eye goes from the first to the second, from the beginning of a long card to its end. */
  #endsOf(node: Node, scale = this.scale, region = this.region): [first: number, last: number] {
    const [, top, width] = node.goal!;
    const half = (region.height / 2 - MARGIN) / scale;
    const first = top + half;
    return [first, Math.max(first, top + (node.length * width) / this.#layout.width - half)];
  }

  /** How much of the page is seen, and where: from 0 to 1. Nothing when it is not a page to turn. */
  get pageSeen(): [from: number, to: number] | undefined {
    const { page, scale } = this;
    if (!page.goal || !this.#isPage(page)) return undefined;
    const share = scale / this.scaleOf(page);
    if (share < 0.9 || share > 1.35) return undefined;
    const [, top, width] = page.goal;
    const all = (page.length * width) / this.#layout.width;
    const half = this.region.height / 2 / scale;
    return [clamp(0, (this.y - half - top) / all, 1), clamp(0, (this.y + half - top) / all, 1)];
  }

  /** Turns the page at once, with this share of it above the screen. */
  showPageFrom(share: number) {
    const [, top, width] = this.page.goal!;
    const all = (this.page.length * width) / this.#layout.width;
    const [first, last] = this.#endsOf(this.page);
    this.y = clamp(first, top + share * all + this.region.height / 2 / this.scale, last);
  }

  /** Whether the page has something more in this direction. */
  canTurn(direction: number): boolean {
    if (!this.pageSeen) return false;
    const [first, last] = this.#endsOf(this.page);
    const y = this.#turn?.y ?? this.y;
    const near = 2 / this.scale;
    return direction > 0 ? y < last - near : y > first + near;
  }

  /** Turns the page by so many pixels. `speed`: how much of the way is left behind in a second. */
  turn(pixels: number, speed = 14) {
    const [first, last] = this.#endsOf(this.page);
    const y = clamp(first, (this.#turn?.y ?? this.y) + pixels / this.scale, last);
    this.stop();
    this.#turn = { y, speed };
  }
  /** A finger on a page that goes on stops it. */
  stopPage() {
    this.#turn = null;
  }
  turnScreen(direction: 1 | -1) {
    if (this.canTurn(direction)) this.turn(direction * this.region.height * 0.85, 9);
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
      const under = this.#tree.wantedKids(node).filter(kid => {
        if (!kid.goal) return false;
        const [left, top, width] = kid.goal;
        const height = (this.#layout.heightOf(kid) * width) / this.#layout.width;
        return x >= left && y >= top && x <= left + width && y <= top + height;
      });
      // A long card that is read lies over those below it.
      const kid = under.find(({ unrolled, reach }) => unrolled || reach) ?? under[0];
      if (!kid || (isRead && this.scale / this.scaleOf(kid) <= READ)) return node;
      node = kid;
    }
  }

  /** Is there at once: at the start, or when the window has another size. */
  jumpTo(node: Node, share = 1) {
    this.stop();
    this.region = this.#regionNow();
    Object.assign(this, this.#restAt(node, this.region));
    this.scale *= share;
  }

  /**
   * The smoothest way between two views zooms out, slides and zooms in, all at once: one sees where one goes.
   * J. van Wijk and W. Nuij, "Smooth and efficient zooming and panning", 2003.
   */
  flyTo(node: Node) {
    this.stop();
    const region = this.#regionNow();
    const end = this.#restAt(node, region);
    const { x, y } = end;
    const [fromWidth, toWidth] = [region.width / this.scale, region.width / end.scale];
    const [dx, dy] = [x - this.x, y - this.y];
    const distance = Math.hypot(dx, dy);
    const start = { x: this.x, y: this.y };

    let length: number;
    /** Where one is at this point of the way: the point looked at, and the width seen. */
    let at: (way: number) => [x: number, y: number, width: number];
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
      const leaves = performance.now();
      const duration = clamp(480, length * 640, 1900);
      this.#flight = {
        end: leaves + duration,
        at: time => {
          const share = clamp(0, (time - leaves) / duration, 1);
          if (share === 1) return end;
          const [x, y, width] = at(spring(share) * length);
          return { x, y, scale: region.width / width };
        },
      };
    }
  }

  /** Zooms at a point of the screen. */
  zoomAt(x: number, y: number, factor: number) {
    this.#flight = null;
    this.#turn = null;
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

  /** One finger begins to move. Up or down on a long card, it turns the page; at its end, it moves the map again. */
  grab(dx: number, dy: number) {
    this.#isOnPage = Math.abs(dy) > Math.abs(dx) && this.canTurn(-dy);
  }

  pan(dx: number, dy: number) {
    this.stop();
    if (this.#isOnPage) {
      const [first, last] = this.#endsOf(this.page);
      this.y = clamp(first, this.y - dy / this.scale, last);
      return;
    }
    const last = Math.max(this.#tree.root.length, this.page.goal ? this.#endsOf(this.page)[1] : 0);
    this.x = clamp(0, this.x - dx / this.scale, this.#layout.width);
    this.y = clamp(0, this.y - dy / this.scale, last);
  }

  /** The finger lets go, at this speed in pixels for a second: a page goes on a little. */
  letGo(speed: number) {
    if (this.#isOnPage && !this.#isStill && Math.abs(speed) > 60) this.turn(-speed * SLIDE, 1 / SLIDE);
    this.#isOnPage = false;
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
    else if (this.#turn) {
      const { y, speed } = this.#turn;
      this.y = this.#isStill ? y : mix(this.y, y, 1 - Math.exp(-seconds * speed));
      if (Math.abs(y - this.y) * this.scale < 0.5) this.#turn = null;
    }
  }

  #fly(flight: Path, now: number) {
    Object.assign(this, flight.at(now));
    if (now >= flight.end) this.#flight = null;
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
