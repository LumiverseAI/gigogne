// The results of the tests, from the JUnit XML that almost every test runner writes. With them, a promise of a page
// is kept or broken by itself.
//
//   on a page: <!-- @junit/results files=build/tests/*.xml -->
//
// A test says which promise it proves with a property. With pytest: record_property('proves', 'promises.md#quiet').
import { type Card, defineExtension } from 'gigogne';

const ATTRIBUTES = `((?:[^>"]|"[^"]*")*?)`;
const TEST = new RegExp(String.raw`<testcase\b${ATTRIBUTES}(?:/>|>([\s\S]*?)</testcase>)`, 'g');
const PROVES = /<property\s+name="proves"\s+value="([^"]*)"/g;

const LETTERS: Record<string, string> = { lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' };
const plain = (xml: string) => xml.replace(/&(\w+);/g, (all, name) => LETTERS[name] ?? all);
const attribute = (tag: string, name: string) =>
  plain(new RegExp(`\\b${name}="([^"]*)"`).exec(tag)?.[1] ?? '');

function stateOf(inside: string): string {
  if (/<(failure|error)\b/.test(inside)) return 'failed';
  return /<skipped\b/.test(inside) ? 'not run' : 'passed';
}

const WORST = ['failed', 'passed', 'not run'];

/** The same test may run on two machines, or twice: it passes when it passes everywhere. */
function worstOf<R extends { id: string; state: string }>(results: R[]): R[] {
  const byId = new Map<string, R>();
  for (const result of results) {
    const known = byId.get(result.id);
    if (!known || WORST.indexOf(result.state) < WORST.indexOf(known.state)) byId.set(result.id, result);
  }
  return [...byId.values()];
}

export const junit = defineExtension({
  sources: {
    results: {
      options: ['files'],
      async read({ files }, ctx) {
        const reports = await ctx.files(files!);
        if (!reports.length) throw Error(`no test report is called "${files}"`);
        const texts = await Promise.all(reports.map(report => report.text()));
        const results = texts.flatMap(text =>
          [...text.matchAll(TEST)].map(([, tag = '', inside = '']) => {
            const [suite, name] = [attribute(tag, 'classname'), attribute(tag, 'name')];
            return {
              id: `${suite}.${name}`,
              kind: 'result',
              title: name,
              state: stateOf(inside),
              fields: {
                took: `${attribute(tag, 'time') || '0'} s`,
                proves: [...inside.matchAll(PROVES)].map(match => plain(match[1]!)),
              },
            } satisfies Card;
          }),
        );
        return worstOf(results);
      },
    },
  },
});
