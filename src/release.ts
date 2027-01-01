// The format of a finished site: one file, `site.json`, for each audience.
//
// The map, the MCP server, a printed book, a feed or a chat bot are programs that read this file, in any language.
// None of them is a door of an extension, and none can show what its file does not hold.
import type { Markdown } from './index.ts';

export interface Release {
  /** The version of this format. */
  gigogne: 1;
  title: string;
  /** "public", "internal", or a group of the site. */
  audience: string;
  language: string;
  /** When it was made. */
  made: string;
  /** The questions of the readers, each with the address of the card that answers. */
  asks: { question: string; to: string }[];
  /** What a reader may choose: a card whose `for` names none of what they chose steps aside. */
  choices: Record<string, string[]>;
  /** For each page at the top, its colour in the light and in the dark. */
  colors?: Record<string, [light: string, dark: string]>;
  card: ReleaseCard;
}

/**
 * A finished card. Its links lead to "#address", and its files are beside this one. A `label` is a name as the
 * reader sees it, in the language of the site.
 */
export interface ReleaseCard {
  address: string;
  kind: string;
  label: string;
  title: string;
  summary: Markdown;
  body: Markdown;
  state?: { name: string; label: string; sign: string };
  /** A field that holds two links is there twice. `to` is the address of the card it leads to. */
  fields: { name: string; label: string; type: string; value: string; to?: string }[];
  url?: string;
  names?: string[];
  for?: string[];
  look?: string;
  /** This one is that other card, seen from here. */
  same?: string;
  /**
   * Which source brought it, and when it was read: anybody may have written these words. `old`: it could not be read
   * again since.
   */
  brought?: { by: string; at: string; old?: true };
  /** Its drawing, the cards on it, and the words that it draws when a block of the page holds them. */
  drawing?: { name: string; cards: string[]; text?: string };
  cards: ReleaseCard[];
}

/** A card and every card inside it. */
export const everyCard = (card: ReleaseCard): ReleaseCard[] => [card, ...card.cards.flatMap(everyCard)];
