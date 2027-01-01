// Where a link leads, and the words of a card as one audience reads them.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, posix } from 'node:path';
import type { InlineCode, Link, Nodes } from 'mdast';
import { type Draft, isOurs } from './draft.ts';
import {
  applyCuts,
  asMarkdown,
  type Cut,
  childrenOf,
  endOf,
  parseMarkdown,
  startOf,
  wordsIn,
} from './markdown.ts';
import { DOCS, type Page, pageId } from './pages.ts';
import type { Report } from './report.ts';
import { isFilm, isPicture, isStoredFile, type Store } from './store.ts';
import type { Tree } from './tree.ts';
import { bareWords, decoded, inAddress, isSafeUrl } from './values.ts';

/** A link in Markdown. An address may hold a parenthesis, f(int), and must not end the link before its end. */
function link(label: string, address: string): string {
  const url = address.replaceAll('<', '%3C').replaceAll('>', '%3E').replaceAll('&', '&amp;');
  return `[${label}](${/[()\s]/.test(url) ? `<${url}>` : url})`;
}
const hasScheme = (url: string) => /^[a-z][\w+.-]*:/i.test(url);

export class Links {
  readonly #tree: Tree;
  readonly #pages: Map<string, Page>;
  readonly #docs: string;
  readonly #store: Store;
  readonly #report: Report;
  /** The names of all that is in docs/, as they are written: some machines take "Side.png" for "side.png". */
  readonly #there: ReadonlySet<string>;
  /** The files of docs/ that a page shows or links to, by their path. */
  readonly #files = new Map<string, string | undefined>();
  /** The marks whose source was never read, by their address. */
  readonly #unread: string[];
  /** The links told as closed: one that is closed to three partners is told once. */
  readonly #told = new Set<string>();
  #tells = true;

  constructor(tree: Tree, pages: Map<string, Page>, folder: string, store: Store, report: Report) {
    this.#tree = tree;
    this.#pages = pages;
    this.#docs = `${folder}/${DOCS}`;
    this.#store = store;
    this.#report = report;
    const names = existsSync(this.#docs) ? readdirSync(this.#docs, { recursive: true }) : [];
    this.#there = new Set(names.map(name => String(name).replaceAll('\\', '/')));
    this.#unread = [...tree.cards]
      .filter(([, card]) => card.asks && !card.origin)
      .map(([address]) => address);
  }

  /**
   * The card a link leads to: an address, a path as in Markdown, the id of a thing or its url. What a source writes
   * means its own cards first.
   */
  find(to: string, from: Draft): Draft | undefined {
    const address = this.#tree.addressOf(from);
    const mark = from.origin && /^[^#]*#[^/]+/.exec(address)?.[0];
    const near = mark && this.#tree.at(`${mark}/${inAddress(to)}`);
    if (near) return near;
    const known = this.#tree.named(to) ?? this.#tree.cards.get(to);
    return known || hasScheme(to) ? known : this.#tree.at(this.#addressMeant(to, address));
  }

  /** The address that a path means in a card: "../pump.md#noise" is "pump#noise". */
  #addressMeant(to: string, from: string): string {
    const [path = '', anchor] = to.split('#');
    const page = path ? pageId(this.#fileAt(decoded(path), from).replace(/\/$/, '')) : from.split('#')[0]!;
    return anchor ? `${page}#${anchor}` : page;
  }

  /** Does it lead out of the site, to a place where a browser may go? */
  leadsOut(url: string): boolean {
    return isStoredFile(url) || (/^((https?|mailto|tel):|[a-z][\w+.-]*:\/\/)/i.test(url) && isSafeUrl(url));
  }

  /** The mistakes of the authors were told: from now on, a card may be closed after they wrote. */
  stopTelling() {
    this.#tells = false;
  }

  /**
   * The words of a card for one audience. A link to a card it may not see is only words; so is a link that leads
   * nowhere.
   */
  textFor(text: string, card: Draft, audience: string): string {
    if (!/[\][<`]/.test(text)) return text;
    return applyCuts(text, this.#cutsIn(parseMarkdown(text), text, card, audience));
  }

  #cutsIn(around: Nodes, text: string, card: Draft, audience: string): Cut[] {
    return childrenOf(around).flatMap(node => {
      const by = this.#replace(node, text, card, audience, around.type === 'link');
      if (by === undefined) return this.#cutsIn(node, text, card, audience);
      return [{ from: startOf(node), to: endOf(node), by }];
    });
  }

  /** What takes the place of a link, of a picture or of a name. */
  #replace(node: Nodes, text: string, card: Draft, audience: string, inLink: boolean): string | undefined {
    if (node.type === 'link') return this.#link(node, text, card, audience);
    if (node.type === 'image') return this.#picture(node.url, node.alt ?? '', card);
    if (node.type === 'inlineCode' && !inLink) return this.#code(node, card, audience);
    return undefined;
  }

  #link(node: Link, text: string, card: Draft, audience: string): string {
    const label = this.#label(node, text, card, audience);
    // It has no words of its own: it shows its address.
    const isBare = !label || label === node.url;
    const words = isBare ? asMarkdown(node.url) : label;
    const target = this.find(node.url, card) ?? this.#hiddenAround(node.url, audience);
    if (target) {
      if (this.#tree.isOpenTo(target, audience))
        return link(isBare ? asMarkdown(target.title) : label, `#${this.#tree.addressOf(target)}`);
      this.closed(node.url, card, audience);
      return isBare || (!isOurs(card) && names(label, target)) ? '' : label;
    }
    if (this.leadsOut(node.url)) return link(words, node.url);
    const file = isOurs(card) ? this.#ownFile(node.url, card) : undefined;
    if (file) return link(words, file);
    if (isOurs(card)) this.nowhere(node.url, card, `the link "${node.url}" leads nowhere`);
    return words;
  }

  /** "https://t.example/F-11#comment-2" is a place in a hidden ticket. In an open one, it is a link out as any other. */
  #hiddenAround(url: string, audience: string): Draft | undefined {
    const [thing = ''] = url.split(/[?#]/);
    const target = this.#tree.named(thing) ?? this.#tree.named(thing.replace(/\/$/, ''));
    return target && !this.#tree.isOpenTo(target, audience) ? target : undefined;
  }

  #label(node: Link, text: string, card: Draft, audience: string): string {
    const [first, last] = [node.children[0], node.children.at(-1)];
    if (!first || !last) return '';
    const start = startOf(first);
    const cuts = this.#cutsIn(node, text, card, audience);
    const inLabel = cuts.map(({ from, to, by }) => ({ from: from - start, to: to - start, by }));
    return applyCuts(text.slice(start, endOf(last)), inLabel);
  }

  /** `net::send` between backticks opens the card that has this name. */
  #code({ value }: InlineCode, card: Draft, audience: string): string | undefined {
    const target = this.#tree.named(value);
    if (target === null) this.#report.warn(card.at, `\`${value}\` could be two cards: write a link`);
    if (!target || target === card || !/\p{L}/u.test(value) || !this.#tree.isOpenTo(target, audience)) return;
    return link(`\`${value}\``, `#${this.#tree.addressOf(target)}`);
  }

  /** A picture is a file of the project, or one that a source took along: one on another machine tells who reads. */
  #picture(url: string, words: string, card: Draft): string {
    const file = isStoredFile(url) ? url : isOurs(card) ? this.#ownFile(url, card) : undefined;
    const shown = asMarkdown(words);
    const still = file && isFilm(file) && isOurs(card) && this.#stillOf(url, card);
    if (still) return `![${shown}](${file} "${still}")`;
    if (file) return isPicture(file) ? `![${shown}](${file})` : link(shown || extname(file), file);
    if (isOurs(card)) this.#error(card, `there is no picture "${url}" in ${DOCS}/`);
    return shown;
  }

  /** What one sees of a film before it plays: the picture beside it that has its name. */
  #stillOf(url: string, card: Draft): string | undefined {
    for (const end of ['.webp', '.avif', '.jpg', '.jpeg', '.png']) {
      const file = this.#ownFile(url.replace(/\.\w+$/, end), card);
      if (file) return file;
    }
    return;
  }

  /** A link of an author leads to a card that this audience may not see. */
  closed(to: string, card: Draft, audience: string) {
    const link = `${card.at} ${to}`;
    if (!isOurs(card) || this.#told.has(link)) return;
    this.#told.add(link);
    this.#error(card, `the link "${to}" leads "${audience}" to a card it may not see`);
  }

  /** Something of an author leads nowhere. When it may lead into a source that was never read, nobody can say. */
  nowhere(to: string, card: Draft, message: string) {
    const address = this.#addressMeant(to, this.#tree.addressOf(card));
    const isUnread = (mark: string) => /^[\w-]+$/.test(to) || address.startsWith(`${mark}/`);
    if (this.#unread.some(isUnread)) this.#report.warn(card.at, `${message}, or its source was never read`);
    else this.#error(card, message);
  }

  #error(card: Draft, message: string) {
    if (this.#tells) this.#report.error(card.at, message);
  }

  /** A page is never a file to take away: its text holds what its reader may not see. */
  #ownFile(url: string, card: Draft): string | undefined {
    if (hasScheme(url) || url.startsWith('#')) return;
    const path = this.#fileAt(decoded(url), this.#tree.addressOf(card));
    if (!this.#files.has(path)) {
      const file = `${this.#docs}/${path}`;
      const isThere =
        this.#there.has(path) &&
        !/(^|\/)\.|\.(md|mdx|markdown|mkdn?|mdown)$/i.test(path) &&
        statSync(file).isFile();
      this.#files.set(path, isThere ? this.#store.keepFile(path, readFileSync(file)) : undefined);
    }
    return this.#files.get(path);
  }

  /** A path written in a card, from docs/. */
  #fileAt(path: string, address: string): string {
    const page = this.#pages.get(address.split('#')[0]!);
    return posix.normalize(posix.join(posix.dirname(page?.file ?? 'index.md'), path));
  }
}

/** Do these words tell which thing it is? */
const names = (words: string, { title, names, url }: Draft): boolean =>
  [title, url, ...names].some(name => !!name && wordsIn(words).includes(bareWords(name)));
