// Markdown to what a browser shows. Only the tags written here can come out: no HTML goes through.
import type { Nodes, Table } from 'mdast';
import { parseMarkdown, plainText } from '../build/markdown.ts';
import { isPicture, isStoredFile } from '../build/store.ts';
import { isSafeUrl } from '../build/values.ts';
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
export const textOf = (markdown: string): string => (markdown ? plainText(parseMarkdown(markdown)) : '');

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
      return `<div class="code"><pre><code>${escapeHtml(node.value)}</code></pre><button type="button" class="copy"></button></div>`;
    case 'list':
      return node.ordered
        ? `<ol start="${node.start ?? 1}">${inside(node)}</ol>`
        : `<ul>${inside(node)}</ul>`;
    case 'listItem':
      return `<li>${node.children.map(c => (c.type === 'paragraph' ? inside(c) : html(c))).join('')}</li>`;
    case 'link':
      return isSafeUrl(node.url) ? `<a ${linkAttributes(node.url)}>${inside(node)}</a>` : inside(node);
    case 'image':
      return pictureHtml(node.url, node.alt ?? '');
    case 'blockquote':
      return `<blockquote>${inside(node)}</blockquote>`;
    case 'table':
      return tableHtml(node);
    default:
      return 'children' in node ? inside(node) : '';
  }
}

const inside = (node: Nodes): string => ('children' in node ? node.children.map(html).join('') : '');

function pictureHtml(url: string, words: string): string {
  if (!isStoredFile(url) || !isPicture(url)) return escapeHtml(words);
  if (/\.(mp4|webm)$/.test(url))
    return `<video src="${url}" aria-label="${escapeHtml(words)}" controls></video>`;
  return `<img src="${url}" alt="${escapeHtml(words)}">`;
}

function tableHtml(table: Table): string {
  const rows = table.children.map((row, i) => {
    const tag = i ? 'td' : 'th';
    return `<tr>${row.children.map(cell => `<${tag}>${inside(cell)}</${tag}>`).join('')}</tr>`;
  });
  return `<table>${rows.join('')}</table>`;
}
