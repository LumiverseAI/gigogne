// The public API of Gigogne.
//
// Everything a reader sees is a card inside a card. The core owns what nobody can replace: the zoom, the search,
// the addresses, who may see what, the network and the passwords. An extension has four doors, each optional:
//
//   sources   bring cards from elsewhere: a tracker, a wiki, a test report
//   kinds     say what a card holds, which states it has and how it looks
//   rules     tell an author what does not hold together
//   drawings  draw a card and the cards inside it
//
// The first three run when the site is made, the last one in the browser.
//
// Three rules explain the rest.
//
//   Closed by default. What is not opened stays inside the company: a page, a card with a mark, what a tool brings,
//   and each field of a kind. Only a plain section goes with its page.
//   A state and a rule see every card, hidden ones included. A drawing only has what its reader may see.
//   `gigogne check` fails on the first mistake: it runs on a pull request. `gigogne build` always makes a site:
//   what is in doubt stays inside, and the report says so. In doubt is any card whose mark or head has a mistake.

/** Markdown, never HTML: the search, a printed page and an assistant read the same words as the reader. */
export type Markdown = string;

// ---------------------------------------------------------------------------------------------- a card

/** One card, as a source gives it. */
export interface Card {
  /**
   * Its name in its source, which never changes: the address of the card is made of it, so everybody who sees the
   * card sees it. A link to this id, or to `url`, opens the card.
   */
  id: string;
  /** Plain words, not Markdown: "Wrong unit in List<Pressure>". */
  title: string;
  /**
   * One sentence, read from far. When absent it is the first paragraph of the body, or else a count of what this
   * reader sees inside, "Doing 2 · Done 5". Never count here: hidden cards would be counted too.
   */
  summary?: Markdown;
  /** The rest. A heading in it makes a card inside. */
  body?: Markdown;
  /** Where the thing really lives. */
  url?: string;
  /** Other names that open this card, in a link or between backticks: "net::send". */
  names?: string[];
  /**
   * Who may see it: "public", "internal" (the whole company) or a group of the site. Absent: internal. An empty
   * list, or a name the site does not know: nobody. To leave the company, the mark on the page must allow it too.
   */
  access?: string | string[];
  /** A kind of the same extension, or one that ships with Gigogne. Absent: a plain card. */
  kind?: string;
  /** One of the states of its kind. */
  state?: string;
  /** The fields its kind declares. */
  fields?: Record<string, unknown>;
  cards?: Card[];
}

/** A card in its place on the site, as a function of an extension receives it. */
export interface SiteCard<F extends Fields = Fields> {
  /** Where it is: "pump/rotor", or "pump/rotor#tickets/PUMP-12" for a card inside a page. */
  address: string;
  kind: string;
  title: string;
  summary: Markdown;
  body: Markdown;
  state?: string;
  url?: string;
  fields: { [N in keyof F]?: Value<F[N]> };
  cards: SiteCard[];
}

/**
 * The fields of a card, and what each holds: `{ size: 'number', due: 'date', test: 'link' }`.
 *
 * A name is shown as it is written: `due-date` reads "Due date". A field may always be empty. A date is
 * "2026-12-31". A link is the id, the address or the url of one or several things: a function receives the list of
 * their addresses.
 */
export type Fields = Record<string, 'text' | 'number' | 'date' | 'link'>;
type Value<T> = T extends 'number' ? number : T extends 'link' ? string[] : string;

// ---------------------------------------------------------------------------------------------- the four doors

export interface Extension {
  sources?: Record<string, Source>;
  // biome-ignore lint/suspicious/noExplicitAny: each kind has its own fields and states.
  kinds?: Record<string, Kind<any, any>>;
  /** Each is asked about every card, and returns what is wrong with it. `access` is everybody who will see it. */
  rules?: ((card: SiteCard & { access: string[] }, cards: Cards) => string | undefined)[];
  drawings?: Record<string, Drawing>;
}

/** Every card of a kind: `cards(result)`. */
// biome-ignore lint/suspicious/noExplicitAny: the states of the kind do not matter here.
export type Cards = <F extends Fields>(kind: Kind<F, any>) => SiteCard<F>[];

/**
 * Brings cards. A page asks for them with a mark above a link, and they are inside the card of that link:
 *
 *     <!-- @jira/tickets project=PUMP access=public -->
 *     [The known faults](https://acme.atlassian.net/browse/PUMP)
 */
export interface Source {
  /** What the author must write on the mark: `['project']`. */
  options?: string[];
  /**
   * Returns everything, each time: a thing that is no longer in the answer leaves the site. Throw when the answer
   * is not whole: the core keeps the last whole one, and shows its date.
   */
  read(options: Record<string, string>, ctx: ReadContext): Promise<Card[]>;
}

export interface ReadContext {
  /**
   * Calls one of the `hosts` of the site, and no other, by https. The core adds the password, and waits when the
   * service says "too many requests".
   */
  fetch(
    url: string,
    init?: { method?: string; headers?: Record<string, string>; body?: string },
  ): Promise<Response>;
  /** Files of the project, by pattern: "build/tests/*.xml". */
  files(pattern: string): Promise<{ path: string; text(): Promise<string>; bytes(): Promise<Uint8Array> }[]>;
  /** Takes a picture or a file along, for those who may see the card: `![Trace](${ctx.attach('trace.png', bytes)})`. */
  attach(name: string, bytes: Uint8Array): string;
}

/**
 * A kind of card. An author writes one with a mark above a heading, `<!-- @issue since=2.1 access=public -->`, or
 * makes a whole page of it with `kind: runbook` in the head of the page.
 */
export interface Kind<F extends Fields = Fields, S extends string = string> {
  fields?: F;
  /** In order, each with its sign, seen from far: `{ 'to do': 'empty', doing: 'half', done: 'full' }`. */
  states?: Record<S, 'empty' | 'half' | 'full' | 'faint' | 'alert'>;
  /** The state, worked out instead of written: a promise is broken when its test fails. It is the same for everybody. */
  state?(card: SiteCard<F>, cards: Cards): S | undefined;
  /**
   * What leaves the company with a card, besides its words. The rest of its fields, its state, its url and its
   * names stay inside. Words that must stay are a card inside it, without `access`.
   */
  published?: ((keyof F & string) | 'state' | 'url' | 'names')[];
  /** The paper it is made of. Absent: the paper of its neighbours. */
  look?: 'dark' | 'tint' | 'good' | 'alert' | 'dashed';
  /** The drawing of each card of this kind, by its name: a gauge, a chart, a part in 3D. */
  drawing?: string;
}

/**
 * Draws a card and the cards inside it.
 *
 * An author asks for one with a mark above a table. Each row is then a card: the first column is its title, a
 * column `summary` its sentence, a column `id` its id. Or with `draw=lanes` on any other mark, or `draw: lanes` in
 * the head of a page. The words are always there, for whoever cannot see a drawing.
 */
export interface Drawing {
  /** A module that exports `render`: `new URL('./lanes.browser.ts', import.meta.url)`. */
  file: URL;
  /** What it reads in each card inside. */
  columns?: Fields;
}

/**
 * The function a drawing exports: `export const render: Render<typeof columns> = (host, card) => { ... }`.
 *
 * Until it is done, and if it fails, the reader has the words. It is called again when its place, its size or the
 * light changes.
 *
 * A link to a card, `<a href="#address">`, says where that card is on the drawing. The core opens the card on a
 * click, and lays it there, or beside it with a line when the link is small. It follows a link that moves. The
 * cards without a link are its steps: a reader who comes to one stays at the picture, and `show` says which.
 *
 * A drawing is measured in the units of a card, which is 1600 wide. `currentColor` is for words and lines,
 * `var(--paper)` is a sheet laid on the card, `var(--accent)` is for what matters.
 */
export type Render<F extends Fields = Fields> = (
  host: HTMLElement,
  card: Omit<SiteCard, 'cards'> & { cards: SiteCard<F>[] },
  ctx: {
    /**
     * Seen from far: a small picture, drawn once and kept, in the same place. Draw the same thing, or the reader sees
     * something else come when they zoom. What is left out is what one touches: a button, a slider.
     */
    far: boolean;
    /** The block of the page that holds this drawing, without its fences. Empty when a mark or a kind asks for it. */
    text: string;
    /** Nothing may move: it is seen from far, it is printed, or the reader asks for it. */
    still: boolean;
    /** Tells when the drawing goes away. */
    signal: AbortSignal;
  },
  // biome-ignore lint/suspicious/noConfusingVoidType: a drawing that has no steps returns nothing.
) => Shows | void | Promise<Shows | void>;

/** Called when the reader comes to this card inside, or to none. */
type Shows = { show(address?: string): void };

// ---------------------------------------------------------------------------------------------- a site

export interface Site {
  title: string;
  /** "fr". Absent: "en". */
  language?: string;
  /**
   * Each under the name this site gives it: a page then writes `@jira/tickets`. The same one may come twice, under
   * two names.
   */
  extensions?: Record<string, Extension>;
  /**
   * The hosts that may be called, and the headers the core adds to each call:
   * `{ 'acme.atlassian.net': { authorization: 'Basic $JIRA_USER:$JIRA_TOKEN' } }`. `$NAME` is read from the
   * environment at that moment. No extension ever sees it.
   */
  hosts?: Record<string, Record<string, string>>;
  /**
   * "outside": a partner, and the company sees what it sees. "inside": a part of the company, and the rest does
   * not see it, even when a partner is named beside it.
   */
  groups?: Record<string, 'inside' | 'outside'>;
  /**
   * What a reader may choose, and what an author writes after `for`: `{ 'You are': ['user', 'developer'] }`. It is
   * a filter, never a lock.
   */
  choices?: Record<string, string[]>;
  /** One for each page at the top, in order: `[['#ffcf33', '#c8951a']]`, in the light and in the dark. */
  colors?: [light: string, dark: string][];
}

// ---------------------------------------------------------------------------------------------- the three makers

/** The default export of `gigogne.config.ts`. */
export const defineSite = (site: Site) => site;
/** Checks the types of an extension, and stamps the version of the API it was written for. */
export const defineExtension = <E extends Extension>(extension: E) => ({ ...extension, api: 1 as const });
/** Checks the types of a kind that a function wants to name: `cards(result)`. */
// biome-ignore lint/complexity/noBannedTypes: a kind without fields has none.
export const defineKind = <const F extends Fields = {}, S extends string = never>(kind: Kind<F, S>) => kind;
