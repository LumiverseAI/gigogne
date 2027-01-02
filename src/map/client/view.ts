// The elements of one card, and what was last done to them: an image only touches what changes.
import { newElement } from './dom.ts';

export class View {
  readonly element = newElement('div', 'card');
  readonly picture = newElement('div', 'picture', this.element);
  /** Its title and its sentence as they are seen from far. The head has the same words, for who reads the card. */
  readonly cover = newElement('div', 'head cover', this.element);
  readonly head = newElement('div', 'head', this.element);
  readonly body = newElement('div', 'body', this.element);
  /** The titles of its cards, when they are in a list. */
  readonly rows = newElement('div', 'rows', this.element);
  readonly more = newElement('button', 'more', this.element);
  /** The whole card is a button from far: a click, or the keyboard, enters it. */
  readonly enter = newElement('button', 'enter', this.element);
  /** The sign of its state, alone and big, while its tag is too small to be read. */
  sign: HTMLElement | null = null;

  /** Its cover is written, for the place it now has, and so are the words to read. */
  isCovered = false;
  isWritten = false;
  /** How much of them is seen: what is written before the eyes of the reader comes softly. */
  coverShare = 0;
  wordsShare = 0;
  /** It is on the screen. */
  isOn = false;
  /** It or a card inside it is on the screen. */
  isLit = false;
  /** Where it is on the sheet. */
  place: [x: number, y: number, width: number, height: number] = [0, 0, 0, 0];
  /** What the browser was last told of its place. Empty: it must be told again. */
  written = '';

  /** Seen from far: where its title is and how big, and whether its sentence and its tag are seen. */
  farTop = 0;
  farScale = 1;
  farLead = 0;
  farTag = 0;
  /** Where the title is in the cover, and in the head: one lies over the other while they change. */
  coverTitle = 0;
  headTitle = 0;
  /** Where its paper ends, when that is before its words do. */
  end = 0;
  /** The scale of its head at this moment. */
  scale = 1;

  /** From 0, it is far, to 1, it fills the map. */
  nearness = -1;
  /** One reads it, or sees it from far. Absent: nobody knows yet. */
  isNear?: boolean;
  /** How much of each is seen, from 0 to 1: of what one reads, and of the parts that are there from far. */
  seen: { near?: number; title?: number; lead?: number; tag?: number; picture?: number } = {};
  /** How far its title is, from 0 to 1, between its place in the cover and its place in the head. */
  way = -1;
  readonly #styles = new Map<HTMLElement, number>();
  readonly #parts = new Map<string, HTMLElement | null>();
  #near: HTMLElement | undefined;
  #far: HTMLElement | undefined;

  constructor() {
    this.more.type = 'button';
    this.enter.type = 'button';
    this.cover.ariaHidden = 'true';
    this.leave();
    // Each card says its title itself.
    this.rows.ariaHidden = 'true';
  }

  /** Where its drawing is, seen from near. */
  get near(): HTMLElement {
    this.#near ??= newElement('div', 'near', this.picture);
    return this.#near;
  }
  /** Where its drawing is, seen from far. */
  get far(): HTMLElement {
    this.#far ??= newElement('div', 'far', this.picture);
    return this.#far;
  }

  /** Its cover or its head was written: their parts are others. */
  forgetParts() {
    this.#parts.clear();
  }

  /** A part of the cover, or of the head: found once, until it is written again. */
  part(of: 'cover' | 'head', name: string): HTMLElement | null {
    const key = of + name;
    let found = this.#parts.get(key);
    if (found === undefined) {
      found = this[of].querySelector<HTMLElement>(name);
      this.#parts.set(key, found);
    }
    return found;
  }

  /** It is no longer on the screen. */
  leave() {
    this.isOn = false;
    this.seen = {};
    this.written = '';
    this.element.style.opacity = '0';
    this.element.classList.add('away');
  }

  /** The browser works for each style that one writes, even for the same: most cards stay where they are. */
  put(width: number, height: number, unit: number, zIndex: number, opacity: number) {
    const [x, y] = this.place;
    const transform = `translate(${x}px,${y}px) scale(${unit})`;
    const written = `${transform}${width} ${height} ${zIndex} ${opacity}`;
    if (written === this.written) return;
    this.written = written;
    Object.assign(this.element.style, {
      width: `${width}px`,
      height: `${height}px`,
      zIndex: String(zIndex),
      transform,
      opacity: String(opacity),
    });
  }

  setInert(isInert: boolean) {
    if (this.element.inert !== isInert) this.element.inert = isInert;
  }

  forget() {
    this.isCovered = this.isWritten = false;
    this.nearness = -1;
    this.end = -1;
    this.#styles.clear();
  }

  /** What one does not see is not there: it takes no finger, and hides nothing under it. */
  setOpacity(element: HTMLElement | null, opacity: number) {
    if (!element) return;
    const change = Math.abs((this.#styles.get(element) ?? -1) - opacity);
    // The end of a change is always reached: what is nearly gone would else be a shadow that stays.
    if (!change || (change < 0.01 && opacity > 0 && opacity < 1)) return;
    this.#styles.set(element, opacity);
    element.style.opacity = String(opacity);
    element.style.visibility = opacity ? '' : 'hidden';
  }
}
