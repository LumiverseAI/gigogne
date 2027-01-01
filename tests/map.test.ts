import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { blockHtml, textOf } from '../src/map/html.ts';
import { makePage } from '../src/map/page.ts';
import { type Files, page, TestSite } from './site.ts';

const htmlFor = async (files: Files, audience = 'public', script?: string) => {
  const built = await new TestSite(files).build();
  return makePage(built.releases.get(audience)!, built.drawings, { script });
};

/** What the page holds, as one text. */
const dataOf = (html: string) =>
  JSON.stringify(
    JSON.parse(html.match(/<script type="application\/json" id="data">([\s\S]*?)<\/script>/)![1]!),
  );

test('Markdown becomes the tags of the map', () => {
  assert.equal(
    blockHtml('It *turns*, **fast**, at `3000` a minute.'),
    '<p>It <em>turns</em>, <strong>fast</strong>, at <code>3000</code> a minute.</p>',
  );
  assert.equal(blockHtml('3. Cut\n4. Weld'), '<ol start="3"><li>Cut</li><li>Weld</li></ol>');
  assert.equal(blockHtml('| a |\n|---|\n| 1 |'), '<table><tr><th>a</th></tr><tr><td>1</td></tr></table>');
  assert.equal(blockHtml('[Blade](#rotor#blade)'), '<p><a href="#/rotor#blade">Blade</a></p>');
});

test('two blocks are two: on the map, and for a search', () => {
  assert.equal(
    blockHtml('- Cut the blade.\n\n  Then weld it.\n- Turn'),
    '<ul><li><p>Cut the blade.</p><p>Then weld it.</p></li><li>Turn</li></ul>',
  );
  const all = '# a\n\nb *c*d\n\n- e\n\n  f\n- g\n\n> h\n\n| i | j |\n|---|---|\n| k | l |';
  assert.equal(textOf(all), 'a b cd e f g h i j k l');
});

test('a film shows its picture before it plays', () => {
  const [film, still] = ['files/0123456789ab.mp4', 'files/ba9876543210.webp'];
  assert.match(
    blockHtml(`![Turn](${film} "${still}")`),
    new RegExp(`<video src="${film}" poster="${still}" preload="none"`),
  );
  assert.match(
    blockHtml(`![Turn](${film} "https://spy.example/p.webp")`),
    /<video src="[^"]*" preload="metadata" aria-label="Turn"/,
  );
});

test('no HTML goes through, and no picture of a stranger is asked for', () => {
  const nasty = [
    '<script>alert(1)</script>',
    '<img src=x onerror=alert(1)>',
    '`<b>`',
    '![" onerror="alert(1)](https://spy.example/p.png)',
    '![" onerror="alert(1)](files/0123456789ab.png)',
    '[x](https://a.example/"onclick="alert(1))',
    '[x](javascript:alert(1))',
    '```"><script>\n<script>\n```',
    '```cpp\n"<script>" // <script>\n<script>\n```',
    '```"><script>\n<script>\n```\n```constructor\n<script>\n```',
  ];
  for (const markdown of nasty) {
    const html = blockHtml(markdown);
    const tags = html.match(/<[^>]*>/g) ?? [];
    for (const tag of tags) {
      assert.match(
        tag,
        /^<\/?(p|code|pre|span|i|i class="[a-z]+"|div class="(code|either)"|(button type="button" |div )data-language="[^"<>]*"( aria-pressed="(true|false)"| hidden)?|button type="button" class="copy"|a href="https:[^"]*" target="_blank" rel="noopener noreferrer"|a|div|button|img src="files\/[0-9a-f]{12}\.png" alt="[^"]*")>$/,
      );
    }
  }
});

test('code has its colors, and keeps its words', () => {
  const html = blockHtml('```py\nreturn "a" # 1 < 2\n```');
  assert.match(
    html,
    /<i class="word">return<\/i> <i class="text">&quot;a&quot;<\/i> <i class="note"># 1 &lt; 2<\/i>/,
  );
  const cut = blockHtml('```cpp\n/* of\ntwo lines */\n```');
  assert.match(cut, /<i class="note">\/\* of<span><\/span>\ntwo lines \*\/<\/i>/);
  assert.match(blockHtml('```\nreturn 1\n```'), /<code>return 1<span><\/span><\/code>/);
});

test('the same code in several languages is one piece, where the reader chooses', () => {
  const both = blockHtml('```cpp\nTurn();\n```\n```python\nturn()\n```');
  assert.deepEqual(both.match(/(?<=<button type="button" )data-language.*?(?=<\/button>)/g), [
    'data-language="cpp" aria-pressed="true">C++',
    'data-language="python" aria-pressed="false">Python',
  ]);
  assert.match(both, /<div data-language="python" hidden>/);
  // Two steps in one language, or words in between: two pieces.
  for (const apart of ['```py\na\n```\n```python\nb\n```', '```cpp\na\n```\nThen:\n```py\nb\n```'])
    assert.doesNotMatch(blockHtml(apart), /either/);
});

test('a card brought by a source says which pages explain it, and names no hidden one', async () => {
  const files: Files = {
    'cards.json': '[{ "id": "turn", "title": "Turn", "names": ["Rotor::Turn"], "access": "public" }]',
    'docs/code.md': page(
      '# Code\n\n<!-- @basics/cards #all file=cards.json access=public -->\n[All](https://a.example)',
    ),
    'docs/begin.md': page('# Begin\n\n## First\n\nCall `Rotor::Turn`, and `Rotor::Turn` again.'),
    'docs/takeover.md': '# Takeover\n\nThey use `Rotor::Turn` too.',
  };
  const said = async (audience: string) =>
    dataOf(await htmlFor(files, audience))
      .match(/class=\\"said\\">.*?<\/p>/g)
      ?.join();
  const outside = await said('public');
  assert.equal(outside?.match(/Begin/g)?.length, 1);
  assert.doesNotMatch(outside!, /Takeover/);
  assert.match((await said('internal'))!, /Begin.*Takeover/);
});

test('the page may load nothing, and run only its own code', async () => {
  const html = await htmlFor({});
  const policy = html.match(/Content-Security-Policy" content="([^"]*)"/)![1]!;
  const code = html.match(/<script>([\s\S]*?)<\/script>/)![1]!;
  const hash = createHash('sha256').update(code).digest('base64');
  assert.ok(policy.startsWith("default-src 'none'; "));
  assert.ok(policy.includes(`script-src 'sha256-${hash}' 'wasm-unsafe-eval';`));
  assert.ok(policy.includes('connect-src data: blob:;'));
  assert.ok(!html.includes('{{'), 'a part of the page is missing');
  assert.equal(html.match(/<script/g)!.length, 2);
  assert.doesNotMatch(html, /(src|href)="https?:/);
});

test('words that look like the end of the data do not end it', async () => {
  const html = await htmlFor({
    'docs/rotor.md': page('# The rotor\n\nWrite `</script><script>alert(1)</script>` or `<!--`.'),
  });
  const { card } = JSON.parse(dataOf(html));
  assert.match(card.cards[0].summary.text, /<\/script><script>alert\(1\)<\/script>/);
});

test('a drawing that only hidden cards use is not in the public page', async () => {
  const files: Files = {
    'gigogne.config.ts': `import { defineSite } from 'gigogne';
import shop from './shop.ts';
export default defineSite({ title: 'Rotor works', extensions: { shop } });`,
    'shop.ts': `import { defineExtension } from 'gigogne';
export default defineExtension({ drawings: { takeover: { file: new URL('./takeover.browser.ts', import.meta.url) } } });`,
    'takeover.browser.ts': `export const render = ({ root }: { root: HTMLElement }) => { root.textContent = 'the plan of the takeover'; };`,
    'docs/plan.md': '# Plan\n\n<!-- @shop/takeover -->\n| a |\n|---|\n| b |',
  };
  assert.ok(!(await htmlFor(files)).includes('takeover'));
  assert.ok((await htmlFor(files, 'internal')).includes('the plan of the takeover'));
});

test('a date is in the words of the reader, and a link to elsewhere opens', async () => {
  const files = (language: string): Files => ({
    'gigogne.config.ts': `import { defineSite } from 'gigogne';
export default defineSite({ title: 'Rotor works', language: '${language}' });`,
    'docs/index.md': `# Rotor works

<!-- @result #balance state=passed on=2026-12-30 -->
## Balanced

<!-- @issue #hum since=2026-12-30 ticket=https://t.example/F-11 -->
## It hums`,
  });
  const english = await htmlFor(files('en'), 'internal');
  assert.ok(english.includes('December 30, 2026'));
  assert.ok(english.includes('2026-12-30'), 'what is written as a text stays as it is');
  assert.ok((await htmlFor(files('fr'), 'internal')).includes('30 décembre 2026'));
  assert.ok(english.includes(String.raw`\u003ca href=\"https://t.example/F-11\" target`));
});
