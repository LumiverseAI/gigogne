// A text becomes a card: its first paragraph is the summary, and each heading makes a card inside.
import type { Code, Heading, Html, Link, Nodes, Paragraph, RootContent, Table, TableCell } from 'mdast';
import type { Fields } from '../index.ts';
import { type Draft, newDraft } from './draft.ts';
import {
  applyCuts,
  type Cut,
  childrenOf,
  commentsIn,
  endOf,
  lineOf,
  parseMarkdown,
  plainText,
  startOf,
  withoutComments,
} from './markdown.ts';
import { looksLikeMark, type Mark, readMark } from './marks.ts';
import { BASICS, type NamedDrawing, type Names, PLAIN } from './names.ts';
import type { Report } from './report.ts';
import { checkFields, checkOptions, commaList, slug } from './values.ts';
import { labelOf } from './words.ts';

/** Reads the text of a page of the site: its marks work, and what is wrong is an error. */
export function readPageText(
  text: string,
  page: Draft,
  firstLine: number,
  names: Names,
  language: string,
  report: Report,
) {
  new PageText(text, page, report, names, language, firstLine).read();
}

/** Reads the summary and the body of a card that a source brought: their marks and their HTML are only words. */
export function readSourceText(summary: string, body: string, card: Draft, report: Report) {
  card.summary = new TextReader(summary, card, report).whole();
  new TextReader(body, card, report).read();
}

class TextReader {
  protected readonly text: string;
  protected readonly into: Draft;
  protected readonly report: Report;
  /** The card that receives what comes next. */
  protected current: Draft;
  /** The headings around it. */
  readonly #open: { depth: number; card: Draft }[];
  /** The cards whose text is one picture, for now: their sentence may still come. */
  readonly #pictured = new Set<Draft>();

  constructor(text: string, into: Draft, report: Report) {
    this.text = text;
    this.into = into;
    this.report = report;
    this.current = into;
    this.#open = [{ depth: 0, card: into }];
  }

  read() {
    for (const node of parseMarkdown(this.text).children) this.node(node);
  }

  whole(): string {
    return this.wordsOf(parseMarkdown(this.text), 0, this.text.length);
  }

  protected node(node: RootContent) {
    if (node.type === 'heading') this.current = this.section(plainText(node), node.depth);
    else this.words(node);
  }

  /** A card inside the last heading above that is bigger. */
  protected section(title: string, depth: number, at = this.into.at, id = slug(title)): Draft {
    while (this.#open.length > 1 && this.#open.at(-1)!.depth >= depth) this.#open.pop();
    const around = this.#open.at(-1)!.card;
    const card = newDraft(id, at, {
      title,
      access: around.access,
      draft: around.draft,
      ...(this.into.origin && { origin: this.into.origin, isPart: true }),
    });
    around.cards.push(card);
    this.#open.push({ depth, card });
    return card;
  }

  protected words(node: RootContent) {
    const words = this.wordsOf(node, startOf(node), endOf(node));
    if (!words) return;
    const card = this.current;
    const isPicture = isPictureAlone([node]);
    const isFirst = !card.summary && (!card.body || this.#pictured.has(card));
    if (node.type === 'paragraph' && isFirst && !isPicture) {
      card.summary = words;
      return;
    }
    if (isPicture && !card.body) this.#pictured.add(card);
    else this.#pictured.delete(card);
    card.body += (card.body && '\n\n') + words;
  }

  /** The words as they were typed, without what no Markdown shows. HTML is shown as it was typed. */
  protected wordsOf(node: Nodes, from: number, to: number): string {
    const cuts: Cut[] = [];
    const cut = (n: Nodes, by: string) => cuts.push({ from: startOf(n) - from, to: endOf(n) - from, by });
    const visit = (n: Nodes) => {
      this.look(n);
      if (n.type === 'html') cut(n, this.html(n).replace(/[\\<]/g, '\\$&'));
      else if (n.type === 'definition') cut(n, '');
      else if (n.type === 'image' || n.type === 'imageReference') cut(n, withoutComments(this.typed(n)));
      else if (n.type === 'code' && n.meta) cut(n, this.typed(n).replace(/^([`~]+[ \t]*\S+).*/, '$1'));
      else childrenOf(n).forEach(visit);
    };
    visit(node);
    return applyCuts(this.text.slice(from, to), cuts).trim();
  }

  protected typed(node: Nodes): string {
    return this.text.slice(startOf(node), endOf(node));
  }

  /** Called with each piece of a text. */
  protected look(_node: Nodes) {}

  /** Returns its words. */
  protected html(node: Html): string {
    const words = withoutComments(node.value);
    if (words) this.report.warn(this.into.at, 'it holds HTML, shown as it is written');
    return words;
  }
}

/** A comment that Markdown shows, for its signs are not the right ones. */
const BROKEN_COMMENT = /(?<!\\)<!|\{\/\*|(?<!\\)\[(?:\/\/|comment)\]:/i;

class PageText extends TextReader {
  readonly #names: Names;
  readonly #language: string;
  readonly #firstLine: number;
  /** The mark just read, which waits for the thing below it, with its first line and its last one. */
  #mark: Mark | undefined;
  #markLines: [number, number] = [0, 0];
  /** The last thing that somebody sees. */
  #last: RootContent | undefined;

  constructor(text: string, page: Draft, report: Report, names: Names, language: string, firstLine: number) {
    super(text, page, report);
    this.#names = names;
    this.#language = language;
    this.#firstLine = firstLine;
  }

  override read() {
    super.read();
    if (this.#mark) this.#misplaced(this.#mark.at);
    if (!this.into.title) this.report.error(this.into.at, 'a page needs a title: # The rotor');
  }

  protected override node(node: RootContent) {
    // A mark waits for the next thing that somebody sees.
    if (node.type === 'definition') return this.look(node);
    if (node.type === 'html' && !withoutComments(node.value)) {
      for (const comment of commentsIn(node.value)) this.#comment(comment, node);
      return;
    }
    const mark = this.#mark;
    const above = this.#last;
    [this.#mark, this.#last] = [undefined, node];
    // Written under a heading, it wanted to close that one.
    const isGlued = !!above && above.position!.end.line === this.#markLines[0] - 1;
    const isClear = node.type === 'heading' && above?.type !== 'heading';
    if (mark && isGlued && !isClear && lineOf(node) > this.#markLines[1] + 1)
      this.#misplaced(mark.at, 'a mark goes just above its thing, and this one is just below another');
    if (node.type === 'heading') this.#heading(node, mark);
    else if (mark) this.#marked(node, mark);
    else this.words(node);
  }

  /** A block with the name of a drawing is drawn, and its words are what the drawing reads. */
  protected override words(node: RootContent) {
    const drawing = node.type === 'code' && node.lang && this.#names.find(node.lang, 'drawing');
    const card = this.current;
    if (!drawing || typeof drawing === 'string') return super.words(node);
    if (card.draw || card.table) {
      this.report.error(this.#at(node), 'a section has one drawing: give this one a heading');
      return super.words(node);
    }
    this.wordsOf(node, startOf(node), endOf(node));
    card.draw = drawing;
    card.drawn = (node as Code).value;
  }

  #comment(comment: string, node: Html) {
    const at = this.#at(node);
    if (comment.startsWith('<!--') && !comment.endsWith('-->'))
      this.report.error(at, 'this comment does not end: write -->');
    const mark = readMark(comment, at, this.#names, this.report);
    if (!mark) return;
    if (this.#mark) this.#misplaced(this.#mark.at);
    this.#mark = mark;
    this.#markLines = [lineOf(node), node.position!.end.line];
  }

  protected override html(node: Html): string {
    const words = withoutComments(node.value);
    if (words.includes('<')) this.report.error(this.#at(node), 'HTML is not read: write Markdown');
    return words;
  }

  protected override look(node: Nodes) {
    const why = this.#oddity(node);
    if (why) this.#misplaced(this.#at(node), why);
    // `[//]: # (a note)` and `[comment]: <> (a note)` are comments. Another one hides where a link leads.
    if (node.type === 'definition' && node.url && node.url !== '#')
      this.report.error(this.#at(node), 'write the link where it is read: [the plan](plan.md)');
  }

  /** Why somebody may see here what its author thought that nobody sees. */
  #oddity(node: Nodes): string | undefined {
    const holdsMark = (html: string) => commentsIn(html).some(c => looksLikeMark(c, this.#names));
    switch (node.type) {
      case 'html': {
        if (holdsMark(node.value)) return 'a mark goes just above one thing, on its own line';
        const shown = withoutComments(node.value);
        if (!BROKEN_COMMENT.test(shown) && !shown.includes('-->')) return undefined;
        return 'a comment ends before its end: write it in one piece, without another one in it';
      }
      case 'image':
        return holdsMark(this.typed(node)) ? 'a mark goes in no picture' : undefined;
      case 'text':
        if (!BROKEN_COMMENT.test(this.typed(node)) && !this.#endsComment(node)) return undefined;
        return 'everybody sees this comment, or this arrow: write it <!-- so --> on its own lines, or in `code`';
      case 'definition':
        if (!looksLikeMark(node.title ?? '', this.#names)) return undefined;
        return `a mark is written so: <!-- ${node.title} -->`;
      case 'code':
        return this.#oddCode(node.value, this.typed(node), holdsMark);
      default:
        return undefined;
    }
  }

  /** Does it hold the end of a comment that began above? `File --> Settings` is only an arrow. */
  #endsComment(node: Nodes): boolean {
    return [...this.typed(node).matchAll(/-->/g)].some(({ index }) => {
      const before = this.text.slice(0, startOf(node) + index);
      let open = 0;
      for (const [sign] of before.matchAll(/<!--|-->/g))
        open = sign === '<!--' ? open + 1 : Math.max(0, open - 1);
      const block = before.slice(before.lastIndexOf('\n\n') + 1);
      const line = block.slice(block.lastIndexOf('\n') + 1);
      return open > 0 || !line.trim() || /<|!-|\B@/.test(block);
    });
  }

  #oddCode(code: string, typed: string, holdsMark: (html: string) => boolean): string | undefined {
    const [fence] = /^(`{3,}|~{3,})/.exec(typed) ?? [];
    if (!fence) return holdsMark(code) ? 'four spaces make a piece of code, and no mark' : undefined;
    const isEnded = typed.includes('\n') && typed.trimEnd().endsWith(fence);
    return isEnded ? undefined : `this code does not end: write ${fence} below it`;
  }

  #at(node: Nodes) {
    return `${this.into.at}:${this.#firstLine + lineOf(node)}`;
  }

  /** Nobody knows what this mark wanted to close, so the whole page is. */
  #misplaced(at: string, message = 'a mark goes just above one thing, on its own line') {
    this.report.error(at, message);
    this.into.inDoubt = true;
  }

  /** The words of a title or of a cell. A mark in it has not done its work: the card is closed. */
  #title(node: Nodes, card: Draft): string {
    const why = this.#oddityIn(node);
    if (why) {
      this.report.error(card.at, why);
      card.inDoubt = true;
    }
    return plainText(node);
  }

  #oddityIn(node: Nodes): string | undefined {
    return (
      this.#oddity(node) ??
      childrenOf(node)
        .map(n => this.#oddityIn(n))
        .find(why => why)
    );
  }

  #heading(node: Heading, mark: Mark | undefined) {
    const at = this.#at(node);
    if (node.depth === 1) {
      if (mark) this.#misplaced(mark.at, 'a mark does not go above the title of a page: its head says it');
      if (this.into.title) this.report.error(at, 'a page has one title: write ## for what is inside');
      this.into.title ||= this.#title(node, this.into);
      return;
    }
    this.current = this.section(plainText(node), node.depth, at, mark?.id);
    this.#title(node, this.current);
    if (mark) this.#markCard(this.current, mark);
  }

  #markCard(card: Draft, mark: Mark) {
    const { access, for: readers, draw, state, ...fields } = mark.options;
    card.inDoubt ||= mark.isWrong;
    const wrong = (message: string, at = card.at) => {
      this.report.error(at, message);
      card.inDoubt = true;
    };
    const kind = this.#names.find(mark.name, 'kind');
    if (typeof kind === 'string') wrong(kind, mark.at);
    else {
      card.kind = kind;
      card.fields = checkFields(kind.kind.fields, fields, wrong, true);
      if (state && kind.kind.state) wrong(`the state of a "${mark.name}" is worked out: nobody writes it`);
      else card.state = state;
    }
    // A thing of its own is closed until it is opened. A plain section goes with its page.
    if (access || kind !== PLAIN) card.access = commaList(access);
    card.for = commaList(readers);
    card.draw = this.#names.drawing(draw, wrong);
  }

  /** What stands below a mark, and is no heading: a table to draw, or the link of a source. */
  #marked(node: RootContent, mark: Mark) {
    const link = onlyLink(node);
    if (mark.isWrong) {
      this.into.inDoubt = true;
      this.words(node);
    } else if (node.type === 'table') this.#table(node, mark);
    else if (link) this.#source(link, mark);
    else {
      this.#misplaced(mark.at, `"@${mark.name}" goes above a link, a table or a heading`);
      this.words(node);
    }
  }

  #source(link: Link, mark: Mark) {
    const source = this.#names.find(mark.name, 'source');
    if (typeof source === 'string') {
      this.#misplaced(mark.at, source);
      return;
    }
    const { access, for: readers, draw, ...options } = mark.options;
    const card = newDraft(mark.id ?? source.name, this.#at(link), {
      url: link.url,
      access: commaList(access),
      for: commaList(readers),
      draft: this.current.draft,
      asks: { source, options },
    });
    const wrong = (message: string) => {
      this.report.error(mark.at, message);
      card.inDoubt = true;
    };
    card.title = this.#title(link, card);
    card.draw = this.#names.drawing(draw, wrong);
    checkOptions(source.source.options, options, wrong);
    this.current.cards.push(card);
  }

  #table(node: Table, mark: Mark) {
    const drawing = this.#names.find(mark.name, 'drawing');
    const { access, for: readers, draw, ...rest } = mark.options;
    const [unknown] = Object.keys(rest);
    const hasDrawing = !!(this.current.draw || this.current.table);
    const why =
      typeof drawing === 'string'
        ? drawing
        : (access ?? readers ?? draw)
          ? 'a table has the access of its heading'
          : unknown
            ? `a drawing has no "${unknown}"`
            : hasDrawing && 'a section has one drawing: give this one a heading';
    if (why) this.#misplaced(mark.at, why);
    if (typeof drawing === 'string' || hasDrawing) return;
    const oddity = this.#oddityIn(node.children[0]!);
    if (oddity) this.#misplaced(this.#at(node), oddity);
    this.current.table = { drawing, id: mark.id ?? drawing.name, rows: this.#rows(node, drawing) };
  }

  #rows(node: Table, drawing: NamedDrawing): Draft[] {
    const [head, ...rows] = node.children;
    const declared = drawing.drawing.columns ?? {};
    const columns = head!.children.map((cell, i) => (i === 0 ? 'title' : this.#column(cell, drawing)));
    return rows.map(row => {
      const cells = Object.fromEntries(columns.map((name, i) => [name, row.children[i]]));
      return this.#row(cells, declared, this.#at(row));
    });
  }

  /** The name of a column: as its drawing calls it, or as a reader of this language would. */
  #column(cell: TableCell, drawing: NamedDrawing): string {
    const written = plainText(cell);
    const means = (name: string, ours: boolean) =>
      name === written || labelOf(name, this.#language, ours).toLowerCase() === written.toLowerCase();
    if (means('summary', true)) return 'summary';
    if (written === 'id') return 'id';
    const declared = Object.keys(drawing.drawing.columns ?? {});
    return declared.find(name => means(name, drawing.extension === BASICS)) ?? written;
  }

  #row(cells: Record<string, TableCell | undefined>, declared: Fields, at: string): Draft {
    const { title, summary, id, ...others } = cells;
    const link = title && onlyChild(title);
    const row = newDraft('', at, {
      access: this.current.access,
      draft: this.current.draft,
      columns: declared,
      same: link?.type === 'link' ? link.url : undefined,
    });
    const plain = (cell: TableCell | undefined) => (cell ? this.#title(cell, row) : '');
    row.title = plain(title);
    row.id = id ? plain(id) : slug(row.title);
    const [first, last] = [summary?.children[0], summary?.children.at(-1)];
    if (first && last) row.summary = this.wordsOf(summary!, startOf(first), endOf(last));
    const fields = Object.fromEntries(Object.entries(others).map(([name, cell]) => [name, plain(cell)]));
    const wrong = (message: string) => {
      this.report.error(at, message);
      row.inDoubt = true;
    };
    row.fields = checkFields(declared, fields, wrong, true);
    return row;
  }
}

/** A picture that has its line for itself: the card is seen by it, and not read. */
const isPictureAlone = (nodes: RootContent[]) =>
  nodes.length === 1 && nodes[0]!.type === 'paragraph' && onlyChild(nodes[0]!)?.type === 'image';
const onlyChild = (node: Paragraph | TableCell) =>
  node.children.length === 1 ? node.children[0] : undefined;
function onlyLink(node: RootContent): Link | undefined {
  const child = node.type === 'paragraph' ? onlyChild(node) : undefined;
  return child?.type === 'link' ? child : undefined;
}
