// A card before it has its place: everything is in it, and who may see it is not worked out yet.
import type { Fields } from '../index.ts';
import { type NamedDrawing, type NamedKind, type NamedSource, PLAIN } from './names.ts';

/** Where the words of a card come from: a page of the site, or a source. */
export interface Origin {
  /** "jira/tickets". */
  source: string;
  /** When it was read. */
  at: string;
  /** It could not be read again since. */
  old?: true;
}

export interface Draft {
  id: string;
  /** The file and the line, for a message. */
  at: string;
  kind: NamedKind;
  title: string;
  summary: string;
  body: string;
  state?: string;
  url?: string;
  fields: Record<string, unknown>;
  names: string[];
  /** As it is written. Empty: the company. */
  access: string[];
  /** Something its author wrote about it is wrong: it is closed to whoever could be one too many. */
  inDoubt: boolean;
  for: string[];
  draft: boolean;
  cards: Draft[];
  /** Absent: a page of the site says it. */
  origin?: Origin;
  /** It is a heading in the body of a card that a source brought. */
  isPart: boolean;
  /** The drawing its mark or its head asks for. */
  draw?: NamedDrawing | undefined;
  /** The block of its words that asked for it, without its fences. */
  drawn?: string;
  /** A table that is drawn: its rows are cards. */
  table?: { drawing: NamedDrawing; id: string; rows: Draft[] };
  /** It is a row: its fields are the columns of its drawing. */
  columns?: Fields;
  /** It is a row whose title is a link: it is that other card, seen from here. */
  same?: string;
  /** It is the mark of a source: whom to ask, and what. */
  asks?: { source: NamedSource; options: Record<string, string> };
}

export const newDraft = (id: string, at: string, more: Partial<Draft> = {}): Draft => ({
  id,
  at,
  kind: PLAIN,
  title: '',
  summary: '',
  body: '',
  fields: {},
  names: [],
  access: [],
  inDoubt: false,
  for: [],
  draft: false,
  cards: [],
  isPart: false,
  ...more,
});

/** Did somebody of the site write it? The mark of a source is ours, and the cards in it are not. */
export const isOurs = (card: Draft): boolean => !card.origin || !!card.asks;

/** The cards inside a card, and the rows of its table. */
export const insideOf = (card: Draft): Draft[] => [...card.cards, ...(card.table?.rows ?? [])];
export const everyDraft = (card: Draft): Draft[] => [card, ...insideOf(card).flatMap(everyDraft)];
