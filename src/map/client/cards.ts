// The cards on the screen: each has its elements, its words when it comes near, and one place for each image.

import { escapeHtml } from '../escape.ts';
import type { Camera } from './camera.ts';
import { byId, newElement } from './dom.ts';
import type { Drawings } from './drawings.ts';
import type { Layout } from './layout.ts';
import { clamp, mix, smooth } from './math.ts';
import type { Node, Tree } from './tree.ts';
import { View } from './view.ts';
import type { MapWords } from './words.ts';

/** Under this width, in pixels, a card is not drawn. */
const SMALLEST = 12;
/** Under this one it is only paper: nobody would read its words. */
const SMALLEST_READ = 40;
/** The letters of a long text, in the units of a card: one zooms to read them, and nothing leaves the paper. */
const SMALLEST_LETTERS = 6;
/** Under this size the title gives some of its room to the words below it. */
const EASY_LETTERS = 15;
/** So many cards are made before anybody sees them, and no more: the others are made when one comes to them. */
const MADE_AHEAD = 900;

/** Between far, 0, and near, 1: where the lines of a title change. */
const TURN = 0.4;

/** What a card has from the one around it. */
interface Around {
  opacity: number;
  nearness: number;
  /** How far it floats from its place, in pixels. */
  shift: [x: number, y: number];
}

export class Cards {
  readonly #map = byId('map');
  readonly #lines = document.getElementById('lines') as unknown as SVGSVGElement;
  readonly #views = new Map<Node, View>();
  readonly #nodes = new WeakMap<Element, Node>();
  readonly #tree: Tree;
  readonly #layout: Layout;
  readonly #camera: Camera;
  readonly #drawings: Drawings;
  readonly #words: MapWords;
  readonly #isStill: boolean;
  #next = 0;
  /** Where the mouse is, in shares of the screen: the cards move a little away from it. */
  mouse: [number, number] = [0.5, 0.5];

  constructor(
    tree: Tree,
    layout: Layout,
    camera: Camera,
    drawings: Drawings,
    words: MapWords,
    isStill: boolean,
  ) {
    this.#tree = tree;
    this.#layout = layout;
    this.#camera = camera;
    this.#drawings = drawings;
    this.#words = words;
    this.#isStill = isStill;
    this.#map.append(this.#lines);
  }

  /** The card of an element of the page. */
  nodeOf(element: Element | null): Node | undefined {
    const card = element?.closest('.card');
    return card ? this.#nodes.get(card) : undefined;
  }

  viewOf(node: Node): View {
    const known = this.#views.get(node);
    if (known) return known;
    const view = new View();
    this.#views.set(node, view);
    this.#nodes.set(view.element, node);
    const { element, enter } = view;
    element.classList.add(node.paper, ...(node.card.look ? [node.card.look] : []));
    if (node.color) element.style.setProperty('--card-color', `light-dark(${node.color})`);
    element.style.zIndex = String(node.depth * 2);
    enter.ariaLabel = `${this.#words.enter}: ${node.card.title}. ${node.card.summary.text}`;
    this.#map.append(element);
    return view;
  }

  /** The words are written again, for the places the cards now have. */
  forgetAll(withPictures = false) {
    this.#next = 0;
    for (const view of this.#views.values()) {
      view.forget();
      if (withPictures) view.far.dataset.size = '';
    }
  }

  // ------------------------------------------------------------------------------------------ the words of a card

  #fill(node: Node): View {
    const view = this.viewOf(node);
    if (this.#drawings.living === node) this.#drawings.stop();
    if (!this.#drawings.isProbed(node)) this.#drawings.probe(node, view);
    view.forget();
    view.isFilled = true;
    this.#writeHead(node, view);
    this.#writeBody(node, view);
    const aside = this.#tree.asideIn(node).length;
    view.more.hidden = !aside;
    view.more.textContent = `${aside} ${this.#words.more}`;

    const height = view.head.offsetHeight;
    this.#sizeFromNear(node, view, height);
    const { headScale } = node;
    for (const share of [1, 0.8, 0.62]) {
      node.headScale = headScale * share;
      if (this.#sizeBody(node, view, height) >= EASY_LETTERS) break;
    }
    this.#sizeFromFar(node, view);
    view.picture.style.display = node.drawingArea ? '' : 'none';
    if (node.drawingArea) this.#drawings.picture(node, view);
    return view;
  }

  #writeHead(node: Node, view: View) {
    const { card } = node;
    const { state } = card;
    const tag = [
      card.label && escapeHtml(card.label),
      state && `<span><i class="sign ${escapeHtml(state.sign)}"></i>${escapeHtml(state.label)}</span>`,
      `<span class="unseen">${countDone(node)}</span>`,
    ];
    const hasTag = !!(card.label || state);
    const farSign = state ? `<i class="sign from-far ${escapeHtml(state.sign)}"></i>` : '';
    // A name of code may be cut at its joints.
    const title = escapeHtml(card.title).replace(/([:_.])(?=\w)|([a-z])(?=[A-Z])/g, '$&<wbr>');
    const isCode = !/\s/.test(card.title) && /[_:(]/.test(card.title);
    view.head.style.width = `${node.headWidth}px`;
    view.head.innerHTML = [
      farSign,
      hasTag ? `<p class="tag">${tag.filter(Boolean).join('')}</p>` : '',
      `<h2${isCode ? ' class="code"' : ''}>${title}</h2>`,
      card.summary.html ? `<p class="lead">${card.summary.html}</p>` : '',
    ].join('');
    view.title = view.head.querySelector('h2');
    view.lead = view.head.querySelector('.lead');
    view.tag = view.head.querySelector('.tag');
    view.sign = view.head.querySelector('.from-far');
  }

  #writeBody(node: Node, view: View) {
    const { body, brought } = node.card;
    view.body.innerHTML = body.html;
    for (const button of view.body.querySelectorAll('.copy')) button.textContent = this.#words.copy;
    for (const link of view.body.querySelectorAll('.open')) link.textContent = this.#words.open;
    if (!brought || node.up?.card.brought) return;
    const line = newElement('p', brought.isOld ? 'brought old' : 'brought', view.body);
    line.textContent = `${brought.isOld ? this.#words.isOld : this.#words.readOn} ${brought.day}`;
  }

  /**
   * From far the title is as big as its room allows, with its sentence when there is room for both. A narrow head
   * makes big letters: it is as narrow as its longest word, and widens until its lines have room.
   */
  #sizeFromFar(node: Node, view: View) {
    const { head, title, lead, tag } = view;
    const [, top, width, room] = node.farArea;
    // On a phone its words begin just under its title seen from near.
    const height = node.isText && this.#layout.isTall ? view.body.offsetTop - top - 6 : room;
    title!.style.width = 'min-content';
    // A browser says 80 for 80.4, and would cut the word.
    const longestWord = title!.offsetWidth + 1;
    title!.style.width = '';

    view.farTag = node.isTiny ? 0 : 1;
    // Its state is seen from anywhere: the sign takes the place of the line above the title.
    view.lift = node.isTiny && tag && !view.sign ? title!.offsetTop : 0;
    const most = this.#layout.isTall ? 2.9 : node.isPicture ? 2 : 2.85;
    const biggest = width / Math.max(longestWord, width / most);
    /** How big the letters are when all this has room. Its lines depend on it, so it is looked for. */
    const fit = (last: HTMLElement, least: number): number => {
      for (let scale = biggest; ; scale *= 0.93) {
        head.style.width = `${width / scale}px`;
        if ((last.offsetTop + last.offsetHeight - view.lift) * scale <= height) return scale;
        if (scale < least) return 0;
      }
    };
    const withLead = lead && !node.isTiny ? fit(lead, node.isPicture ? 1.35 : 2.2) : 0;
    view.farLead = withLead ? 1 : 0;
    view.farScale = withLead || fit(title!, 0.5) || 0.5;
    view.farWidth = width / view.farScale;
  }

  #sizeFromNear(node: Node, view: View, height: number) {
    const { height: H, isTall } = this.#layout;
    if (node.headScale === 1.9) node.headScale = Math.min(1.9, (H - 130) / height);
    view.headX = isTall ? 50 : 60;
    view.headY = 50;
  }

  /** The words are as big as their room allows. Returns the size of their letters: any, when the title takes no room. */
  #sizeBody(node: Node, view: View, headHeight: number): number {
    const { style } = view.body;
    style.display = node.bodyArea ? '' : 'none';
    if (!node.bodyArea) return Infinity;
    const { height: H, isTall } = this.#layout;
    const [left, wantedTop, width, height] = node.bodyArea;
    const belowHead = view.headY + headHeight * node.headScale + 26;
    const top = !wantedTop || isTall ? Math.max(wantedTop, belowHead) : wantedTop;
    const last = H - 50 - (view.more.hidden ? 0 : 90);
    const bottom = !height ? last : isTall ? height : top + height;
    const isShared = !view.more.hidden || !!node.card.drawing || !!this.#tree.wantedKids(node).length;
    Object.assign(style, { left: `${left}px`, top: `${top}px`, width: `${width}px` });
    const code = [...view.body.querySelectorAll('pre')];
    let size = isTall || !isShared ? 36 : 27;
    for (; size >= SMALLEST_LETTERS; --size) {
      style.fontSize = `${size}px`;
      const fits =
        view.body.offsetHeight <= bottom - top && code.every(c => c.scrollWidth <= c.clientWidth + 1);
      if (fits) break;
    }
    return wantedTop && !isTall ? Infinity : size;
  }

  // ------------------------------------------------------------------------------------------ one image

  paint(here: Node, time: number) {
    this.#paint(this.#tree.root, { opacity: 1, nearness: 1, shift: [0, 0] }, here, time);
    this.#paintLines(here);
  }

  hide(node: Node) {
    const view = this.#views.get(node);
    if (!view) return;
    if (view.isOn) {
      view.isOn = false;
      view.element.style.display = 'none';
      if (this.#drawings.living === node) this.#drawings.stop();
    }
    if (view.isLit) {
      view.isLit = false;
      for (const kid of node.kids) this.hide(kid);
    }
  }

  #paint(node: Node, around: Around, here: Node, time: number) {
    const { scale, region } = this.#camera;
    const [left, top, width] = node.place!;
    const w = width * scale;
    const h = this.#layout.tallness(w);
    /** 1 when the card fills the map. */
    const size = scale / this.#camera.scaleOf(node);
    const isRoot = node === this.#tree.root;
    const nearness = isRoot ? 1 : smooth(0.42, 0.8, size);
    // Seen in a card that is itself far, it is a part of a picture, and moves with it.
    const own = this.#float(node, nearness, w, time);
    const dx = around.shift[0] + own[0] * around.nearness;
    const dy = around.shift[1] + own[1] * around.nearness;
    const x = (left - this.#camera.x) * scale + region.x + region.width / 2 + dx;
    const y = (top - this.#camera.y) * scale + region.y + region.height / 2 + dy;

    const isOut = x > innerWidth || y > innerHeight || x + w < 0 || y + h < 0;
    const opacity = around.opacity * smooth(SMALLEST, SMALLEST * 2, w);
    if (opacity < 0.02 || isOut) {
      this.hide(node);
      return;
    }
    let view = this.viewOf(node);
    if (!view.isOn) {
      view.isOn = true;
      view.element.style.display = '';
    }
    if (!view.isFilled && w > SMALLEST_READ) view = this.#fill(node);
    view.isLit = true;
    view.screen = [x, y, w, h];
    const unit = w / this.#layout.width;
    Object.assign(view.element.style, {
      width: `${this.#layout.width}px`,
      height: `${this.#layout.height}px`,
      transform: `translate(${x}px,${y}px) scale(${unit})`,
      opacity: String(opacity),
    });
    view.element.classList.toggle('here', node === here);
    // One enters a card before one enters what is in it.
    view.setInert(around.nearness < 0.5);
    if (view.isFilled) {
      if (Math.abs(nearness - view.nearness) > 0.001) this.#comeNear(node, view, nearness);
      if (node.drawingArea) this.#paintDrawing(node, view, size);
      this.#paintWords(node, view, size, unit);
    }

    const shown = isRoot || node.isPicture ? 1 : smooth(0.45, 0.85, size);
    const inside: Around = { opacity: opacity * shown, nearness, shift: [dx, dy] };
    for (const kid of node.kids)
      if (shown > 0.02 && kid.goal) this.#paint(kid, inside, here, time);
      else this.hide(kid);
  }

  /** A card that nobody reads floats a little, each in its own way. */
  #float(node: Node, nearness: number, width: number, time: number): [number, number] {
    if (this.#isStill || nearness === 1) return [0, 0];
    const seed = seedOf(node.card.address);
    const share = (1 - nearness) * Math.min(1, width / 160);
    const depth = 0.6 + seed;
    const [mx, my] = this.mouse;
    return [
      share * (Math.cos(time * 0.4 + seed * 12.56) * 2.5 - (mx - 0.5) * 14 * depth),
      share * (Math.sin(time * 0.55 + seed * 6.28) * 4.5 - (my - 0.5) * 10 * depth),
    ];
  }

  /** Between far and near, the head goes from one place to the other, and the rest appears. */
  #comeNear(node: Node, view: View, nearness: number) {
    view.nearness = nearness;
    const [left, top] = node.farArea;
    view.scale = mix(view.farScale, node.headScale, nearness);
    const x = mix(left, view.headX, nearness);
    const y = mix(top - view.lift * view.farScale, view.headY, nearness);
    view.head.style.transform = `translate(${x}px,${y}px) scale(${view.scale})`;
    view.head.style.width = `${nearness < TURN ? view.farWidth : node.headWidth}px`;
    const isRead = smooth(0.55, 1, nearness) > 0.6;
    for (const part of [view.body, view.more]) part.style.pointerEvents = isRead ? '' : 'none';
    view.enter.style.display = nearness > 0.5 ? 'none' : '';
  }

  #paintDrawing(node: Node, view: View, size: number) {
    const isLive = this.#drawings.living === node;
    const { nearness } = view;
    // Without a living drawing the picture stays, until the reader is inside one of its cards.
    view.setOpacity(view.far, isLive ? 1 - smooth(0.25, 0.6, nearness) : 1 - smooth(1.6, 2.8, size));
    if (!isLive) return;
    const near = smooth(0.3, 0.65, nearness);
    view.setOpacity(view.near, near);
    view.near.style.pointerEvents = near > 0.8 ? '' : 'none';
  }

  /** Words too small to be read are not shown; nor are those of a card when the reader is far inside it. */
  #paintWords(node: Node, view: View, size: number, unit: number) {
    const pixel = view.scale * unit;
    const isComing = smooth(0.4, 1, view.nearness);
    // With nothing inside, there is nowhere further to go: one zooms to read its words.
    const isLast = !node.kids.length && !node.drawingArea;
    const around = isLast ? 1 : node.up ? 1 - smooth(1.6, 2.8, size) : 1 - smooth(1.25, 2.2, size);
    view.setOpacity(view.lead, mix(view.farLead, 1, isComing) * smooth(7, 9.5, 30 * pixel));
    const tag = mix(view.farTag, 1, isComing) * smooth(6, 8, 25 * pixel);
    view.setOpacity(view.tag, tag);
    view.setOpacity(view.sign, 1 - smooth(0, 0.4, tag));
    // Its lines are cut elsewhere from far and from near: the change is made while nobody sees it.
    const turning = node.up ? smooth(0, 0.1, Math.abs(view.nearness - TURN)) : 1;
    view.setOpacity(view.head, around * turning * smooth(4, 7, 62 * pixel));
    const rest = smooth(0.55, 1, view.nearness);
    const isSeen = node.isPicture && node.isText ? smooth(70, 130, view.screen[2]) : 0;
    view.setOpacity(view.body, around * Math.max(rest, isSeen));
    view.setOpacity(view.more, around * rest);
    const visibility = around < 0.01 ? 'hidden' : '';
    for (const part of [view.head, view.body, view.picture])
      if (part.style.visibility !== visibility) part.style.visibility = visibility;
  }

  /** From each point of a drawing to the card that tells about it. */
  #paintLines(here: Node) {
    const node = this.#tree.pathTo(here).findLast(n => n.mode === 'points');
    const view = node && this.#views.get(node);
    const opacity = node && view?.isOn && !this.#layout.isTall ? this.#lineOpacity(node, view) : 0;
    if (!node || !view || !opacity) {
      if (this.#lines.firstChild) this.#lines.replaceChildren();
      return;
    }
    const [X, Y, width] = view.screen;
    const unit = width / this.#layout.width;
    const [left, top, w, h] = node.drawingArea!;
    const marks = this.#layout.onDrawing(node).flatMap(({ node: card, spot }) => {
      const to = this.#views.get(card);
      if (!to?.isOn) return [];
      const px = X + (left + spot[0] * w) * unit;
      const py = Y + (top + spot[1] * h) * unit;
      const [x, y, cw, ch] = to.screen;
      const [ex, ey] = [clamp(x + 6, px, x + cw - 6), clamp(y + 6, py, y + ch - 6)];
      return [`<line x1="${px}" y1="${py}" x2="${ex}" y2="${ey}"/><circle cx="${px}" cy="${py}" r="4"/>`];
    });
    this.#lines.innerHTML = marks.join('');
    Object.assign(this.#lines.style, {
      opacity: String(opacity),
      zIndex: String(node.depth * 2 + 1),
      color: getComputedStyle(view.element).color,
    });
  }

  #lineOpacity(node: Node, view: View): number {
    const size = this.#camera.scale / this.#camera.scaleOf(node);
    return smooth(0.75, 1, view.nearness) * (1 - smooth(1.3, 1.8, size));
  }

  /** While nothing moves, writes the cards nobody has seen yet, for a few milliseconds: no flight waits for one. */
  makeAhead() {
    const { nodes } = this.#tree;
    const start = performance.now();
    while (performance.now() - start < 5) {
      while (
        this.#next < nodes.length &&
        (!nodes[this.#next]!.goal || this.#views.get(nodes[this.#next]!)?.isFilled)
      )
        ++this.#next;
      const node = nodes[this.#next];
      if (!node || this.#next > MADE_AHEAD) return;
      const { style } = this.viewOf(node).element;
      const { display } = style;
      Object.assign(style, { opacity: '0', display: '' });
      this.#fill(node);
      style.display = display;
    }
  }
}

/** "2/5", for one who hears the page. */
function countDone({ kids }: Node): string {
  const states = kids.flatMap(kid => kid.card.state ?? []);
  if (states.length < 2 || states.length !== kids.length) return '';
  return `${states.filter(state => state.sign === 'full').length}/${states.length}`;
}

/** Between 0 and 1, and always the same for a card. */
function seedOf(address: string): number {
  let hash = 7;
  for (let i = 0; i < address.length; ++i) hash = (hash * 31 + address.charCodeAt(i)) | 0;
  return (hash >>> 0) / 2 ** 32;
}
