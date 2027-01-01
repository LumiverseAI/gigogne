// The elements of one card, and what was last done to them: an image only touches what changes.
import { newElement } from './dom.ts';

export class View {
  readonly element = newElement('div', 'card');
  readonly picture = newElement('div', 'picture', this.element);
  readonly head = newElement('div', 'head', this.element);
  readonly body = newElement('div', 'body', this.element);
  /** The titles of its cards, when they are in a list. */
  readonly rows = newElement('div', 'rows', this.element);
  readonly more = newElement('button', 'more', this.element);
  /** The whole card is a button from far: a click, or the keyboard, enters it. */
  readonly enter = newElement('button', 'enter', this.element);
  title: HTMLElement | null = null;
  lead: HTMLElement | null = null;
  tag: HTMLElement | null = null;
  /** The sign of its state, alone and big, while its tag is too small to be read. */
  sign: HTMLElement | null = null;

  /** Its words are there, for the place it now has. */
  isFilled = false;
  /** It is on the screen. */
  isOn = false;
  /** It or a card inside it is on the screen. */
  isLit = false;
  /** Where it is on the screen. */
  screen: [x: number, y: number, width: number, height: number] = [0, 0, 0, 0];

  /** Seen from far: how wide and how big its head is, and whether its sentence and its tag are seen. */
  farWidth = 0;
  farScale = 1;
  farLead = 0;
  farTag = 0;
  /** Without its tag, its title goes up by this. */
  lift = 0;
  /** Where its paper ends, when that is before its words do. */
  end = 0;
  /** The scale of its head at this moment. */
  scale = 1;

  /** From 0, it is far, to 1, it is read. */
  nearness = -1;
  readonly #styles = new Map<HTMLElement, number>();
  #near: HTMLElement | undefined;
  #far: HTMLElement | undefined;

  constructor() {
    this.more.type = 'button';
    this.enter.type = 'button';
    this.element.style.display = 'none';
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

  setInert(isInert: boolean) {
    if (this.element.inert !== isInert) this.element.inert = isInert;
  }

  forget() {
    this.isFilled = false;
    this.nearness = -1;
    this.end = -1;
    this.#styles.clear();
  }

  setOpacity(element: HTMLElement | null, opacity: number) {
    if (!element || Math.abs((this.#styles.get(element) ?? -1) - opacity) < 0.01) return;
    this.#styles.set(element, opacity);
    element.style.opacity = String(opacity);
  }
}
