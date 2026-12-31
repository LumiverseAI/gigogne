import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { blockHtml } from '../src/map/html.ts';
import { makePage } from '../src/map/page.ts';
import { type Files, page, TestSite } from './site.ts';

const htmlFor = async (files: Files, audience = 'public', script?: string) => {
  const built = await new TestSite(files).build();
  return makePage(built.releases.get(audience)!, built.drawings, { script });
};

test('Markdown becomes the tags of the map', () => {
  assert.equal(
    blockHtml('It *turns*, **fast**, at `3000` a minute.'),
    '<p>It <em>turns</em>, <strong>fast</strong>, at <code>3000</code> a minute.</p>',
  );
  assert.equal(blockHtml('3. Cut\n4. Weld'), '<ol start="3"><li>Cut</li><li>Weld</li></ol>');
  assert.equal(blockHtml('| a |\n|---|\n| 1 |'), '<table><tr><th>a</th></tr><tr><td>1</td></tr></table>');
  assert.equal(blockHtml('[Blade](#rotor#blade)'), '<p><a href="#/rotor#blade">Blade</a></p>');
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
  ];
  for (const markdown of nasty) {
    const html = blockHtml(markdown);
    const tags = html.match(/<[^>]*>/g) ?? [];
    for (const tag of tags) {
      assert.match(
        tag,
        /^<\/?(p|code|pre|div class="code"|button type="button" class="copy"|a href="https:[^"]*" target="_blank" rel="noopener noreferrer"|a|div|button|img src="files\/[0-9a-f]{12}\.png" alt="[^"]*")>$/,
      );
    }
  }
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
  const data = html.match(/<script type="application\/json" id="data">([\s\S]*?)<\/script>/)![1]!;
  const { card } = JSON.parse(data);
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
