// Markdown as a tree, and the few things we do with it: read its plain words, and cut parts of it.
import type { Nodes, Root } from 'mdast';
import { fromMarkdown } from 'mdast-util-from-markdown';
import { gfmTableFromMarkdown } from 'mdast-util-gfm-table';
import { toString as nodeToString } from 'mdast-util-to-string';
import { gfmTable } from 'micromark-extension-gfm-table';
import { decodeString } from 'micromark-util-decode-string';
import { bareWords, decoded } from './values.ts';

export const parseMarkdown = (text: string): Root =>
  fromMarkdown(text, { extensions: [gfmTable()], mdastExtensions: [gfmTableFromMarkdown()] });

export const childrenOf = (node: Nodes): Nodes[] => ('children' in node ? node.children : []);
export const startOf = (node: Nodes): number => node.position!.start.offset!;
export const endOf = (node: Nodes): number => node.position!.end.offset!;
export const lineOf = (node: Nodes): number => node.position!.start.line;

/** What a browser never shows: a comment, also one that does not end, and an instruction, `<?such as this?>`. */
const UNSEEN =
  /<!--[\s\S]*?(?:-->|$)|<\?[\s\S]*?(?:\?>|$)|<!\[CDATA\[[\s\S]*?(?:\]\]>|$)|<![a-z][^>]*(?:>|$)/gi;
export const commentsIn = (html: string): string[] => html.match(UNSEEN) ?? [];
/** The rest of a piece of HTML. */
export const withoutComments = (html: string): string => html.replace(UNSEEN, '').trim();

/** Its plain words: a comment is none, a piece of code is. */
export function plainText(node: Nodes): string {
  const clean = (n: Nodes): Nodes => {
    if (n.type === 'html') return { ...n, value: withoutComments(n.value) };
    if (n.type === 'image') return { ...n, alt: withoutComments(n.alt ?? '') };
    return 'children' in n ? ({ ...n, children: childrenOf(n).map(clean) } as Nodes) : n;
  };
  return nodeToString(clean(node)).trim();
}

/** Its words, to compare them: " leave the pump supplier ". `&amp;` is a sign, and `%20` a space. */
export const wordsIn = (text: string): string =>
  bareWords(decodeString(text).replace(/(?:%[0-9a-f]{2})+/gi, decoded));

/** Plain words, written so that Markdown shows them as they are: the title of a ticket may hold `](`. */
export const asMarkdown = (words: string): string =>
  words
    .replace(/\s+/g, ' ')
    .replace(/[\\`*_[\]<>!&|~]/g, '\\$&')
    .replace(/^( ?)([-+#=])/, '$1\\$2')
    .replace(/^( ?\d+)([.)])/, '$1\\$2');

/** A part of a text, and what takes its place. */
export interface Cut {
  from: number;
  to: number;
  by: string;
}

/** The cuts are in order, and none is inside another. */
export function applyCuts(text: string, cuts: Cut[]): string {
  let result = text;
  for (const { from, to, by } of cuts.toReversed()) result = result.slice(0, from) + by + result.slice(to);
  return result;
}
