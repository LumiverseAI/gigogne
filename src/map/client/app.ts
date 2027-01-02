// The map: everything is a card inside a card, and the camera makes it big or small. It knows no product: it reads a
// finished site, and lets each drawing draw.
import type { DrawingModules, PageData } from '../data.ts';
import { escapeHtml } from '../escape.ts';
import { Camera, type Region } from './camera.ts';
import { Cards } from './cards.ts';
import { byId } from './dom.ts';
import { Drawings } from './drawings.ts';
import { Finder } from './finder.ts';
import { Hands } from './hands.ts';
import { Layout } from './layout.ts';
import { mix } from './math.ts';
import { hashOf, type Node, Tree } from './tree.ts';
import { type MapWords, wordsIn } from './words.ts';

export function start(modules: DrawingModules) {
  new App(JSON.parse(byId('data').textContent!), modules);
}

/** Under this width, in pixels, the search opens below the map and not beside it. */
const NARROW = 1080;
const PANEL_WIDTH = 440;
/** So many options of a choice have room beside the search, on a phone. */
const MOST_BUTTONS = 3;

class App {
  readonly #data: PageData;
  readonly #words: MapWords;
  readonly #tree: Tree;
  readonly #layout: Layout;
  readonly #camera: Camera;
  readonly #drawings: Drawings;
  readonly #cards: Cards;
  readonly #finder: Finder;
  readonly #hands: Hands;
  readonly #isStill = matchMedia('(prefers-reduced-motion: reduce)').matches;
  /** The card that the reader reads, and the step of its drawing. */
  #here: Node;
  /** The one they go to. */
  #goal: Node;
  #step: Node | null = null;
  /** From 1 to 0 while the cards go to their new places. */
  #settling = 0;
  #lastImage = performance.now();
  #hashTimer = 0;

  constructor(data: PageData, modules: DrawingModules) {
    this.#data = data;
    this.#words = wordsIn(data.language);
    this.#tree = new Tree(data);
    this.#here = this.#goal = this.#tree.root;
    this.#layout = new Layout(this.#tree);
    this.#camera = new Camera(this.#tree, this.#layout, () => this.#region(), this.#isStill);
    this.#drawings = new Drawings(modules, this.#tree, this.#layout, this.#isStill);
    this.#cards = new Cards(
      this.#tree,
      this.#layout,
      this.#camera,
      this.#drawings,
      this.#words,
      this.#isStill,
    );
    this.#finder = new Finder(
      data,
      this.#tree,
      this.#words,
      () => this.#here,
      (node, isPreview) => this.#go(node, !isPreview),
    );
    this.#hands = new Hands(this.#camera, {
      click: (target, event) => this.#click(target, event),
      touch: () => this.#finder.close(true),
      letGo: () => this.#keepAddress(),
      out: () => this.#go(this.#step?.up ?? this.#here.up ?? this.#tree.root),
      into: () => {
        const [first] = this.#tree.wantedKids(this.#here);
        if (first) this.#go(first);
      },
      beside: step => this.#goBeside(step),
      whole: () => this.#go(this.#tree.root),
      search: () => this.#finder.focus(),
      mouse: at => {
        this.#cards.mouse = at;
      },
    });

    this.#writeWords();
    this.#restoreChoices();
    this.#listen();
    this.#open();
  }

  /** From the whole map, flies to the place that the address names. */
  #open() {
    this.#arrange(true);
    // Before the first image, each drawing says where it puts its cards.
    for (const node of this.#tree.nodes)
      if (node.goal && !this.#drawings.isProbed(node)) this.#drawings.probe(node, this.#cards.viewOf(node));
    this.#arrange(true);
    this.#camera.jumpTo(this.#tree.root, this.#isStill ? 1 : 0.8);
    this.#arrive(this.#tree.root);
    this.#go(this.#tree.atHash(location.hash) ?? this.#tree.root, false);
    requestAnimationFrame(now => this.#image(now));
  }

  #region(): Region {
    const isOpen = this.#finder?.isOpen ?? false;
    if (innerWidth > NARROW)
      return { x: 0, y: 64, width: innerWidth - (isOpen ? PANEL_WIDTH : 0), height: innerHeight - 64 };
    const bottom = isOpen ? innerHeight * 0.5 : innerHeight - 66;
    return { x: 0, y: 108, width: innerWidth, height: bottom - 108 };
  }

  #arrange(atOnce = false) {
    this.#drawings.hasMoved = false;
    this.#layout.arrange(innerWidth, atOnce);
    for (const node of this.#tree.nodes) if (!node.goal) this.#cards.hide(node);
    this.#cards.forgetAll();
    this.#settling = atOnce ? 0 : 1;
  }

  /** The screen has another size: the reader stays where they were, or is where they were going. */
  #resize() {
    const node = this.#camera.isFlying ? this.#goal : this.#here;
    const seen = this.#camera.pageSeen;
    this.#arrange(true);
    for (const around of this.#tree.pathTo(node)) this.#cards.prepare(around);
    this.#camera.jumpTo(node);
    this.#unrollTo(node);
    if (seen && node === this.#here) this.#camera.showPageFrom(seen[0]);
  }

  // ------------------------------------------------------------------------------------------ going

  #go(wanted: Node, isWritten = true) {
    const node = wanted.twin ?? wanted;
    let isNew = false;
    for (const around of this.#tree.pathTo(node)) {
      if (this.#tree.showAnyway(around)) isNew = true;
      if (this.#drawings.isProbed(around)) continue;
      this.#drawings.probe(around, this.#cards.viewOf(around));
      isNew = true;
    }
    if (isNew || !node.goal) this.#arrange();
    for (const around of this.#tree.pathTo(node)) this.#cards.prepare(around);
    this.#cards.prepareInside(node);
    if (isWritten && location.hash !== hashOf(node)) this.#writeAddress(node, 'pushState');

    if (this.#step) this.#cards.viewOf(this.#step).element.classList.remove('at');
    this.#step = isStep(node) ? node : null;
    if (this.#step) {
      this.#cards.viewOf(this.#step).element.classList.add('at');
      this.#drawings.show(node.up!, this.#step);
    }
    this.#goal = this.#step ? node.up! : node;
    this.#camera.flyTo(this.#goal);
    if (!this.#camera.isFlying) this.#unrollTo(this.#goal);
  }

  /** Who is there without a flight finds the long cards open: the ones below would else lie under the eye. */
  #unrollTo(node: Node) {
    this.#cards.unroll(this.#tree.pathTo(node), Infinity);
  }

  #goBeside(step: 1 | -1) {
    const here = this.#step ?? this.#here;
    if (!here.up) return;
    const all = this.#step ? here.up.shown.filter(isStep) : this.#tree.wantedKids(here.up);
    const next = all[(all.indexOf(here) + step + all.length) % all.length];
    if (next && next !== here) this.#go(next);
  }

  #click(target: Element, event: MouseEvent) {
    const copy = target.closest<HTMLElement>('.copy');
    if (copy) {
      this.#copy(copy);
      return;
    }
    const language = target.closest<HTMLElement>('.either > p button')?.dataset.language;
    if (language) {
      this.#speak(language);
      return;
    }
    if (target.closest('a[target], input, video, button:not(.enter)')) return;
    const link = target.closest('a');
    if (link) {
      event.preventDefault();
      const node = this.#linked(link.getAttribute('href') ?? '');
      if (node) this.#go(node);
      return;
    }
    const node = this.#cards.nodeOf(target);
    const isInDrawing = node === this.#here && target.closest('.near');
    if (isInDrawing) this.#drawings.pause();
    if (node && !isInDrawing && (node !== this.#here || this.#step)) this.#go(node);
  }

  /** A link of the words, "#/pump/rotor", or of a drawing, "#pump/rotor". */
  #linked(href: string): Node | undefined {
    if (href.startsWith('#/')) return this.#tree.atHash(href);
    return this.#tree.linked(href);
  }

  async #copy(button: HTMLElement) {
    const code = button.parentElement!.querySelector('code')!;
    try {
      await navigator.clipboard.writeText(code.textContent!);
    } catch {
      // A page opened from a file may not write there: the reader copies what is selected.
      getSelection()!.selectAllChildren(code);
      return;
    }
    button.textContent = this.#words.copied;
    setTimeout(() => {
      button.textContent = this.#words.copy;
    }, 1400);
  }

  /** The address of the page follows the reader who moves by hand. */
  #keepAddress() {
    clearTimeout(this.#hashTimer);
    this.#hashTimer = window.setTimeout(() => {
      if (this.#camera.isFlying || this.#finder.isOpen) return;
      this.#writeAddress(this.#step?.up === this.#here ? this.#step : this.#here, 'replaceState');
    }, 250);
  }

  #writeAddress(node: Node, how: 'pushState' | 'replaceState') {
    try {
      history[how](null, '', hashOf(node));
    } catch {
      // A page opened from a file may have no address: the map works without.
    }
  }

  /** The reader is in another card. */
  #arrive(node: Node) {
    this.#here = node;
    this.#camera.page = node;
    const path = this.#tree.pathTo(node);
    byId('path').innerHTML = path
      .map((n, i) => {
        const title = escapeHtml(n.card.title);
        if (i === path.length - 1) return `<span aria-current="page">${title}</span>`;
        return `<a href="${escapeHtml(hashOf(n))}">${title}</a>`;
      })
      .join('<span aria-hidden="true">›</span>');
    // On a small screen the end of the path is what one needs.
    byId('path').scrollLeft = 1e4;
    document.title = node.up ? `${node.card.title} · ${this.#data.title}` : this.#data.title;
    if (node.up) byId('hint').classList.add('gone');

    const { living } = this.#drawings;
    if (living && path.includes(living))
      this.#drawings.show(living, path[path.indexOf(living) + 1] ?? this.#stepOf(living));
  }

  #stepOf(node: Node): Node | undefined {
    return this.#step?.up === node ? this.#step : undefined;
  }

  // ------------------------------------------------------------------------------------------ each image

  #image(now: number) {
    requestAnimationFrame(next => this.#image(next));
    const seconds = Math.min((now - this.#lastImage) / 1000, 0.05);
    this.#lastImage = now;

    this.#drawings.follow();
    if (this.#drawings.hasMoved && !this.#camera.isFlying) this.#arrange();
    this.#camera.step(now, seconds);
    if (!this.#camera.isMoving && this.#cards.isAtRest(this.#here)) return;
    this.#settle(seconds);
    const here = this.#camera.cardAt([this.#camera.x, this.#camera.y], true);
    if (here !== this.#here) {
      this.#arrive(here);
      if (!this.#camera.isFlying && !this.#finder.isOpen) this.#keepAddress();
    }
    const isArranging = this.#unroll(seconds) || this.#settling > 0;
    const isMoving = isArranging || this.#camera.isMoving;
    this.#cards.paint(this.#here, now, seconds, isMoving, isArranging);
    this.#wakeDrawing();
    this.#paintBar();
    if (!isMoving && !this.#hands.isBusy) this.#cards.makeAhead(this.#here);
    // For who watches the page from outside: a test, or a program that takes pictures.
    Object.assign(byId('map').dataset, {
      here: this.#here.card.address,
      moving: String(isMoving || this.#cards.isWriting),
    });
  }

  /** The long cards that the reader is in, or goes to, show all their paper. */
  #unroll(seconds: number): boolean {
    const read = this.#camera.isFlying ? this.#goal : this.#here;
    return this.#cards.unroll(this.#tree.pathTo(read), seconds);
  }

  /** Where one is on a page that is longer than the map. */
  #paintBar() {
    const { style } = byId('bar');
    const seen = this.#camera.pageSeen;
    style.opacity = seen ? '1' : '0';
    // On a phone the buttons would hide the words: one goes out by the path, or with two fingers.
    byId('zoom').classList.toggle('aside', !!seen);
    if (!seen) return;
    const { y, height } = this.#camera.region;
    const [from, to] = seen;
    style.transform = `translateY(${y + from * height}px)`;
    style.height = `${(to - from) * height}px`;
  }

  /** The cards go to their new places. */
  #settle(seconds: number) {
    if (!this.#settling) return;
    this.#settling = Math.max(0, this.#settling - seconds * 1.4);
    const share = this.#isStill || !this.#settling ? 1 : 1 - Math.exp(-seconds * 9);
    for (const { place, goal } of this.#tree.nodes)
      if (place && goal) for (const i of [0, 1, 2] as const) place[i] = mix(place[i], goal[i], share);
  }

  /** The drawing nearest to the reader comes to life. */
  #wakeDrawing() {
    let node: Node | null = this.#here;
    while (node && !node.card.drawing) node = node.up;
    if (!node) this.#drawings.leaveFilm();
    if (!node || node === this.#drawings.living || !node.drawingArea) return;
    const view = this.#cards.viewOf(node);
    if (!view.isOn || view.nearness <= 0.3) return;
    const isNear = this.#camera.scale / this.#camera.scaleOf(node) > 0.45;
    if (this.#camera.isFlying && this.#drawings.living && !isNear) return;
    this.#drawings.start(node, view);
    this.#drawings.show(node, this.#stepOf(node));
  }

  // ------------------------------------------------------------------------------------------ around the map

  #writeWords() {
    byId('hint').textContent = this.#words.hint;
    const labels = { in: this.#words.zoomIn, out: this.#words.zoomOut };
    for (const [zoom, label] of Object.entries(labels))
      document.querySelector(`[data-zoom=${zoom}]`)!.ariaLabel = label;
    document.querySelector('[data-zoom=all]')!.textContent = this.#words.all;
  }

  #listen() {
    byId('map').addEventListener('wheel', () => byId('hint').classList.add('gone'), { once: true });
    byId('path').onclick = event => {
      const link = (event.target as Element).closest('a');
      const node = link && this.#linked(link.getAttribute('href')!);
      if (!node) return;
      event.preventDefault();
      this.#go(node);
    };
    addEventListener('popstate', () => {
      const node = this.#tree.atHash(location.hash);
      if (node) this.#go(node, false);
    });
    let timer = 0;
    addEventListener('resize', () => {
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        this.#resize();
      }, 120);
    });
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
      this.#drawings.stop();
      this.#cards.forgetAll(true);
    });
  }

  /** All the code of the site is now in this language, where it exists. */
  #speak(language: string) {
    const seen = this.#camera.pageSeen;
    this.#cards.language = language;
    this.#cards.forgetAll();
    for (const around of this.#tree.pathTo(this.#here)) this.#cards.prepare(around);
    if (seen) this.#camera.showPageFrom(seen[0]);
    try {
      localStorage.setItem('code', language);
    } catch {
      // The browser keeps nothing.
    }
  }

  #restoreChoices() {
    try {
      this.#cards.language = localStorage.getItem('code') ?? '';
      const kept = JSON.parse(localStorage.getItem('chosen') ?? '{}');
      for (const { name, options } of this.#data.choices)
        if (options.some(option => option.name === kept[name])) this.#tree.chosen[name] = kept[name];
    } catch {
      // Nothing was kept, or the browser keeps nothing.
    }
    const choices = byId('choices');
    choices.innerHTML = this.#data.choices.map(choiceHtml).join('');
    this.#showChoices();
    choices.onclick = event => {
      const button = (event.target as Element).closest('button');
      if (!button) return;
      // A second click takes the choice back.
      const option = button.ariaPressed === 'true' ? '' : button.value;
      this.#choose(button.parentElement!.dataset.choice!, option);
    };
    choices.onchange = event => {
      const menu = event.target as HTMLSelectElement;
      this.#choose(menu.parentElement!.dataset.choice!, menu.value);
    };
  }

  #showChoices() {
    for (const group of byId('choices').querySelectorAll<HTMLElement>('[data-choice]')) {
      const chosen = this.#tree.chosen[group.dataset.choice!] ?? '';
      for (const button of group.querySelectorAll('button'))
        button.ariaPressed = `${button.value === chosen}`;
      for (const menu of group.querySelectorAll('select')) menu.value = chosen;
    }
  }

  /** An empty option takes the choice back. */
  #choose(name: string, option: string) {
    const { chosen } = this.#tree;
    chosen[name] = option || undefined;
    this.#tree.forgetAnyway();
    try {
      localStorage.setItem('chosen', JSON.stringify(chosen));
    } catch {
      // The browser keeps nothing: the choice holds until the page is closed.
    }
    this.#showChoices();
    this.#arrange();
    // When the card that was read steps aside, the reader is in the one around it.
    const path = this.#tree.pathTo(this.#here);
    const aside = path.findIndex(node => !this.#tree.isWanted(node));
    this.#go(aside < 0 ? this.#here : path[aside - 1]!);
  }
}

/** Few options are buttons side by side. More of them would hide the map: they are a menu. */
function choiceHtml({ name, options }: PageData['choices'][number]) {
  const label = escapeHtml(name);
  const names = options.map(option => [escapeHtml(option.name), escapeHtml(option.label)]);
  const inside =
    options.length > MOST_BUTTONS
      ? `<select aria-label="${label}"><option value="">${label}…</option>${names
          .map(([value, text]) => `<option value="${value}">${text}</option>`)
          .join('')}</select>`
      : names.map(([value, text]) => `<button type="button" value="${value}">${text}</button>`).join('');
  return `<div role="group" aria-label="${label}" data-choice="${label}">${inside}</div>`;
}

/** Its drawing shows it nowhere: it is a step of the drawing, and the reader stays at the picture. */
const isStep = (node: Node) =>
  !!node.up?.hasSteps && node.up.shown.includes(node) && !node.up.spots[node.card.address];
