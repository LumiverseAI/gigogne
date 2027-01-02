// The cards on the screen: each has its elements, its words when it comes near, and one place for each image.

import { escapeHtml } from '../escape.ts';
import { type Camera, type Path, READ } from './camera.ts';
import { byId } from './dom.ts';
import type { Drawings } from './drawings.ts';
import type { Layout } from './layout.ts';
import { clamp, mix, smooth } from './math.ts';
import { hashOf, type Node, type Tree } from './tree.ts';
import { View } from './view.ts';
import type { MapWords } from './words.ts';

/** Under this width, in pixels, a card is not drawn. */
const SMALLEST = 12;
/** Under this one it is only paper: nobody would read its words. */
const SMALLEST_READ = 40;
/** A title of more letters than this is written smaller, and one of more than the second, smaller again. */
const LONG_TITLES = [44, 90] as const;
const LONG_SENTENCE = 170;
/** A card that takes this share of the width of the screen has no shadow: one is in it, or going there. */
const WIDE = 1.2;
/** The size of code beside words, from the one we want to the least: then its lines are cut. */
const CODE_SIZES = [0.8, 0.7, 0.62];
/** In a table of more columns, on a phone, each row is a small list. */
const MOST_COLUMNS = 3;
/** From each place, so many cards are made before anybody sees them: the others are made when one comes to them. */
const MADE_AHEAD = 900;

/** While the map moves, so many milliseconds of each image may go to write cards: more, and it would stop. */
const WRITING_MOVING = 4;
const WRITING_STILL = 8;
/** Before a flight, so many of the cards where one lands are made: nobody feels it, and they are there. */
const MADE_BEFORE = 12;
/** What is written before the eyes of the reader comes in this many seconds. */
const APPEAR = 0.18;
/** A card feels the mouse from so many pixels around it. */
const REACH = 60;
/** How strongly it comes towards it: by 8 pixels at most. */
const PULL = 20;
/** While the map moves, its picture is drawn again when it is so many times too small, and its letters are soft. */
const STRETCH = 2;
/** Or when it no longer fills the screen. It goes this far out of it on each side, as a share of the screen. */
const MARGIN = 0.3;
/** To draw it again takes so many milliseconds: a flight asks for it as long before. */
const AHEAD = 120;
/** One who flies away is given at once the picture of a later moment, as long as it is not stretched more than this. */
const STRETCH_AHEAD = 1.5;
/** Between two places on the way of a flight, in milliseconds: the browser goes straight from one to the next. */
const WAY_STEP = 8;
/** After so many seconds without a movement, the map is at rest: its picture is drawn for the place where it is. */
const REST = 0.08;
/** And after so many, there is time for the cards that nobody has seen yet. */
const IDLE = 0.25;
/** The words from far leave their place to those from near, or the contrary, in this many. */
const TURN = 0.24;

/** A view of the map: the point of the world in the middle, and where that is on the screen. */
interface Drawn {
  x: number;
  y: number;
  scale: number;
  middle: [x: number, y: number];
}

/** What a card has from the one around it. */
interface Around {
  opacity: number;
  nearness: number;
  /** One reads it. */
  isNear: boolean;
  /** How far the mouse pulls it from its place, in pixels. */
  shift: [x: number, y: number];
}

export class Cards {
  /** All the cards are on it. */
  readonly #sheet = byId('sheet');
  readonly #lines = document.getElementById('lines') as unknown as SVGSVGElement;
  readonly #views = new Map<Node, View>();
  readonly #nodes = new WeakMap<Element, Node>();
  readonly #tree: Tree;
  readonly #layout: Layout;
  readonly #camera: Camera;
  readonly #drawings: Drawings;
  readonly #words: MapWords;
  readonly #isStill: boolean;
  readonly #unrolled = new Set<Node>();
  #next = 0;
  /** The cards on the screen whose words are missing, the biggest first. */
  #missing: { node: Node; isRead: boolean; size: number }[] = [];
  #seconds = 0;
  /** The language in which the reader wants code, when it is there. */
  language = '';
  /** Words are missing on the screen, or still coming. */
  isWriting = false;
  /** Where the mouse is, in pixels; null while there is none. */
  mouse: [number, number] | null = null;
  /** The mouse as the cards feel it: they take their time to follow, and to go back once it has left. */
  readonly #hand = { x: 0, y: 0, force: 0 };
  /** The view for which the cards are drawn. */
  #drawn: Drawn = { x: 0, y: 0, scale: 0, middle: [0, 0] };
  /** How much bigger the cards are seen than they are drawn. */
  #stretch = 1;
  /** The flight along which the browser moves the picture by itself. */
  #flight: { path: Path; motion: Animation } | null = null;
  /** For how many seconds the map has been where it is, and the mouse too. */
  readonly #rest = { view: '', map: 0, mouse: 0 };
  /** What the cards are drawn for: when none of it changes, they stay as they are. */
  #drawnFor: unknown[] = [];
  /** Each time that a card is written, or must be again. */
  #changes = 0;
  /** All the cards there was time for are made, and nothing comes or goes any more. */
  #isDone = false;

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
    this.#sheet.append(this.#lines);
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
    enter.ariaLabel = `${this.#words.enter}: ${node.card.title}. ${node.card.summary.text}`;
    this.#sheet.append(element);
    return view;
  }

  /**
   * A long card shows the beginning of its paper, as any card. It unrolls for who reads it, or who goes to a card in
   * it, and rolls up behind them. Returns whether one of them still moves.
   */
  unroll(read: Node[], seconds: number): boolean {
    for (const node of read) if (node.length > this.#layout.height) this.#unrolled.add(node);
    let isMoving = false;
    for (const node of this.#unrolled)
      for (let around = node.up; around; around = around.up) around.reach = 0;
    for (const node of this.#unrolled) {
      const isRead =
        !!node.goal && read.includes(node) && this.#camera.scale / this.#camera.scaleOf(node) > 0.5;
      const goal = isRead ? 1 : 0;
      const step = this.#isStill ? 1 : seconds * 5;
      const before = node.unrolled;
      node.unrolled = clamp(0, before + (goal ? step : -step), 1);
      if (node.unrolled !== before) ++this.#changes;
      if (!node.unrolled && !read.includes(node)) this.#unrolled.delete(node);
      if (node.unrolled !== goal) isMoving = true;
      if (node.unrolled) this.#layout.reachFor(node);
    }
    return isMoving;
  }

  /** The words are written again, for the places the cards now have. */
  forgetAll(withPictures = false) {
    this.#next = 0;
    ++this.#changes;
    for (const view of this.#views.values()) {
      view.forget();
      if (withPictures) view.far.dataset.size = '';
    }
  }

  // ------------------------------------------------------------------------------------------ the words of a card

  /** What one sees of a card from far: its title, its sentence, its drawing. */
  #writeCover(node: Node): View {
    const view = this.viewOf(node);
    if (view.isCovered) return view;
    ++this.#changes;
    if (this.#drawings.living === node) this.#drawings.stop();
    if (!this.#drawings.isProbed(node)) this.#drawings.probe(node, view);
    view.forget();
    if (!view.isOn) view.coverShare = 1;
    // Its words are its picture: they are needed from far too.
    if (node.isText) this.#writeWords(node);
    view.isCovered = true;
    this.#measuring(view, () => {
      this.#writeHead(node, view.cover);
      view.sign = view.cover.querySelector('.from-far');
      view.forgetParts();
      this.#showInside(node, view);
    });
    return view;
  }

  /** What a card shows of what is in it, and the room that this leaves to its title. */
  #showInside(node: Node, view: View) {
    this.#writeRows(node, view);
    view.end = -1;
    this.#cutPaper(node, view);
    this.#sizeFromFar(node, view);
    view.picture.style.display = node.drawingArea ? '' : 'none';
    if (node.drawingArea) this.#drawings.picture(node, view);
  }

  /** What one reads of it from near. */
  #writeWords(node: Node) {
    const view = this.viewOf(node);
    if (view.isWritten) return;
    ++this.#changes;
    view.isWritten = true;
    view.nearness = -1;
    if (!view.isOn) view.wordsShare = 1;
    const places = () => String([node.farArea, node.drawingArea, node.kids.map(({ box }) => box)]);
    const before = places();
    this.#measuring(view, () => {
      this.#writeHead(node, view.head);
      this.#writeBody(node, view);
      const aside = this.#tree.asideIn(node).length;
      view.more.hidden = !aside;
      view.more.textContent = `${aside} ${this.#words.more}`;

      // The words may go elsewhere once one knows how long they are, and then have another width.
      let room = '';
      for (let tries = 0; tries < 6; ++tries) {
        view.head.style.width = `${node.headWidth}px`;
        // The body has the room that the head leaves: it is sized when that is known.
        if (this.#layout.measured(node, 'headHeight', view.head.offsetHeight * node.headScale)) continue;
        if (room === String(node.bodyArea)) break;
        room = String(node.bodyArea);
        if (!this.#layout.measured(node, 'bodyHeight', this.#sizeBody(node, view))) break;
      }
      view.headTitle = view.head.querySelector('h2')!.offsetTop;
      view.forgetParts();
      if (view.isCovered && places() !== before) this.#showInside(node, view);
    });
  }

  /** All that a card says, before one goes there: nothing is then written on the way. */
  prepare(node: Node) {
    if (!node.goal) return;
    this.#writeCover(node);
    this.#writeWords(node);
  }

  /** And what one sees in it. */
  prepareInside(node: Node) {
    for (const kid of this.#tree.wantedKids(node).slice(0, MADE_BEFORE)) if (kid.goal) this.#writeCover(kid);
  }

  /** Of a card that is away the browser measures the words too, when it is asked. Then all of it has its place. */
  #measuring(view: View, act: () => void) {
    act();
    if (!view.isOn) view.enter.getBoundingClientRect();
  }

  #writeHead(node: Node, head: HTMLElement) {
    const { card } = node;
    const { state } = card;
    const tag = [
      card.label && escapeHtml(card.label),
      state && `<span><i class="sign ${escapeHtml(state.sign)}"></i>${escapeHtml(state.label)}</span>`,
      `<span class="unseen">${countDone(node)}</span>`,
    ];
    const hasTag = !!(card.label || state);
    const isCover = head.matches('.cover');
    const farSign = state && isCover ? `<i class="sign from-far ${escapeHtml(state.sign)}"></i>` : '';
    // A name of code may be cut at its joints.
    const title = escapeHtml(card.title).replace(/([:_.])(?=\w)|([a-z])(?=[A-Z])/g, '$&<wbr>');
    const isCode = !/\s/.test(card.title) && /[_:(]/.test(card.title);
    const size = ['', 'long', 'longer'][LONG_TITLES.filter(letters => card.title.length > letters).length];
    const look = [isCode && 'code', size].filter(Boolean).join(' ');
    head.innerHTML = [
      farSign,
      hasTag ? `<p class="tag">${tag.filter(Boolean).join('')}</p>` : '',
      `<h2${look && ` class="${look}"`}>${title}</h2>`,
      card.summary.html
        ? `<p class="lead${card.summary.text.length > LONG_SENTENCE ? ' long' : ''}">${card.summary.html}</p>`
        : '',
    ].join('');
  }

  #writeBody(node: Node, view: View) {
    const { body, brought } = node.card;
    view.body.innerHTML = body.html;
    for (const button of view.body.querySelectorAll('.copy')) button.textContent = this.#words.copy;
    this.#showLanguage(view.body);
    for (const said of view.body.querySelectorAll('.said > span')) said.textContent = this.#words.said;
    for (const link of view.body.querySelectorAll('.open')) link.textContent = this.#words.open;
    if (this.#layout.isTall)
      for (const table of view.body.querySelectorAll('table'))
        if (table.rows[0]!.cells.length > MOST_COLUMNS) stackRows(table);
    if (!brought) return;
    const day = `${brought.isOld ? this.#words.isOld : this.#words.readOn} ${brought.day}`;
    for (const line of view.body.querySelectorAll('.brought')) line.textContent = day;
  }

  /** Where the same code is in several languages, only the one that the reader chose is there. */
  #showLanguage(body: HTMLElement) {
    for (const either of body.querySelectorAll('.either')) {
      const parts = [...either.querySelectorAll<HTMLElement>(':scope > div')];
      if (!parts.some(({ dataset }) => dataset.language === this.language)) continue;
      for (const part of parts) part.hidden = part.dataset.language !== this.language;
      for (const button of either.querySelectorAll<HTMLElement>(':scope > p button'))
        button.ariaPressed = String(button.dataset.language === this.language);
    }
  }

  /** The title of each card of a list, its state and its sentence, beside it. The card itself is the button. */
  #writeRows(node: Node, view: View) {
    const { title, says, titleLines, saysLines } = this.#layout.list;
    const rows = node.kids.flatMap(kid => {
      if (!kid.row) return [];
      const [left, top, width, height] = kid.row;
      const { state, summary } = kid.card;
      const place = `left:${left}px;top:${top}px;width:${width}px;height:${height}px`;
      const isAlert = state?.sign === 'alert' ? ' class="alert"' : '';
      const sign = state
        ? `<em${isAlert}><i class="sign ${escapeHtml(state.sign)}"></i>${escapeHtml(state.label)}</em> `
        : '';
      const said = sign || summary.text ? `<span>${sign}${escapeHtml(summary.text)}</span>` : '';
      const address = escapeHtml(hashOf(kid));
      return `<a href="${address}" tabindex="-1" style="${place}"><b>${escapeHtml(kid.card.title)}</b>${said}</a>`;
    });
    view.rows.innerHTML = rows.join('');
    view.rows.style.cssText = `font-size:${says}px;--title:${title}px;--title-lines:${titleLines};--says-lines:${saysLines}`;
  }

  /**
   * From far the title is as big as its room allows, with its sentence when there is room for both. A narrow head
   * makes big letters: it is as narrow as its longest word, and widens until its lines have room.
   */
  #sizeFromFar(node: Node, view: View) {
    const { cover } = view;
    const title = cover.querySelector('h2')!;
    const [lead, tag] = [cover.querySelector<HTMLElement>('.lead'), cover.querySelector('.tag')];
    const [, top, width, room] = node.farArea;
    // On a phone its words begin just under its title seen from near.
    const height = node.isText && this.#layout.isTall ? view.body.offsetTop - top - 6 : room;
    title.style.width = 'min-content';
    // A browser says 80 for 80.4, and would cut the word.
    const longestWord = title.offsetWidth + 1;
    title.style.width = '';

    view.farTag = node.isTiny ? 0 : 1;
    // Its state is seen from anywhere: the sign takes the place of the line above the title.
    const lift = node.isTiny && tag && !view.sign ? title.offsetTop : 0;
    const most = this.#layout.isTall ? 2.9 : node.isPicture ? 2 : 2.85;
    const biggest = width / Math.max(longestWord, width / most);
    /** How big the letters are when all this has room. Its lines depend on it, so it is looked for. */
    const fit = (last: HTMLElement, least: number): number =>
      biggestThat(least, biggest, 0.03, scale => {
        cover.style.width = `${width / scale}px`;
        return ((last.offsetTop + last.offsetHeight - lift) * scale) / height;
      });
    const withLead = lead && !node.isTiny ? fit(lead, node.isPicture ? 1.35 : 2.2) : 0;
    view.farLead = withLead ? 1 : 0;
    view.farScale = withLead || fit(title, 0.5) || 0.5;
    cover.style.width = `${width / view.farScale}px`;
    view.coverTitle = title.offsetTop;
    view.farTop = top + (view.coverTitle - lift) * view.farScale;
  }

  /** The words are as big as their room allows, and never too small to be read. Returns how much they take. */
  #sizeBody(node: Node, view: View): number {
    const { style } = view.body;
    style.display = node.bodyArea ? '' : 'none';
    style.maxHeight = '';
    if (!node.bodyArea) return 0;
    const { letters: least, isTall } = this.#layout;
    const [left, top, width, height] = node.bodyArea;
    Object.assign(style, { left: `${left}px`, top: `${top}px`, width: `${width}px` });
    const isAlone = !node.card.drawing && !this.#tree.wantedKids(node).length;
    const most = isAlone ? (isTall ? 38 : 36) : isTall ? least : 27;
    const code = [...view.body.querySelectorAll('pre')];
    const tables = [...view.body.querySelectorAll('table')];
    const isTooWide = (table: HTMLTableElement) => table.offsetWidth > width + 1;
    style.fontSize = `${least}px`;
    for (const table of tables) if (isTooWide(table)) stackRows(table);
    // By whole numbers: the browser then knows the shape of most words from the other cards.
    biggestThat(least, most, 1, letters => {
      style.fontSize = `${letters}px`;
      for (const lines of code) sizeCode(lines);
      return tables.some(isTooWide) ? 2 : view.body.offsetHeight / height;
    });
    return view.body.offsetHeight;
  }

  // ------------------------------------------------------------------------------------------ one image

  /**
   * To draw every word again for each image would take all the time there is. While one moves over the map, the cards
   * stay as they were drawn a moment ago, and the graphics card moves and stretches them all at once.
   * `isArranging`: they also go to other places on the map.
   */
  paint(here: Node, now: number, seconds: number, isMoving: boolean, isArranging: boolean) {
    this.#seconds += seconds;
    const isDue = this.#isDue(now, seconds) || isArranging;
    if (isDue) this.#drawn = this.#aim(now);
    this.#moveSheet(isDue, now);
    if (!isDue) {
      this.isWriting = true;
      return;
    }
    this.isWriting = this.#isDone = false;
    this.#missing = [];
    this.#drawnFor = this.#signsOf(here);
    this.#drawings.hasStirred = false;
    this.#followMouse(this.#seconds);
    this.#paint(this.#tree.root, { opacity: 1, nearness: 1, isNear: true, shift: [0, 0] }, here);
    this.#paintLines(here);
    // Who wants no movement sees none that a long image could stop.
    this.#writeMissing(this.#isStill ? Infinity : isMoving ? WRITING_MOVING : WRITING_STILL);
    this.#seconds = 0;
  }

  /** Nothing changed since the last image, and nothing is still to come: there is nothing to do. */
  isAtRest(here: Node): boolean {
    if (!this.#isDone || this.#drawings.hasStirred) return false;
    return this.#signsOf(here).every((sign, i) => sign === this.#drawnFor[i]);
  }

  #signsOf(here: Node): unknown[] {
    return [JSON.stringify(this.#view), here, this.#drawings.living, this.mouse, this.#changes];
  }

  get #view(): Drawn {
    const { x, y, scale, region } = this.#camera;
    return { x, y, scale, middle: [region.x + region.width / 2, region.y + region.height / 2] };
  }

  /** Whether the picture of the cards is no longer good enough for this view, or there is time to draw it again. */
  #isDue(now: number, seconds: number): boolean {
    const view = this.#view;
    const rest = this.#rest;
    const sign = JSON.stringify(view);
    rest.map = sign === rest.view ? rest.map + seconds : 0;
    rest.view = sign;
    const next = { ...view, ...this.#camera.path?.at(now + AHEAD) };
    return this.#isStill || rest.map > REST || !isShownBy(this.#drawn, next, STRETCH);
  }

  /** The view to draw the cards for: this one or, when one flies away from them, the last that shows this one too. */
  #aim(now: number): Drawn {
    const view = this.#view;
    const { path } = this.#camera;
    let aim = view;
    for (let time = now + WAY_STEP; path && time < path.end; time += WAY_STEP) {
      const next = { ...view, ...path.at(time) };
      if (next.scale >= aim.scale || !isShownBy(next, view, STRETCH_AHEAD)) break;
      aim = next;
    }
    return aim;
  }

  /**
   * Puts what is drawn where it is now seen. The way of a flight is known: the browser moves the picture along it by
   * itself, and goes on while the cards are drawn again.
   */
  #moveSheet(isDrawn: boolean, now: number) {
    const view = this.#view;
    const { path } = this.#camera;
    this.#stretch = view.scale / this.#drawn.scale;
    if (this.#flight && (isDrawn || this.#flight.path !== path)) {
      this.#flight.motion.cancel();
      this.#flight = null;
    }
    if (path && !this.#flight) {
      const lasts = path.end - now;
      const count = Math.ceil(lasts / WAY_STEP);
      const way = Array.from({ length: count + 1 }, (_, i) => {
        const next = { ...view, ...path.at(now + (lasts * i) / count) };
        return { transform: transformOf(this.#drawn, next) };
      });
      const motion = this.#sheet.animate(way, { duration: lasts, fill: 'forwards' });
      motion.startTime = now;
      this.#flight = { path, motion };
    }
    if (this.#flight) return;
    const transform = transformOf(this.#drawn, view);
    if (this.#sheet.style.transform !== transform) this.#sheet.style.transform = transform;
  }

  /** What a few milliseconds allow, and one cover or the words of one card at least: the next image takes the rest. */
  #writeMissing(most: number) {
    const start = performance.now();
    const isLate = () => performance.now() - start > most;
    for (const { node, isRead } of this.#missing.sort((a, b) => b.size - a.size)) {
      this.#writeCover(node);
      if (isLate()) return;
      if (isRead) this.#writeWords(node);
      if (isLate()) return;
    }
  }

  /** On the way, the cards stay as they are drawn: what would change little by little would stay half done. */
  get #isAtOnce(): boolean {
    return this.#isStill || !this.#rest.map;
  }

  /** What was written before the eyes of the reader comes softly. */
  #appear(share: number): number {
    if (share === 1 || this.#isAtOnce) return 1;
    this.isWriting = true;
    return Math.min(1, share + this.#seconds / APPEAR);
  }

  /**
   * Words are there, or they are not, and what is between the two lasts a moment. If it depended on the zoom, a map at
   * rest would show them half erased, or those from far under those from near.
   */
  #turned(was: number | undefined, isThere: boolean): number {
    const goal = Number(isThere);
    const step = this.#isAtOnce ? 1 : this.#seconds / TURN;
    const share = was === undefined ? goal : was + clamp(-step, goal - was, step);
    if (share !== goal) this.isWriting = true;
    return share;
  }

  hide(node: Node) {
    const view = this.#views.get(node);
    if (!view) return;
    if (view.isOn) {
      view.leave();
      if (this.#drawings.living === node) this.#drawings.stop();
    }
    if (view.isLit) {
      view.isLit = false;
      for (const kid of node.kids) this.hide(kid);
    }
  }

  #paint(node: Node, around: Around, here: Node) {
    const { x: toX, y: toY, scale, middle } = this.#drawn;
    const [left, top, width] = node.place!;
    const w = width * scale;
    const unit = w / this.#layout.width;
    const paper = this.#layout.heightOf(node);
    const h = paper * unit;
    /** 1 when the card fills the map. */
    const size = scale / this.#camera.scaleOf(node);
    const isRoot = node === this.#tree.root;
    const nearness = isRoot ? 1 : smooth(0.42, 0.8, size);
    // Seen in a card that is itself far, it is a part of a picture, and moves with it.
    const atX = (left - toX) * scale + middle[0];
    const atY = (top - toY) * scale + middle[1];
    const own = this.#pulled(atX, atY, w, h, nearness);
    // By whole pixels: its letters would else tremble. Not with a layer for each card, as `will-change` gives:
    // the browser keeps it as big as the card is on its own, and a phone has no memory for a map of them.
    const [dx, dy] = ([0, 1] as const).map(
      i => around.shift[i] + Math.round(own[i] * around.nearness * devicePixelRatio) / devicePixelRatio,
    ) as [number, number];
    const [x, y] = [atX + dx, atY + dy];

    const [sideX, sideY] = [MARGIN * innerWidth, MARGIN * innerHeight];
    const isOut = x > innerWidth + sideX || y > innerHeight + sideY || x + w < -sideX || y + h < -sideY;
    node.seen = this.#turned(isOut ? undefined : node.seen, w > SMALLEST);
    const opacity = around.opacity * node.seen;
    if (opacity < 0.02 || isOut) {
      this.hide(node);
      return;
    }
    const view = this.viewOf(node);
    if (!view.isOn) {
      view.isOn = true;
      view.element.classList.remove('away');
    }
    const isRead = nearness > 0;
    if (w > SMALLEST_READ && (!view.isCovered || (isRead && !view.isWritten))) {
      this.#missing.push({ node, isRead, size: node === here ? Infinity : w });
      this.isWriting = true;
    }
    view.isLit = true;
    view.place = [x, y, w, h];
    const zIndex = node.depth * 4 + (node.unrolled || node.reach ? 2 : 0);
    view.put(this.#layout.width, paper, unit, zIndex, opacity);
    view.element.classList.toggle('here', node === here);
    view.element.classList.toggle('wide', w > WIDE * innerWidth);
    // One enters a card before one enters what is in it.
    view.setInert(!around.isNear);
    if (view.isCovered) {
      // The title takes longer than the rest: it would else become smaller in a card that becomes bigger.
      const way = isRoot ? 1 : smooth(0.28, 0.85, size);
      if (Math.abs(nearness - view.nearness) + Math.abs(way - view.way) > 0.001)
        this.#comeNear(node, view, nearness, way);
      this.#paintWords(node, view, size, unit);
      if (node.drawingArea) this.#paintDrawing(node, view, size);
      this.#cutPaper(node, view);
    }

    const shown = isRoot || node.isPicture ? 1 : (view.seen.near ?? 0);
    const isCut = this.#isCut(node);
    const long = node.kids.find(kid => kid.unrolled || kid.reach);
    for (const kid of node.kids) {
      // What is further down than the paper goes is not there yet.
      const end = kid.box ? kid.box[1] + this.#layout.tallness(kid.box[2]) : 0;
      let isThere = isCut ? smooth(10, 40, paper - end) : 1;
      // A long card lies over those below it: nothing of them comes out from under it.
      if (long && kid !== long && this.#isOver(long, kid))
        isThere *= 1 - Math.max(long.unrolled, long.reach ? 1 : 0);
      const inside: Around = {
        opacity: opacity * shown * isThere,
        nearness,
        isNear: !!view.isNear,
        shift: [dx, dy],
      };
      if (inside.opacity > 0.02 && kid.goal) this.#paint(kid, inside, here);
      else this.hide(kid);
    }
  }

  /** Whether the paper of the first, once it is unrolled, goes over the second. */
  #isOver({ box: a }: Node, { box: b }: Node): boolean {
    return !!a && !!b && b[1] > a[1] && a[0] < b[0] + b[2] && b[0] < a[0] + a[2];
  }

  #isCut(node: Node): boolean {
    return node.unrolled < 1 && node.length > this.#layout.height;
  }

  /** Nothing goes over the end of the paper. */
  #cutPaper(node: Node, view: View) {
    const end = this.#isCut(node) ? this.#layout.heightOf(node) : 0;
    if (view.end === end) return;
    view.end = end;
    view.element.classList.toggle('cut', !!end);
    view.body.style.maxHeight = end ? `${Math.max(0, end - 40 - (node.bodyArea?.[1] ?? 0))}px` : '';
    const rows = node.kids.filter(kid => kid.row);
    for (const [i, { row }] of rows.entries())
      (view.rows.children[i] as HTMLElement).hidden = !!end && row![1] + row![3] > end - 25;
  }

  #followMouse(seconds: number) {
    const hand = this.#hand;
    const rest = this.#rest;
    const share = 1 - Math.exp(-seconds * 10);
    rest.mouse += seconds;
    if (this.mouse) {
      if (Math.hypot(hand.x - this.mouse[0], hand.y - this.mouse[1]) > 1) rest.mouse = 0;
      // It comes in where it is: it crosses nothing on its way there.
      const way = hand.force < 0.01 ? 1 : share;
      hand.x = mix(hand.x, this.mouse[0], way);
      hand.y = mix(hand.y, this.mouse[1], way);
    }
    // Under a map that moves, the cards would all be drawn again for each image.
    const force = this.mouse && rest.map > REST ? 1 : 0;
    hand.force = Math.abs(force - hand.force) < 0.002 ? force : mix(hand.force, force, share);
  }

  /**
   * A card seen from far comes a little towards the mouse, when it is over it or beside it. Nothing else moves: with a
   * mouse at rest, the map is a picture.
   */
  #pulled(x: number, y: number, width: number, height: number, nearness: number): [number, number] {
    if (this.#isStill || nearness === 1) return [0, 0];
    const right = (this.#hand.x - x - width / 2) / (width / 2 + REACH);
    const down = (this.#hand.y - y - height / 2) / (height / 2 + REACH);
    // None in the middle of the card, the most near its edge, none again further away.
    const pull = PULL * Math.max(0, 1 - right ** 2 - down ** 2);
    const share = pull * this.#hand.force * (1 - nearness) * Math.min(1, width / 160);
    return [right * share, down * share];
  }

  /** Between far and near, the title goes from one place to the other, and the rest appears. */
  #comeNear(node: Node, view: View, nearness: number, way: number) {
    Object.assign(view, { nearness, way });
    view.scale = mix(view.farScale, node.headScale, way);
    const x = mix(node.farArea[0], this.#layout.isTall ? 50 : 60, way);
    const y = mix(view.farTop, 50 + view.headTitle * node.headScale, way);
    // The titles of the cover and of the head are at the same place, and as big, at every moment.
    for (const [part, titleTop] of [
      [view.cover, view.coverTitle],
      [view.head, view.headTitle],
    ] as const)
      part.style.transform = `translate(${x}px,${y - titleTop * view.scale}px) scale(${view.scale})`;
    // A sentence keeps its own size: its lines are cut for it, and would else go out of the card.
    for (const [part, scale] of [
      ['cover', view.farScale],
      ['head', node.headScale],
    ] as const) {
      const lead = view.part(part, '.lead');
      if (lead) lead.style.transform = `scale(${scale / view.scale})`;
    }
  }

  /** One reads a card, or sees it from far. What it does under a finger follows. */
  #turnTo(view: View, isNear: boolean) {
    if (view.isNear === isNear) return;
    view.isNear = isNear;
    for (const part of [view.body, view.rows, view.more]) part.style.pointerEvents = isNear ? '' : 'none';
    view.enter.style.display = isNear ? 'none' : '';
  }

  #paintDrawing(node: Node, view: View, size: number) {
    const isLive = this.#drawings.living === node;
    const { near = 0 } = view.seen;
    // A card too small for a picture is only a title, until one comes near.
    const shown = node.isPicture ? 1 : near;
    // Without a living drawing the picture stays, until the reader is inside one of its cards.
    view.setOpacity(view.far, shown * (isLive ? 1 - smooth(0.5, 1, near) : 1 - smooth(1.6, 2.8, size)));
    if (!isLive) return;
    view.setOpacity(view.near, smooth(0, 0.5, near));
    view.near.style.pointerEvents = view.isNear ? '' : 'none';
  }

  /** Words too small to be read are not shown; nor are those of a card when the reader is far inside it. */
  #paintWords(node: Node, view: View, size: number, unit: number) {
    // With nothing inside, there is nowhere further to go: one zooms to read its words.
    const isLast = !node.kids.length && !node.drawingArea;
    const around = isLast ? 1 : node.up ? 1 - smooth(1.6, 2.8, size) : 1 - smooth(1.25, 2.2, size);
    view.coverShare = this.#appear(view.coverShare);
    if (view.isWritten) view.wordsShare = this.#appear(view.wordsShare);
    // It is left from a little further than it is read: a finger that trembles does not make it blink.
    this.#turnTo(view, view.isWritten && size > (view.isNear ? READ - 0.03 : READ));
    const { seen } = view;
    seen.near = this.#turned(seen.near, !!view.isNear);
    // Its title stays: the second lies over the first before that one goes. Its sentence has other lines from near:
    // one goes, and then the other comes.
    const [first, second] = [smooth(0, 0.5, seen.near), smooth(0.5, 1, seen.near)];
    // In a list its title is beside it already, until that one goes away.
    const isSaid = node.row ? smooth(0.13, 0.26, size) : 1;
    seen.title = this.#turned(seen.title, 62 * view.scale * unit > 5.5);
    seen.lead = this.#turned(seen.lead, !!view.farLead && 30 * view.farScale * unit > 8.2);
    seen.tag = this.#turned(seen.tag, !!view.farTag && 25 * view.scale * unit > 7);
    view.setOpacity(view.cover, around * isSaid * seen.title * (1 - second) * view.coverShare);
    view.setOpacity(view.head, around * isSaid * seen.title * first);
    view.setOpacity(view.part('cover', '.lead'), seen.lead * (1 - first));
    view.setOpacity(view.part('cover', '.tag'), seen.tag);
    view.setOpacity(view.sign, 1 - seen.tag);
    view.setOpacity(view.part('head', '.lead'), second);
    const least = node.row ? 32 : 70;
    seen.picture = this.#turned(seen.picture, node.isPicture && view.place[2] * this.#stretch > least);
    view.setOpacity(view.body, around * Math.max(second, node.isText ? seen.picture : 0) * view.wordsShare);
    view.setOpacity(view.rows, around * Math.max(second, seen.picture) * view.coverShare);
    view.setOpacity(view.more, around * second);
    const visibility = around < 0.01 ? 'hidden' : '';
    if (view.picture.style.visibility !== visibility) view.picture.style.visibility = visibility;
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
    const [X, Y, width] = view.place;
    const unit = width / this.#layout.width;
    const [left, top, w, h] = node.drawingArea!;
    const marks = this.#layout.onDrawing(node).flatMap(({ node: card, spot }) => {
      const to = this.#views.get(card);
      if (!to?.isOn) return [];
      const px = X + (left + spot[0] * w) * unit;
      const py = Y + (top + spot[1] * h) * unit;
      const [x, y, cw, ch] = to.place;
      const [ex, ey] = [clamp(x + 6, px, x + cw - 6), clamp(y + 6, py, y + ch - 6)];
      return [`<line x1="${px}" y1="${py}" x2="${ex}" y2="${ey}"/><circle cx="${px}" cy="${py}" r="4"/>`];
    });
    this.#lines.innerHTML = marks.join('');
    Object.assign(this.#lines.style, {
      opacity: String(opacity),
      zIndex: String(node.depth * 4 + 3),
      color: getComputedStyle(view.element).color,
    });
  }

  #lineOpacity(node: Node, view: View): number {
    const size = this.#drawn.scale / this.#camera.scaleOf(node);
    return smooth(0.75, 1, view.nearness) * (1 - smooth(1.3, 1.8, size));
  }

  /**
   * While nothing moves, and the mouse neither, writes the cards nobody has seen yet, for a few milliseconds: first
   * those one may enter from here and what is in them, then the others.
   */
  makeAhead(here: Node) {
    if (Math.min(this.#rest.map, this.#rest.mouse) < IDLE) return;
    const start = performance.now();
    const isLate = () => performance.now() - start > 5;
    const near = this.#tree.wantedKids(here).slice(0, MADE_AHEAD);
    const inside = near.flatMap(kid => this.#tree.wantedKids(kid));
    for (const node of [...near, ...inside].slice(0, MADE_AHEAD)) {
      if (isLate()) return;
      if (node.goal) this.#writeCover(node);
    }
    for (const node of near) {
      if (isLate()) return;
      if (node.goal) this.#writeWords(node);
    }
    if (this.#drawings.keepOneSmall()) return;
    const { nodes } = this.#tree;
    for (; this.#next < Math.min(nodes.length, MADE_AHEAD); ++this.#next) {
      if (isLate()) return;
      const node = nodes[this.#next]!;
      if (node.goal) this.#writeCover(node);
    }
    this.#isDone = !this.isWriting && [0, 1].includes(this.#hand.force);
  }
}

/**
 * The biggest size, by steps from the least, with which words take no more than their room. Or 0, and they have the
 * least. `shareOf` gives them a size and says how much of the room they take. Each time the browser lays them all out,
 * which takes long on a phone: as they take about the square of their size, one goes at once near to the answer.
 */
function biggestThat(least: number, most: number, step: number, shareOf: (size: number) => number): number {
  const first = Math.min(least, most);
  let [size, share] = [first, shareOf(first)];
  if (share > 1) return 0;
  const last = Math.floor((most - first) / step);
  let [good, bad] = [0, last + 1];
  for (let tries = 0; bad - good > 1; ++tries) {
    const guess = tries < 3 ? (size / Math.sqrt(share) - first) / step : (good + bad) / 2;
    const next = clamp(good + 1, Math.floor(guess), bad - 1);
    size = first + next * step;
    share = shareOf(size);
    if (share > 1) bad = next;
    else good = next;
  }
  const biggest = first + good * step;
  if (size !== biggest) shareOf(biggest);
  return biggest;
}

/** "2/5", for one who hears the page. */
function countDone({ kids }: Node): string {
  const states = kids.flatMap(kid => kid.card.state ?? []);
  if (states.length < 2 || states.length !== kids.length) return '';
  return `${states.filter(state => state.sign === 'full').length}/${states.length}`;
}

/** Its lines stay whole while its letters can be read. Then they go on under one another. */
function sizeCode(code: HTMLElement) {
  code.classList.remove('folded');
  for (const size of CODE_SIZES) {
    code.style.fontSize = `${size}em`;
    if (code.scrollWidth <= code.clientWidth + 1) return;
  }
  code.classList.add('folded');
}

/** A table that is too wide: each value goes on a line of its own, after the name of its column. */
function stackRows(table: HTMLTableElement) {
  const [head, ...rows] = table.rows;
  table.classList.add('stacked');
  for (const row of rows)
    for (const [i, cell] of [...row.cells].entries()) cell.dataset.name = head!.cells[i]?.textContent ?? '';
}

/** Where a picture drawn for one view is in another: its corner, and how much bigger it is. */
function placeIn(drawn: Drawn, { x, y, scale, middle }: Drawn): [left: number, top: number, stretch: number] {
  const stretch = scale / drawn.scale;
  return [
    middle[0] + (drawn.x - x) * scale - drawn.middle[0] * stretch,
    middle[1] + (drawn.y - y) * scale - drawn.middle[1] * stretch,
    stretch,
  ];
}

function transformOf(drawn: Drawn, view: Drawn): string {
  const [left, top, stretch] = placeIn(drawn, view);
  return `translate(${left}px,${top}px) scale(${stretch})`;
}

/** Whether a picture drawn for one view fills the screen in another, without being stretched too much. */
function isShownBy(drawn: Drawn, view: Drawn, most: number): boolean {
  const [left, top, stretch] = placeIn(drawn, view);
  const isFull = (start: number, size: number) =>
    start <= MARGIN * size * stretch && start + (1 + MARGIN) * size * stretch >= size;
  return stretch <= most && isFull(left, innerWidth) && isFull(top, innerHeight);
}
