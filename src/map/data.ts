// What the page of a map holds: the finished site, with its words ready to be shown and to be searched.
import type { Render } from '../index.ts';

export interface PageData {
  title: string;
  language: string;
  asks: { question: string; to: string }[];
  /** What a reader may choose, and the label of each choice. */
  choices: { name: string; options: { name: string; label: string }[] }[];
  colors: Record<string, [light: string, dark: string]>;
  card: PageCard;
}

export interface PageCard {
  address: string;
  kind: string;
  label: string;
  title: string;
  summary: Words;
  body: Words;
  /** Only when a drawing may read it: the words as they are written. */
  markdown?: { summary: string; body: string };
  state?: { name: string; label: string; sign: string };
  /** The values that a drawing reads. */
  fields: Record<string, string | number | string[]>;
  look?: string;
  for?: string[];
  names?: string[];
  same?: string;
  brought?: { day: string; isOld: boolean };
  /** `text`: the words that it draws. `picture`: it is no module, but this picture or this film. */
  drawing?: { name: string; cards: string[]; text?: string; picture?: string };
  cards: PageCard[];
}

/** The same words, to show and to search. */
export interface Words {
  html: string;
  text: string;
}

/** The code of the drawings, by their full name. */
export type DrawingModules = Record<string, { render: Render }>;
