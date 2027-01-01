// The mouse, the fingers and the keyboard.
import type { Camera } from './camera.ts';
import { byId } from './dom.ts';

/** What the reader asks for: the map does it. */
export interface Wishes {
  click(target: Element, event: MouseEvent): void;
  /** The reader put a hand on the map. */
  touch(): void;
  /** The reader moved the map by hand, and let it go. */
  letGo(): void;
  out(): void;
  into(): void;
  beside(step: 1 | -1): void;
  whole(): void;
  search(): void;
  /** Where the mouse is now, in pixels; null when it left the page. */
  mouse(at: [number, number] | null): void;
}

/** A finger that moves less than this, in pixels, is a click. */
const STILL = 6;
const KEY_ZOOM = 1.5;
/** After so many milliseconds without a turn of the wheel, the next one is another gesture. */
const PAUSE = 220;
/** The speed of a finger is that of its last movements, for as many milliseconds. */
const LAST_MOVES = 90;

export class Hands {
  readonly #map = byId('map');
  readonly #camera: Camera;
  readonly #wishes: Wishes;
  readonly #fingers = new Map<number, [number, number]>();
  #grip: { distance: number; middle: [number, number] } | null = null;
  #hasMoved = false;
  /** The last places of the finger, to know how fast it goes when it lets go. */
  #trail: { y: number; time: number }[] = [];
  /** What the wheel does until it pauses: it turns the page of a long card, or it zooms. */
  #wheel = { time: -Infinity, isTurning: false };

  constructor(camera: Camera, wishes: Wishes) {
    this.#camera = camera;
    this.#wishes = wishes;
    this.#listenToPointers();
    this.#listenToWheel();
    this.#listenToKeys();
    byId('zoom').onclick = event => {
      const zoom = (event.target as HTMLElement).dataset.zoom;
      if (zoom === 'all') wishes.whole();
      else if (zoom) this.#zoomMiddle(zoom === 'in' ? 1.7 : 1 / 1.7);
    };
  }

  get isBusy(): boolean {
    return this.#fingers.size > 0;
  }

  #zoomMiddle(factor: number) {
    const { x, y, width, height } = this.#camera.region;
    this.#camera.zoomAt(x + width / 2, y + height / 2, factor);
  }

  #listenToPointers() {
    this.#map.addEventListener('click', event => {
      if (this.#hasMoved) event.preventDefault();
      else this.#wishes.click(event.target as Element, event);
      this.#hasMoved = false;
    });
    this.#map.addEventListener('pointerdown', event => {
      this.#hasMoved = false;
      this.#wishes.touch();
      const target = event.target as Element;
      // A drawing in 3D is turned with the mouse, and a slider is moved.
      const isForDrawing = event.pointerType === 'mouse' && target.matches('.near canvas');
      if (target.closest('input, video') || isForDrawing) return;
      this.#fingers.set(event.pointerId, [event.clientX, event.clientY]);
      this.#grip = null;
      this.#trail = [];
      this.#camera.stopPage();
    });
    addEventListener('pointermove', event => {
      if (event.pointerType === 'mouse') this.#wishes.mouse([event.clientX, event.clientY]);
      this.#move(event.pointerId, [event.clientX, event.clientY], event.timeStamp);
    });
    document.documentElement.addEventListener('pointerleave', () => this.#wishes.mouse(null));
    const lift = (event: PointerEvent) => {
      this.#fingers.delete(event.pointerId);
      this.#grip = null;
      if (this.#fingers.size) return;
      this.#map.classList.remove('held');
      if (!this.#hasMoved) return;
      this.#camera.letGo(this.#speedAt(event.timeStamp));
      this.#wishes.letGo();
    };
    addEventListener('pointerup', lift);
    addEventListener('pointercancel', lift);
  }

  /** In pixels for a second. A finger that rested before it let go has none. */
  #speedAt(now: number): number {
    const last = this.#trail.filter(({ time }) => now - time < LAST_MOVES);
    const [from, to] = [last[0], last.at(-1)];
    return from && to && to.time > from.time ? ((to.y - from.y) * 1000) / (to.time - from.time) : 0;
  }

  #move(finger: number, to: [number, number], time: number) {
    const from = this.#fingers.get(finger);
    if (!from) return;
    const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
    if (!this.#hasMoved) {
      if (Math.hypot(dx, dy) < STILL) return;
      this.#camera.grab(dx, dy);
    }
    this.#hasMoved = true;
    this.#trail = [...this.#trail.slice(-8), { y: to[1], time }];
    this.#map.classList.add('held');
    this.#fingers.set(finger, to);
    if (this.#fingers.size === 1) {
      this.#camera.pan(dx, dy);
      return;
    }
    const [a, b] = [...this.#fingers.values()] as [[number, number], [number, number]];
    const distance = Math.hypot(a[0] - b[0], a[1] - b[1]);
    const middle: [number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if (this.#grip) this.#camera.pinch(this.#grip.middle, middle, distance / this.#grip.distance);
    this.#grip = { distance, middle };
  }

  #listenToWheel() {
    this.#map.addEventListener(
      'wheel',
      event => {
        event.preventDefault();
        const pixels = event.deltaY * (event.deltaMode ? 30 : 1);
        if (event.timeStamp - this.#wheel.time > PAUSE)
          this.#wheel.isTurning = !event.ctrlKey && this.#camera.canTurn(pixels);
        this.#wheel.time = event.timeStamp;
        if (this.#wheel.isTurning && !event.ctrlKey) {
          this.#camera.turn(pixels);
          return;
        }
        // Two fingers on a trackpad arrive as a wheel with Ctrl, in small steps.
        const speed = event.ctrlKey ? 0.008 : 0.0028;
        const factor = Math.exp(-Math.min(160, Math.max(-160, pixels)) * speed);
        this.#camera.zoomAt(event.clientX, event.clientY, factor);
      },
      { passive: false },
    );
  }

  #listenToKeys() {
    addEventListener('keydown', event => {
      const target = event.target as Element;
      const isTyping = target instanceof Element && target.matches('input, video, #choices *');
      const wantsSearch = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k';
      if (wantsSearch || (event.key === '/' && !isTyping)) {
        event.preventDefault();
        this.#wishes.search();
        return;
      }
      if (isTyping || event.ctrlKey || event.altKey || event.metaKey) return;
      const isButton = target instanceof Element && target.matches('button, a');
      const action = {
        Escape: () => this.#wishes.out(),
        Backspace: () => this.#wishes.out(),
        ArrowUp: () => this.#wishes.out(),
        ArrowDown: () => this.#wishes.into(),
        ArrowRight: () => this.#wishes.beside(1),
        ArrowLeft: () => this.#wishes.beside(-1),
        '+': () => this.#zoomMiddle(KEY_ZOOM),
        '-': () => this.#zoomMiddle(1 / KEY_ZOOM),
        Home: () => this.#wishes.whole(),
        PageDown: () => this.#camera.turnScreen(1),
        PageUp: () => this.#camera.turnScreen(-1),
        ' ': isButton ? undefined : () => this.#camera.turnScreen(event.shiftKey ? -1 : 1),
      }[event.key];
      if (!action) return;
      event.preventDefault();
      action();
    });
  }
}
