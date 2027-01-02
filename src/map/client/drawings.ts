// The drawings of the extensions: each has a picture for afar, and lives only where the reader is.
import type { Render, SiteCard } from '../../index.ts';
import type { DrawingModules } from '../data.ts';
import type { Layout } from './layout.ts';
import type { Node, Spot, Tree } from './tree.ts';
import type { View } from './view.ts';

interface Live {
  stop(): void;
  show(address?: string): void;
  hasSteps: boolean;
}

/** A picture that is still the whole file, and its room. */
interface Whole {
  image: HTMLImageElement;
  width: number;
  height: number;
}

/** A link smaller than this is a point of the drawing. */
const POINT: [width: number, height: number] = [0.06, 0.12];
/** From far a picture of the page is a copy of this width, in pixels, at most. */
const FAR_WIDTH = 640;

export class Drawings {
  readonly #modules: DrawingModules;
  readonly #tree: Tree;
  readonly #layout: Layout;
  readonly #isStill: boolean;
  readonly #probed = new Set<Node>();
  /** The pictures of the pages that are seen from far as the whole file, each with its room. */
  readonly #whole: Whole[] = [];
  /** One drawing lives at a time, the nearest to the reader: a 3D scene or a video may then be shared by all. */
  #living: { node: Node; view: View; live: Live } | null = null;
  /** A link moved: the cards must follow it. */
  hasMoved = false;
  /** One moved, even a little: the line that leads to it follows. */
  hasStirred = false;

  constructor(modules: DrawingModules, tree: Tree, layout: Layout, isStill: boolean) {
    this.#modules = modules;
    this.#tree = tree;
    this.#layout = layout;
    this.#isStill = isStill;
  }

  get living(): Node | null {
    return this.#living?.node ?? null;
  }

  /** The step that the reader came to. */
  show(node: Node, step?: Node) {
    if (this.#living?.node !== node) return;
    const row = step && (node.shown.find(shown => this.#tree.standFor(shown) === step) ?? step);
    this.#living.live.show(row?.card.address);
  }

  start(node: Node, view: View) {
    this.stop();
    const [left, top, width, height] = node.drawingArea!;
    const host = view.near;
    Object.assign(view.picture.style, { width: `${width}px`, height: `${height}px` });
    Object.assign(host.style, {
      left: `${left}px`,
      top: `${top}px`,
      width: `${width}px`,
      height: `${height}px`,
    });
    // Through the view, which writes no opacity twice: it would else believe that the last drawing here is still seen.
    view.setOpacity(host, 0);
    this.#living = { node, view, live: this.#render(node, host, false) };
  }

  stop() {
    this.#living?.live.stop();
    this.#living?.view.near.replaceChildren();
    this.#living = null;
  }

  /** Looks where the living drawing has its links now. */
  follow() {
    if (this.#living?.view.isOn) this.#measure(this.#living.node, this.#living.view.near);
  }

  isProbed(node: Node): boolean {
    return !node.shown.length || this.#probed.has(node);
  }

  /** Draws once out of sight, to know where the cards are on it: then only can they have a place. */
  probe(node: Node, view: View, again = false) {
    this.#probed.add(node);
    this.#layout.inside(node);
    const [, , width, height] = node.drawingArea!;
    const host = view.near;
    const isAway = view.element.classList.contains('away');
    view.element.classList.remove('away');
    view.element.style.opacity = '0';
    view.picture.style.display = '';
    host.style.cssText = `left:0; top:0; width:${width}px; height:${height}px; opacity:0`;
    this.#render(node, host, false, live => {
      this.#measure(node, host);
      node.hasSteps = live.hasSteps && node.shown.some(row => !node.spots[row.card.address]);
      live.stop();
      host.replaceChildren();
      view.element.classList.toggle('away', isAway);
      view.written = '';
      this.#layout.inside(node);
      this.hasMoved = true;
      // Now that the cards have a place, the drawing has another size: it may put its links elsewhere.
      const [, , w, h] = node.drawingArea!;
      if (!again && (w !== width || h !== height)) this.probe(node, view, true);
    });
  }

  /** The picture for afar: drawn once and kept, and its drawing is over. A browser allows few 3D scenes at once. */
  picture(node: Node, view: View) {
    const [, , width, height] = node.drawingArea!.map(Math.round) as [number, number, number, number];
    const size = `${width}x${height}`;
    const host = view.far;
    host.style.transform = `translate(${node.drawingArea![0]}px,${node.drawingArea![1]}px)`;
    if (host.dataset.size === size) return;
    host.dataset.size = size;
    Object.assign(host.style, { left: 0, top: 0, width: `${width}px`, height: `${height}px` });
    this.#render(node, host, true, live => {
      for (const canvas of host.querySelectorAll('canvas')) keepPicture(canvas);
      live.stop();
    });
    const image = node.card.drawing!.picture && host.querySelector('img');
    if (image) this.#whole.push({ image, width, height });
  }

  /**
   * While nothing moves, puts a small copy in the place of one of them: to read the file takes the time of an image.
   * Returns whether there was one.
   */
  keepOneSmall(): boolean {
    const next = this.#whole.findIndex(({ image }) => image.complete);
    if (next < 0) return false;
    const [{ image, width, height }] = this.#whole.splice(next, 1) as [Whole];
    if (image.naturalWidth > FAR_WIDTH) image.replaceWith(smallCopy(image, width, height));
    return true;
  }

  /** `then`: it is drawn. When it fails there is nothing, and the reader has the words. */
  #render(node: Node, host: HTMLElement, far: boolean, then?: (live: Live) => void): Live {
    const { name, text = '', picture } = node.card.drawing!;
    const stop = new AbortController();
    let shows: { show(address?: string): void } | undefined;
    /** The step that the reader came to before the drawing was done. */
    let waiting: { address: string | undefined } | undefined;
    const fail = (error: unknown) => {
      console.error(`The drawing of "${node.card.title}" failed.`, error);
      stop.abort();
      host.textContent = text;
    };
    const live: Live = {
      hasSteps: false,
      stop: () => stop.abort(),
      show(address) {
        if (!shows) waiting = { address };
        try {
          shows?.show(address);
        } catch (error) {
          fail(error);
        }
      },
    };
    const finish = (result?: Awaited<ReturnType<Render>>) => {
      shows = result ?? undefined;
      live.hasSteps = !!shows;
      if (waiting && !stop.signal.aborted) live.show(waiting.address);
      then?.(live);
    };

    host.innerHTML = picture ?? '';
    if (picture) {
      const film = host.querySelector('video');
      if (film) this.#play(film, far);
      return live;
    }
    const card = { ...shapeOf(node), cards: node.shown.map(shapeOf) };
    try {
      const { render } = this.#modules[name]!;
      const result = render(host, card, { far, text, still: far || this.#isStill, signal: stop.signal });
      if (result instanceof Promise) result.then(finish, fail);
      else finish(result);
    } catch (error) {
      fail(error);
    }
    return live;
  }

  /**
   * From far a film is its picture. It plays where the reader is, without sound and again and again, as a gesture that
   * one watches; a reader who asked for stillness starts it.
   */
  #play(film: HTMLVideoElement, far: boolean) {
    film.controls = !far && this.#isStill;
    film.loop = film.muted = true;
    film.autoplay = !far && !this.#isStill;
  }

  /** An extension may draw with a film too: that one is its own. */
  get #film(): HTMLVideoElement | null {
    if (!this.#living?.node.card.drawing?.picture) return null;
    return this.#living.view.near.querySelector('video');
  }

  /** Nobody is in its card any more: it starts again when somebody comes back. */
  leaveFilm() {
    if (this.#film) this.stop();
  }

  /** A click on the film stops it, and another lets it go on. */
  pause() {
    const film = this.#film;
    if (!film || film.controls) return;
    if (film.paused) void film.play();
    else film.pause();
  }

  /** A link to a card says where that card is on the drawing. */
  #measure(node: Node, host: HTMLElement) {
    const area = host.getBoundingClientRect();
    if (!area.width || !area.height) return;
    for (const link of host.querySelectorAll('a[href^="#"]')) {
      const address = this.#tree.linked(link.getAttribute('href')!)?.card.address;
      if (address === undefined) continue;
      const box = link.getBoundingClientRect();
      const [x, y] = [(box.x - area.x) / area.width, (box.y - area.y) / area.height];
      const [width, height] = [box.width / area.width, box.height / area.height];
      const isPoint = width < POINT[0] && height < POINT[1];
      const spot: Spot = isPoint ? [x + width / 2, y + height / 2] : [x, y, width, height];
      const before = node.spots[address];
      if (hasJumped(before, spot)) this.hasMoved = true;
      if (String(before) !== String(spot)) this.hasStirred = true;
      node.spots[address] = spot;
    }
  }
}

/** A card moves with its place on the drawing. A point has only a line that leads to it, and the line follows. */
function hasJumped(before: Spot | undefined, now: Spot): boolean {
  if (before?.length !== now.length) return true;
  return now.length === 4 && now.some((value, i) => Math.abs(value - before[i]!) > 0.004);
}

/** The card, as the function of an extension knows it. */
function shapeOf({ card, kids }: Node): SiteCard {
  const { address, kind, title, markdown, state, fields } = card;
  return {
    address,
    kind,
    title,
    summary: markdown?.summary ?? '',
    body: markdown?.body ?? '',
    state: state?.name,
    fields,
    cards: kids.map(shapeOf),
  };
}

/**
 * The browser reads the whole file of a picture again each time that the map is drawn at another size, and for twenty
 * pictures at once the map would stop. It does not for a canvas.
 */
function smallCopy(image: HTMLImageElement, width: number, height: number): HTMLCanvasElement {
  const { naturalWidth, naturalHeight, alt } = image;
  const copy = document.createElement('canvas');
  Object.assign(copy, { className: 'copied', role: 'img', ariaLabel: alt });
  Object.assign(copy, { width: FAR_WIDTH, height: Math.round((FAR_WIDTH * naturalHeight) / naturalWidth) });
  const share = Math.min(1, width / naturalWidth, height / naturalHeight);
  Object.assign(copy.style, { width: `${naturalWidth * share}px`, height: `${naturalHeight * share}px` });
  // In the memory of the page: on the graphics card each copy would be a layer of its own.
  const pen = copy.getContext('2d', { willReadFrequently: true })!;
  pen.imageSmoothingQuality = 'high';
  pen.drawImage(image, 0, 0, copy.width, copy.height);
  return copy;
}

function keepPicture(canvas: HTMLCanvasElement) {
  if (!canvas.width || !canvas.height) return;
  const picture = document.createElement('canvas');
  Object.assign(picture, { width: canvas.width, height: canvas.height });
  picture.style.cssText = canvas.style.cssText;
  picture.getContext('2d')!.drawImage(canvas, 0, 0);
  canvas.replaceWith(picture);
}
