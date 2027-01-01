// Markdown to what a browser shows. Only the tags written here can come out: no HTML goes through.
import type { Code, Nodes, Table } from 'mdast';
import { childrenOf, parseMarkdown, plainText } from '../build/markdown.ts';
import { isFilm, isPicture, isStoredFile } from '../build/store.ts';
import { isSafeUrl } from '../build/values.ts';
import { coloredCode, labelOfLanguage, languageOf } from './colored.ts';
import { escapeHtml } from './escape.ts';

/** A card of the map, or a place out of it that opens beside. */
export const linkAttributes = (url: string): string =>
  url.startsWith('#')
    ? `href="#/${escapeHtml(encodeURI(url.slice(1)))}"`
    : `href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer"`;

export const blockHtml = (markdown: string): string => (markdown ? html(parseMarkdown(markdown)) : '');
/** One sentence: no paragraph around it. */
export const lineHtml = (markdown: string): string =>
  blockHtml(markdown)
    .replace(/^<p>/, '')
    .replace(/<\/p>$/, '');
/** Its words, for a search: two blocks that one sees apart are not one word. */
export const textOf = (markdown: string): string => (markdown ? wordsOf(parseMarkdown(markdown)) : '');
const HOLDERS: Nodes['type'][] = ['root', 'blockquote', 'list', 'listItem', 'table', 'tableRow'];
const wordsOf = (node: Nodes): string =>
  HOLDERS.includes(node.type) ? childrenOf(node).map(wordsOf).filter(Boolean).join(' ') : plainText(node);

function html(node: Nodes): string {
  switch (node.type) {
    case 'root':
      return inside(node);
    case 'text':
    case 'html':
      return escapeHtml(node.value);
    case 'paragraph':
      return `<p>${inside(node)}</p>`;
    case 'heading':
      return `<h3>${inside(node)}</h3>`;
    case 'strong':
      return `<strong>${inside(node)}</strong>`;
    case 'emphasis':
      return `<em>${inside(node)}</em>`;
    case 'inlineCode':
      return `<code>${escapeHtml(node.value)}</code>`;
    case 'break':
      return '<br>';
    case 'code':
      return codeHtml(node);
    case 'list':
      return node.ordered
        ? `<ol start="${node.start ?? 1}">${inside(node)}</ol>`
        : `<ul>${inside(node)}</ul>`;
    case 'listItem':
      // A line of a list is no paragraph, until there are blank lines in it.
      return `<li>${node.children.map(c => (c.type === 'paragraph' && !node.spread ? inside(c) : html(c))).join('')}</li>`;
    case 'link':
      return isSafeUrl(node.url) ? `<a ${linkAttributes(node.url)}>${inside(node)}</a>` : inside(node);
    case 'image':
      return pictureHtml(node.url, node.alt ?? '', node.title ?? '');
    case 'blockquote':
      return `<blockquote>${inside(node)}</blockquote>`;
    case 'table':
      return tableHtml(node);
    default:
      return 'children' in node ? inside(node) : '';
  }
}

function inside(node: Nodes): string {
  if (!('children' in node)) return '';
  const pieces: string[] = [];
  const all: Nodes[] = node.children;
  for (let i = 0; i < all.length; ++i) {
    const same = sameInOthers(all.slice(i));
    pieces.push(same.length > 1 ? eitherHtml(same) : html(all[i]!));
    i += Math.max(1, same.length) - 1;
  }
  return pieces.join('');
}

/** Pieces of code with nothing between them, each in another language, say the same thing. */
function sameInOthers(nodes: Nodes[]): Code[] {
  const same: Code[] = [];
  for (const node of nodes) {
    if (node.type !== 'code' || !node.lang) break;
    if (same.some(({ lang }) => languageOf(lang!) === languageOf(node.lang!))) break;
    same.push(node);
  }
  return same;
}

/** The button to copy is in the corner: an empty piece at the end of the first line keeps its place. */
const codeHtml = ({ value, lang }: Code): string =>
  `<div class="code"><pre><code>${coloredCode(value, lang ?? '').replace(/\n|$/, '<span></span>$&')}</code></pre><button type="button" class="copy"></button></div>`;

/** The reader chooses the language once, and the whole site follows. */
function eitherHtml(codes: Code[]): string {
  const languages = codes.map(({ lang }) => languageOf(lang!));
  const buttons = languages.map(
    (language, i) =>
      `<button type="button" data-language="${escapeHtml(language)}" aria-pressed="${!i}">${escapeHtml(labelOfLanguage(language))}</button>`,
  );
  const pieces = codes.map(
    (code, i) =>
      `<div data-language="${escapeHtml(languages[i]!)}"${i ? ' hidden' : ''}>${codeHtml(code)}</div>`,
  );
  return `<div class="either"><p>${buttons.join('')}</p>${pieces.join('')}</div>`;
}

/** `still`: what one sees of a film before it plays. */
function pictureHtml(url: string, words: string, still: string): string {
  if (!isStoredFile(url) || !isPicture(url)) return escapeHtml(words);
  if (isFilm(url)) {
    const before = isStoredFile(still) ? `poster="${still}" preload="none"` : 'preload="metadata"';
    return `<video src="${url}" ${before} aria-label="${escapeHtml(words)}" controls playsinline></video>`;
  }
  return `<img src="${url}" alt="${escapeHtml(words)}">`;
}

function tableHtml(table: Table): string {
  const rows = table.children.map((row, i) => {
    const tag = i ? 'td' : 'th';
    return `<tr>${row.children.map(cell => `<${tag}>${inside(cell)}</${tag}>`).join('')}</tr>`;
  });
  return `<table>${rows.join('')}</table>`;
}
