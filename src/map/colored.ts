// Code with its colors: comments, texts, numbers and words of the language. Made once, when the site is made: the page
// of the reader carries no program for it.
import { escapeHtml } from './escape.ts';

const C_LIKE =
  'alignas auto bool break case catch char class co_await co_return const constexpr continue default delete do double else enum explicit extern false final float for friend if in inline int long mutable namespace new noexcept nullptr operator out override private protected public return short signed sizeof static static_cast struct switch template this throw true try typedef typename uint uniform union unsigned using virtual void volatile while';
/** By the name that an author writes: it may be any word, so nothing else answers to it. */
const named = (values: Record<string, string>) => new Map(Object.entries(values));
const WORDS = named({
  cpp: C_LIKE,
  c: C_LIKE,
  slang: `${C_LIKE} extension float2 float3 float4 float4x4 groupshared import interface numthreads uint2 uint3 uint4`,
  hlsl: `${C_LIKE} cbuffer float2 float3 float4 float4x4 numthreads uint2 uint3 uint4`,
  python:
    'False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return self try while with yield',
  ts: 'any as async await boolean break case catch class const continue default else enum export extends false finally for from function if implements import in instanceof interface let new null number of private protected public readonly return static string super switch this throw true try type typeof undefined void while',
  cmake: 'else elseif endforeach endfunction endif foreach function if include set',
  bash: 'case cd do done echo else esac export fi for if in then while',
  json: 'false null true',
  yaml: 'false null true',
  usd: 'class def over custom uniform variantSet',
});
const SAME = named({
  'c++': 'cpp',
  cc: 'cpp',
  h: 'cpp',
  py: 'python',
  js: 'ts',
  javascript: 'ts',
  typescript: 'ts',
  sh: 'bash',
  shell: 'bash',
  yml: 'yaml',
  usda: 'usd',
});
/** In these a "#" begins a comment. In the others it is two bars. */
const HASH = new Set(['python', 'cmake', 'bash', 'yaml', 'usd']);

const LABELS = named({
  cpp: 'C++',
  ts: 'TypeScript',
  json: 'JSON',
  usd: 'USD',
  cmake: 'CMake',
});
export const languageOf = (written: string) => SAME.get(written.toLowerCase()) ?? written.toLowerCase();
export const labelOfLanguage = (language: string) =>
  LABELS.get(language) ?? language.charAt(0).toUpperCase() + language.slice(1);

export function coloredCode(code: string, written: string): string {
  const language = languageOf(written);
  const words = new Set(WORDS.get(language)?.split(' '));
  if (!words.size) return escapeHtml(code);
  const comment = HASH.has(language) ? '#[^\\n]*' : '//[^\\n]*|/\\*[\\s\\S]*?(?:\\*/|$)';
  const piece = new RegExp(
    `(${comment})|("""[\\s\\S]*?(?:"""|$)|"(?:\\\\.|[^"\\\\\\n])*"?|'(?:\\\\.|[^'\\\\\\n])*')|(\\b\\d[\\w.]*)|([A-Za-z_]\\w*)`,
    'g',
  );
  let [html, last] = ['', 0];
  for (const found of code.matchAll(piece)) {
    const [whole, isComment, isText, isNumber] = found;
    const look = isComment ? 'note' : isText ? 'text' : isNumber ? 'number' : words.has(whole) ? 'word' : '';
    html += escapeHtml(code.slice(last, found.index));
    html += look ? `<i class="${look}">${escapeHtml(whole)}</i>` : escapeHtml(whole);
    last = found.index + whole.length;
  }
  return html + escapeHtml(code.slice(last));
}
