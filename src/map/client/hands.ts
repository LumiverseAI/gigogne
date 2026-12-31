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
  mouse(x: number, y: number): void;
}

/** A finger that moves less than this, in pixels, is a click. */
const STILL = 6;
const KEY_ZOOM = 1.5;

export class Hands {
  readonly #map = byId('map');
  readonly #camera: Camera;
  readonly #wishes: Wishes;
  readonly #fingers = new Map<number, [number, number]>();
  #grip: { distance: number; middle: [number, number] } | null = null;
  #hasMoved = false;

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
    });
    addEventListener('pointermove', event => {
      if (event.pointerType === 'mouse')
        this.#wishes.mouse(event.clientX / innerWidth, event.clientY / innerHeight);
      this.#move(event.pointerId, [event.clientX, event.clientY]);
    });
    const lift = (event: PointerEvent) => {
      this.#fingers.delete(event.pointerId);
      this.#grip = null;
      if (this.#fingers.size) return;
      this.#map.classList.remove('held');
      if (this.#hasMoved) this.#wishes.letGo();
    };
    addEventListener('pointerup', lift);
    addEventListener('pointercancel', lift);
  }

  #move(finger: number, to: [number, number]) {
    const from = this.#fingers.get(finger);
    if (!from) return;
    if (!this.#hasMoved && Math.hypot(to[0] - from[0], to[1] - from[1]) < STILL) return;
    this.#hasMoved = true;
    this.#map.classList.add('held');
    this.#fingers.set(finger, to);
    if (this.#fingers.size === 1) {
      this.#camera.pan(to[0] - from[0], to[1] - from[1]);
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
      }[event.key];
      if (!action) return;
      event.preventDefault();
      action();
    });
  }
}
