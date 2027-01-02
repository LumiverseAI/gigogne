// What a reader does, played in a real browser on the example of the coffee machine.
import assert from 'node:assert/strict';
import { cpSync, readFileSync, writeFileSync } from 'node:fs';
import { after, before, describe, test } from 'node:test';
import { pathToFileURL } from 'node:url';
import type { Browser, BrowserContextOptions, Page } from 'playwright-core';
import { build } from '../../src/build/build.ts';
import { writeSite } from '../../src/build/write.ts';
import { page, TestSite } from '../site.ts';
import { calm, here, openBrowser } from './browser.ts';

const EXAMPLE = `${import.meta.dirname}/../../examples/coffee`;
/** With a finger, and no mouse. */
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
const innerHeightOf = (page: Page) => page.viewportSize()!.height;
const DESKTOP = { width: 1440, height: 900 };
/** A drawing with odd words, and one that links to a card whose address needs to be written another way. */
const ODD = `# Odd drawings

<!-- @lanes #plan -->
| step | who | when |
| --- | --- | --- |
| Cut | saw | 1 |
| Weld | arm | 1-2 |
| Paint | arm | 2 |
| Watch | ana | one day |

## Arrows

<!-- @cards #signs file=signs.json access=public draw=arrow/arrow -->
[Signs](https://signs.example)
`;
const results = (length: number) =>
  Array.from(
    { length },
    (_, i) => `<!-- @result #r${i} state=${i ? 'passed' : 'failed'} access=public -->
## Recommenced after a long night on the bench, with the rotor of last year (${i})`,
  ).join('\n\n');
const MANY = `# Twenty results

One sentence that is long enough to go to the end of its line, and to begin another one.

${results(20)}`;
const FEW = `# Eight results\n\n${results(8)}`;
const DEEP = `# A page with a long card

<!-- @result #inside state=passed access=public -->
## Inside

${'- The rotor turns, the pump follows, and somebody writes it down again.\n'.repeat(60)}

<!-- @result #beside state=passed access=public -->
## Beside

A few words.`;
/** More words than a card has room for. */
const LONG = `# A page that says a lot

${'- The rotor turns, the pump follows, and somebody writes it down again.\n'.repeat(60)}
${results(20)}`;
const CODE = `# Code

<!-- @plain #turn -->
## Turn

\`\`\`cpp
Result Turn(const RotorDesc& desc, int times);
\`\`\`
\`\`\`python
def turn(desc: RotorDesc, times: int) -> Result
\`\`\`

<!-- @plain #stop -->
## Stop

\`\`\`python
def stop() -> Result
\`\`\`
\`\`\`cpp
Result Stop();
\`\`\`

<!-- @plain #values -->
## Values

| Name | Type | What it is |
| --- | --- | --- |
| \`timesPerMinute\` | \`std::unordered_map<Rotor,Speed>\` | How fast each rotor turns when nobody touches it |
| \`name\` | \`Name\` | Its name |`;
const TOLD = `# Told

<!-- @setting #needle least=6 best=9 most=12 unit=bar access=public -->
## Move the needle yourself

Drag the needle, or turn it by its round handle: the pressure in the cup changes at once, the one in the boiler does not. Then let it go.`;
/** Two red pictures, half a second each. */
const FILM = Buffer.from(
  'GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQJChYECGFOAZwEAAAAAAAHcEU2bdLpNu4tTq4QVSalmU6yBoU27i1OrhBZUrmtTrIHGTbuMU6uEElTDZ1OsggETTbuMU6uEHFO7a1OsggHG7AEAAAAAAABZAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmoCrXsYMPQkBNgIRMYXZmV0GETGF2ZkSJiECPQAAAAAAAFlSua8iuAQAAAAAAAD/XgQFzxYgAAAAAAAAAAZyBACK1nIN1bmSIgQCGhVZfVlA4g4EBI+ODhB3NZQDgkLCBELqBEJqBAlWwhFW5gQESVMNn0HNzzWPAi2PFiAAAAAAAAAABZ8iYRaOHRU5DT0RFUkSHi0xhdmMgbGlidnB4Z8ihRaOIRFVSQVRJT05Eh5MwMDowMDowMS4wMDAwMDAwMDAAH0O2ddnngQCjvYEAAIDwAgCdASoQABAAAEcIhYWIhYSIAgICdaoD+AP6Ag1NGAD+/W7z/+OZNzDE/45t//FhPA4oyP/xUQCjlYEB9ACxAQABEBAAGAAYWC/0AAgAABxTu2uRu4+zgQC3iveBAfGCAWjwgQM=',
  'base64',
);
const SHOT = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==',
  'base64',
);
/** All of it is black: 1280 x 720. */
const WIDE = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAABQAAAALQAQAAAADnBuD7AAAAh0lEQVR42u3BMQEAAADCoPVPbQlPoAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAB4GsTfAAGc95RKAAAAAElFTkSuQmCC',
  'base64',
);
const pictures = (name: string, length: number) =>
  `# ${name}s\n\n${Array.from({ length }, (_, i) => `## ${name} ${i}\n\n![A rotor](shot.png)`).join('\n\n')}`;
const ARROW = `export const render = (host, card) => {
  const link = host.appendChild(document.createElement('a'));
  link.href = '#' + card.cards[0].address;
  link.style.cssText = 'position:absolute; left:20%; top:20%; width:50%; height:50%';
};`;
/** A drawing that takes its time, and then says the step where the reader is. */
const SLOW = `export const render = async host => {
  await new Promise(done => setTimeout(done, 300));
  const light = matchMedia('(prefers-color-scheme: dark)').matches ? 'night' : 'day';
  return { show(address) { host.textContent = 'By ' + light + ', at ' + address; } };
};`;
const WITH_SLOW = `import { defineExtension, defineSite } from 'gigogne';
const slow = defineExtension({ drawings: { slow: { file: new URL('./slow.browser.js', import.meta.url) } } });
export default defineSite({ title: 'Rotor works', extensions: { slow } });`;
const WITH_ARROW = `import { defineExtension, defineSite } from 'gigogne';
const arrow = defineExtension({ drawings: { arrow: { file: new URL('./arrow.browser.js', import.meta.url) } } });
export default defineSite({ title: 'Rotor works', extensions: { arrow } });`;
let browser: Browser;
let site: string;
/** With one card on its first page. */
let alone: string;
/** With more kinds of readers than a bar has room for. */
let crowd: string;
/** With a picture on each card. */
let album: string;
/** With a film on a card. */
let cinema: string;
/** Its first page is a drawing. */
let planned: string;
/** With a drawing that takes its time, and more cards than anybody reads. */
let heavy: string;

before(async () => {
  const { folder } = new TestSite({});
  for (const part of ['gigogne.config.ts', 'docs', 'extensions', 'exports'])
    cpSync(`${EXAMPLE}/${part}`, `${folder}/${part}`, { recursive: true });
  writeFileSync(`${folder}/docs/odd.md`, page(ODD));
  writeFileSync(`${folder}/docs/long.md`, page(LONG));
  writeFileSync(`${folder}/docs/many.md`, page(MANY));
  writeFileSync(`${folder}/docs/few.md`, page(FEW));
  writeFileSync(`${folder}/docs/deep.md`, page(DEEP));
  writeFileSync(`${folder}/docs/code.md`, page(CODE));
  writeFileSync(`${folder}/docs/told.md`, page(TOLD));
  writeFileSync(`${folder}/arrow.browser.js`, ARROW);
  writeFileSync(
    `${folder}/signs.json`,
    JSON.stringify([{ id: 'List<int> 100%', title: 'A list', access: 'public' }]),
  );
  const config = readFileSync(`${folder}/gigogne.config.ts`, 'utf8');
  writeFileSync(
    `${folder}/gigogne.config.ts`,
    `import { defineExtension } from 'gigogne';
const arrow = defineExtension({ drawings: { arrow: { file: new URL('./arrow.browser.js', import.meta.url) } } });
${config.replace('extensions: {', 'extensions: { arrow, ')}`,
  );
  await writeSite(folder, await build(folder));
  site = pathToFileURL(`${folder}/out/public/index.html`).href;
  const other = new TestSite({
    'docs/pump.md': page('# The pump\n\nIt pushes.\n\n## Its rotor\n\nIt turns.'),
  });
  await writeSite(other.folder, await build(other.folder));
  alone = pathToFileURL(`${other.folder}/out/public/index.html`).href;
  const readers = ['client', 'editor', 'programmer', 'extension-author', 'tester', 'assistant', 'engineer'];
  const many = new TestSite({
    'gigogne.config.ts': `import { defineSite } from 'gigogne';
export default defineSite({ title: 'Rotor works', choices: { 'You are': ${JSON.stringify(readers)} } });`,
    'docs/index.md': page(
      `# Rotor works\n\n${readers.map(name => `<!-- @plain for=${name} -->\n## For the ${name}\n\nWords.`).join('\n\n')}`,
    ),
  });
  await writeSite(many.folder, await build(many.folder));
  crowd = pathToFileURL(`${many.folder}/out/public/index.html`).href;
  const pictured = new TestSite({
    'gigogne.config.ts': WITH_ARROW,
    'arrow.browser.js': ARROW,
    'docs/posters.md': page(pictures('Poster', 3)),
    'docs/views.md': page('# Views\n\n## View 0\n\n![The works](wide.png)\n\n## View 1\n\nWords.'),
    'docs/stamps.md': page(pictures('Stamp', 9), 'access: public\ndraw: arrow/arrow'),
  });
  writeFileSync(`${pictured.folder}/docs/shot.png`, SHOT);
  writeFileSync(`${pictured.folder}/docs/wide.png`, WIDE);
  await writeSite(pictured.folder, await build(pictured.folder));
  album = pathToFileURL(`${pictured.folder}/out/public/index.html`).href;
  const filmed = new TestSite({
    'docs/index.md': page(
      '# Films\n\n## Turn\n\nIt turns.\n\n![It turns](turn.webm)\n\n## Stop\n\nIt stops.',
    ),
  });
  writeFileSync(`${filmed.folder}/docs/turn.webm`, FILM);
  writeFileSync(`${filmed.folder}/docs/turn.png`, SHOT);
  await writeSite(filmed.folder, await build(filmed.folder));
  cinema = pathToFileURL(`${filmed.folder}/out/public/index.html`).href;
  const drawn = new TestSite({
    'docs/index.md': page(
      '# The plan\n\nAll of it.\n\n<!-- @lanes #steps -->\n| step | who | when |\n| --- | --- | --- |\n| Cut | saw | 1 |\n| Weld | arm | 2 |\n\n## Costs\n\nFew.',
    ),
  });
  await writeSite(drawn.folder, await build(drawn.folder));
  planned = pathToFileURL(`${drawn.folder}/out/public/index.html`).href;
  const faults = Array.from({ length: 1300 }, (_, i) => ({
    id: `F${i}`,
    title: `Fault ${i}`,
    access: 'public',
  }));
  const loaded = new TestSite({
    'gigogne.config.ts': WITH_SLOW,
    'slow.browser.js': SLOW,
    'faults.json': JSON.stringify(faults),
    'docs/faults.md': page(
      '# Faults\n\n<!-- @cards #all file=faults.json access=public -->\n[All](https://f.example)',
    ),
    'docs/turn.md': page(
      '# Turn\n\nIt turns.\n\n## First\n\nCut.\n\n## Then\n\nWeld.',
      'access: public\ndraw: slow/slow',
    ),
  });
  await writeSite(loaded.folder, await build(loaded.folder));
  heavy = pathToFileURL(`${loaded.folder}/out/public/index.html`).href;
  browser = await openBrowser();
});
after(() => browser.close());

/** A reader opens the map. Whatever they do, the page has no error, and it calls nobody. */
function read(
  name: string,
  act: (page: Page) => Promise<void>,
  options: BrowserContextOptions & { at?: string } = {},
) {
  test(name, async () => {
    const { at = '', ...more } = options;
    const context = await browser.newContext({ viewport: DESKTOP, ...more });
    context.setDefaultTimeout(5000);
    const page = await context.newPage();
    const wrong: string[] = [];
    page.on('pageerror', error => wrong.push(error.message));
    page.on('console', message => message.type() === 'error' && wrong.push(message.text()));
    page.on('request', request => {
      if (!/^(file|data|blob):/.test(request.url())) wrong.push(`it called ${request.url()}`);
    });
    try {
      await page.goto(site + at);
      await calm(page);
      await act(page);
      assert.deepEqual(wrong, []);
    } finally {
      await context.close();
    }
  });
}

const press = async (page: Page, key: string) => {
  await page.keyboard.press(key);
  await calm(page);
};
const middleOf = async (page: Page, title: string): Promise<[number, number]> => {
  const box = await page
    .locator('.card', { has: page.locator(`.head :text-is("${title}")`) })
    .last()
    .boundingBox();
  return [box!.x + box!.width / 2, box!.y + box!.height / 2];
};

// Three readers at a time.
describe('a reader', { concurrency: 3 }, () => {
  read('the search flies to the answer, and Enter stays there', async page => {
    await page.keyboard.press('Control+k');
    await page.keyboard.type('why is it bitter', { delay: 5 });
    await page.waitForTimeout(350);
    await calm(page);
    assert.equal(await here(page), 'machine/grinder', 'the map goes there while one types');
    assert.match(await page.locator('#hits li').first().innerText(), /^Answer.*\s+Why is my coffee bitter\?/);
    await press(page, 'Enter');
    assert.equal(await here(page), 'machine/grinder');
    assert.equal(await page.evaluate(() => location.hash), '#/machine/grinder');
    assert.ok(await page.locator('#results').isHidden());
  });

  read('Escape leaves the search, and the reader is where they were', async page => {
    await page.keyboard.press('/');
    await page.keyboard.type('whistle');
    await page.waitForTimeout(350);
    await calm(page);
    assert.notEqual(await here(page), '');
    await press(page, 'Escape');
    assert.equal(await here(page), '');
  });

  read('the wheel enters a card, and goes out of it', async page => {
    const [x, y] = await middleOf(page, 'How it works');
    await page.mouse.move(x, y);
    for (let i = 0; i < 40 && (await here(page)) !== 'machine'; ++i) {
      await page.mouse.wheel(0, -120);
      await page.waitForTimeout(30);
    }
    await calm(page);
    assert.equal(await here(page), 'machine');
    await page.waitForFunction(() => location.hash === '#/machine');
    for (let i = 0; i < 40 && (await here(page)) !== ''; ++i) {
      await page.mouse.wheel(0, 120);
      await page.waitForTimeout(30);
    }
    assert.equal(await here(page), '');
  });

  read(
    'on a flight the browser moves the map by itself, and what is drawn fills the screen',
    async page => {
      const flown = await page.evaluate(async () => {
        const [map, sheet] = ['map', 'sheet'].map(id => document.getElementById(id)!) as [
          HTMLElement,
          HTMLElement,
        ];
        /** At each image of the flight, what is not filled of the screen a little later: the page may be late. */
        const gaps: number[] = [];
        location.hash = '#/';
        while (map.dataset.here !== '' || map.dataset.moving === 'true') {
          await new Promise(requestAnimationFrame);
          const effect = sheet.getAnimations()[0]?.effect as KeyframeEffect | undefined;
          if (!effect) continue;
          const { progress, duration } = effect.getComputedTiming();
          const later = Math.min(1, progress! + 50 / Number(duration));
          const frame = effect.getKeyframes().findLast(({ computedOffset }) => computedOffset <= later)!;
          const { a: stretch, e: left, f: top } = new DOMMatrix(String(frame.transform));
          // The picture goes out of the screen by this share of it on each side.
          const gap = (start: number, size: number) =>
            Math.max(start - 0.3 * size * stretch, size - start - 1.3 * size * stretch);
          gaps.push(Math.max(gap(left, innerWidth), gap(top, innerHeight)));
        }
        return { gaps, left: sheet.getAnimations().length };
      });
      assert.ok(flown.gaps.length, 'the page moved the map at each image');
      assert.ok(Math.max(...flown.gaps) < 1, `a side of ${Math.max(...flown.gaps)} pixels is empty`);
      assert.equal(flown.left, 0);
    },
    { at: '#/machine/grinder' },
  );

  read('the wheel takes the map out of a flight', async page => {
    await page.evaluate(async () => {
      location.hash = '#/machine';
      for (let image = 0; image < 5; ++image) await new Promise(requestAnimationFrame);
    });
    await page.mouse.move(DESKTOP.width / 2, DESKTOP.height / 2);
    await page.mouse.wheel(0, 2400);
    await calm(page);
    assert.equal(await here(page), '');
    assert.equal(await page.evaluate(() => document.getElementById('sheet')!.getAnimations().length), 0);
  });

  read('a click enters, and the button of the browser goes back', async page => {
    await page.mouse.click(...(await middleOf(page, 'What we promise')));
    await calm(page);
    assert.equal(await here(page), 'promises');
    assert.equal(await page.title(), 'What we promise · The coffee machine');
    await page.goBack();
    await calm(page);
    assert.equal(await here(page), '');
  });

  read(
    'the keyboard goes everywhere',
    async page => {
      assert.equal(await here(page), 'machine');
      await press(page, 'ArrowRight');
      assert.equal(await here(page), 'promises');
      await press(page, 'ArrowLeft');
      await press(page, 'ArrowDown');
      assert.match((await here(page))!, /^machine[#/]/);
      await press(page, 'Escape');
      assert.equal(await here(page), 'machine');
      await press(page, 'Home');
      assert.equal(await here(page), '');
    },
    { at: '#/machine' },
  );

  read(
    'the path goes up',
    async page => {
      assert.equal(await page.locator('#path').textContent(), 'The coffee machine›How it works›The grinder');
      await page.locator('#path a').first().click();
      await calm(page);
      assert.equal(await here(page), '');
    },
    { at: '#/machine/grinder' },
  );

  read(
    'a choice hides what is for others, and is kept',
    async page => {
      const isThere = () => page.locator('.card:not(.away) .head', { hasText: 'Take it apart' }).count();
      assert.ok(await isThere());
      await page.getByRole('button', { name: 'Drinker' }).click();
      await calm(page);
      assert.equal(await isThere(), 0);
      await page.reload();
      await calm(page);
      assert.equal(await page.getByRole('button', { name: 'Drinker' }).getAttribute('aria-pressed'), 'true');
      assert.equal(await isThere(), 0);
    },
    { at: '#/machine/grinder' },
  );

  for (const screen of [PHONE, { viewport: DESKTOP }])
    read(
      `at ${screen.viewport.width}, many kinds of readers are a menu, and nothing of the bar covers the rest`,
      async page => {
        await page.goto(crowd);
        await calm(page);
        const boxes = await page.evaluate(() =>
          ['#path', '#find', '#choices'].map(part =>
            document.querySelector(part)!.getBoundingClientRect().toJSON(),
          ),
        );
        for (const [i, a] of boxes.entries()) {
          assert.ok(a.left >= 0 && a.right <= screen.viewport.width && a.width > 60, JSON.stringify(a));
          for (const b of boxes.slice(i + 1))
            assert.ok(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top);
        }
        const isInside = await page.evaluate(() => {
          const box = document.querySelector('#choices')!;
          return box.scrollWidth <= box.clientWidth;
        });
        assert.ok(isInside);

        const menu = page.getByRole('combobox', { name: 'You are' });
        const titles = async () => [
          ...new Set(
            await page.locator('.card:not(.away) .head h2', { hasText: 'For the' }).allTextContents(),
          ),
        ];
        assert.equal((await titles()).length, 7, (await titles()).join());
        await menu.selectOption('tester');
        await calm(page);
        assert.deepEqual(await titles(), ['For the tester']);
        await page.reload();
        await calm(page);
        assert.equal(await menu.inputValue(), 'tester');
        await menu.selectOption('');
        await calm(page);
        assert.equal((await titles()).length, 7, (await titles()).join());
      },
      screen,
    );

  for (const reducedMotion of ['reduce', 'no-preference'] as const)
    read(
      `a link opens the card at the end of a long one, also when the screen changes on the way (${reducedMotion})`,
      async page => {
        assert.equal(await here(page), 'long#r15');
        await page.goto('about:blank');
        await page.goto(`${site}#/long#r15`);
        await page.setViewportSize({ width: 390, height: 780 });
        await page.waitForTimeout(300);
        await calm(page);
        assert.equal(await here(page), 'long#r15');
        // The reader stays there, whatever the screen does.
        await page.setViewportSize({ width: 390, height: 844 });
        await page.waitForTimeout(300);
        await calm(page);
        assert.equal(await here(page), 'long#r15');
      },
      { ...PHONE, at: '#/long#r15', reducedMotion },
    );

  read(
    'a link to a card that is for others shows it all the same',
    async page => {
      await page.getByRole('button', { name: 'Drinker' }).click();
      await page.goto(`${site}#/machine/grinder#take-it-apart`);
      await calm(page);
      assert.equal(await here(page), 'machine/grinder#take-it-apart');
    },
    { at: '#/machine/grinder' },
  );

  read(
    'a drawing answers the hand',
    async page => {
      const slider = page.locator('.near input[type=range]');
      await slider.fill('12');
      assert.match(await page.locator('.near:has(input)').innerText(), /12/);
    },
    { at: '#/machine#the-pressure' },
  );

  for (const screen of [PHONE, { viewport: DESKTOP }])
    read(
      `at ${screen.viewport.width}, the words that one saw from far take no finger from near`,
      async page => {
        const taken = await page.locator('.card.here > .cover .lead').evaluate(lead => {
          const { x, y, width, height } = lead.getBoundingClientRect();
          const shares = [0.1, 0.3, 0.5, 0.7, 0.9];
          const points = shares.flatMap(h => shares.map(v => [x + h * width, y + v * height]));
          return points.filter(([left, top]) => lead.contains(document.elementFromPoint(left!, top!)));
        });
        assert.deepEqual(taken, []);
      },
      { ...screen, at: '#/told#needle' },
    );

  read(
    'on a phone, a finger moves the map and a tap enters',
    async page => {
      const size = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
      assert.equal(size[0], size[1], 'nothing is wider than the screen');
      await page.touchscreen.tap(...(await middleOf(page, 'What we promise')));
      await calm(page);
      assert.equal(await here(page), 'promises');
    },
    { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
  );

  read('the cards that one may enter are written before one enters', async page => {
    const words = () =>
      page.evaluate(() =>
        ['How it works', 'What we promise'].map(title => {
          const cards = [...document.querySelectorAll('.card')];
          const card = cards.find(c => c.querySelector('.cover h2')?.textContent === title);
          return card?.querySelector('.head:not(.cover) h2')?.textContent;
        }),
      );
    await page.waitForTimeout(600);
    assert.deepEqual(await words(), ['How it works', 'What we promise']);
  });

  read('on the way into a card, its title stays there and becomes no smaller', async page => {
    await page.waitForTimeout(600);
    await page.evaluate(() => {
      const cards = [...document.querySelectorAll('.card')];
      const card = cards.find(c => c.querySelector('.cover h2')?.textContent === 'How it works')!;
      const seen: { ink: number; size: number }[] = [];
      Object.assign(window, { seen });
      const look = () => {
        // One lies over the other: what is seen of the first is what the second lets through.
        const [cover, head] = ['.cover', '.head:not(.cover)'].map(part => card.querySelector(part)!);
        const [a, b] = [cover!, head!].map(part => Number(getComputedStyle(part).opacity));
        const top = b! > 0.5 ? head! : cover!;
        const size =
          new DOMMatrix(getComputedStyle(card).transform).a *
          new DOMMatrix(getComputedStyle(top).transform).a;
        seen.push({ ink: 1 - (1 - a!) * (1 - b!), size });
        requestAnimationFrame(look);
      };
      look();
    });
    await page.mouse.click(...(await middleOf(page, 'How it works')));
    await page.waitForTimeout(150);
    await calm(page);
    assert.equal(await here(page), 'machine');
    const seen = await page.evaluate(
      () => (window as unknown as { seen: { ink: number; size: number }[] }).seen,
    );
    assert.ok(seen.length > 10, `${seen.length} images`);
    assert.ok(Math.min(...seen.map(({ ink }) => ink)) > 0.7, 'the title goes away');
    let biggest = 0;
    for (const { size } of seen) {
      assert.ok(size > biggest * 0.93, `the title goes from ${biggest} to ${size}`);
      biggest = Math.max(biggest, size);
    }
  });

  read(
    'on the way to a card, most images only move what is drawn, and none makes the card jump',
    async page => {
      const button = await middleOf(page, 'How it works');
      await page.evaluate(() => {
        const images: { cards: string; width: number; left: number }[] = [];
        Object.assign(window, { images });
        const all = [...document.querySelectorAll<HTMLElement>('.card')];
        const card = all.find(one => one.querySelector('h2')?.textContent === 'How it works')!;
        const look = () => {
          const { width, left } = card.getBoundingClientRect();
          images.push({ cards: all.map(one => one.style.transform).join(), width, left });
          requestAnimationFrame(look);
        };
        look();
      });
      await page.mouse.click(...button);
      await page.waitForTimeout(150);
      await calm(page);
      assert.equal(await here(page), 'machine');
      const images = await page.evaluate(
        () => (window as unknown as { images: { cards: string; width: number; left: number }[] }).images,
      );
      const moved = images.filter((image, i) => i && Math.abs(image.width - images[i - 1]!.width) > 0.5);
      assert.ok(moved.length > 10, `${moved.length} images`);
      const drawn = new Set(moved.map(({ cards }) => cards)).size;
      assert.ok(
        drawn < moved.length / 2,
        `${moved.length} images, and the cards are drawn for ${drawn} of them`,
      );
      // Drawn again or only moved, the card is where the eye sees it.
      const steps = moved.slice(1).map(({ width }, i) => width / moved[i]!.width);
      assert.ok(Math.min(...steps) > 0.9 && Math.max(...steps) < 1.9, `it grows by ${steps}`);
    },
  );

  read('who goes at once to a card finds the words of those in it', async page => {
    await page.reload();
    const empty = await page.evaluate(async () => {
      location.hash = '#/machine';
      const map = document.getElementById('map')!;
      while (map.dataset.here !== 'machine') await new Promise(requestAnimationFrame);
      const inside = [...document.querySelectorAll<HTMLElement>('.card:not(.away)')].filter(card => {
        const { width, left, top } = card.getBoundingClientRect();
        const isSeen = left >= 0 && left < innerWidth && top >= 0 && top < innerHeight;
        return isSeen && width > 90 && width < innerWidth / 2;
      });
      return inside.length ? inside.filter(card => !card.querySelector('.cover h2')).length : -1;
    });
    assert.equal(empty, 0);
  });

  read(
    'a phone keeps few pictures of the map, at rest and on the way',
    async page => {
      const browser = await page.context().newCDPSession(page);
      let most = 0;
      browser.on('LayerTree.layerTreeDidChange', ({ layers }) => {
        const drawn = layers?.filter(layer => layer.drawsContent) ?? [];
        most = Math.max(
          most,
          drawn.reduce((sum, { width, height, transform }) => {
            // A card that is a picture of its own has the size it was written in, and is kept no bigger than it is seen.
            const scale = Math.min(1, transform?.[0] ?? 1);
            return sum + width * height * scale ** 2;
          }, 0),
        );
      });
      await browser.send('DOM.enable');
      await browser.send('LayerTree.enable');
      await page.waitForTimeout(400);
      await page.touchscreen.tap(...(await middleOf(page, 'How it works')));
      await calm(page);
      assert.equal(await here(page), 'machine');
      await page.waitForTimeout(400);
      const screens = most / (390 * 844);
      assert.ok(screens > 0 && screens < 8, `the pictures would cover the screen ${screens} times`);
    },
    { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
  );

  read(
    'a finger leaves no colour on a card, and pushes none',
    async page => {
      const cards = () =>
        page.evaluate(() =>
          [...document.querySelectorAll('.card.top')]
            .filter(card => !card.classList.contains('away'))
            .map(card => ({
              colour: getComputedStyle(card).getPropertyValue('-webkit-tap-highlight-color'),
              x: card.getBoundingClientRect().x,
              y: card.getBoundingClientRect().y,
            })),
        );
      const pushed = async (pointerType: string) => {
        const before = await cards();
        await page.evaluate(
          ([type, x, y]) => {
            dispatchEvent(new PointerEvent('pointermove', { pointerType: type, clientX: x, clientY: y }));
          },
          [pointerType, before[0]!.x + 10, before[0]!.y + 40] as const,
        );
        await page.waitForTimeout(1200);
        const after = await cards();
        return Math.max(...after.map(({ x }, i) => Math.abs(x - before[i]!.x)));
      };
      for (const { colour } of await cards()) assert.equal(colour, 'rgba(0, 0, 0, 0)');
      const [finger, mouse] = [await pushed('touch'), await pushed('mouse')];
      assert.ok(finger === 0 && mouse > 2, `a finger: ${finger} pixels, the mouse: ${mouse}`);
    },
    { hasTouch: true },
  );

  read('a card comes towards the mouse, and nothing moves while the mouse rests', async page => {
    const places = () =>
      page.evaluate(() =>
        [...document.querySelectorAll('.card.top')].map(card => {
          const { x, y, width, height } = card.getBoundingClientRect();
          return { x, y, width, height };
        }),
      );
    // Images are counted, not time: a slow machine draws few of them.
    const images = (count: number) =>
      page.evaluate(
        most =>
          new Promise<number>(done => {
            const seen = new Set<string>();
            let left = most;
            const look = () => {
              const cards = [...document.querySelectorAll('.card')] as HTMLElement[];
              seen.add(cards.map(card => card.style.transform).join(' '));
              if (--left) requestAnimationFrame(look);
              else done(seen.size);
            };
            look();
          }),
        count,
      );
    assert.equal(await images(60), 1, 'without a mouse');
    const before = await places();
    const first = before[0]!;
    await page.mouse.move(first.x + first.width * 0.1, first.y + first.height * 0.5);
    await page.waitForTimeout(1500);
    assert.equal(await images(60), 1, 'with a mouse at rest');
    const after = await places();
    const moves = after.map(({ x }, i) => x - before[i]!.x);
    assert.ok(moves[0]! < -2 && moves[0]! > -9, `it comes towards the mouse: ${moves[0]} pixels`);
    assert.equal(moves.filter(Boolean).length, 1, `the others stay: ${moves}`);
    await page.mouse.move(2, 2);
    await page.waitForTimeout(1500);
    assert.deepEqual(await places(), before, 'and it goes back');
  });

  read(
    'who wants no movement gets none',
    async page => {
      await page.evaluate(() => {
        const places = new Set<string>();
        Object.assign(window, { places });
        const look = () => {
          const kids = [...document.querySelectorAll('.card')].filter(card =>
            ['How it works', 'What we promise'].includes(card.querySelector('h2')?.textContent ?? ''),
          );
          places.add(kids.map(card => (card as HTMLElement).style.transform).join(' '));
          requestAnimationFrame(look);
        };
        look();
      });
      await page.keyboard.press('Home');
      await calm(page);
      assert.equal(await here(page), '');
      const places = await page.evaluate(() => [...(window as unknown as { places: Set<string> }).places]);
      assert.equal(places.length, 2, 'there, then here, and nowhere between them');
    },
    { at: '#/machine/grinder', reducedMotion: 'reduce' },
  );

  read('Tab goes from card to card, and each says its title', async page => {
    const names: string[] = [];
    for (let i = 0; i < 14; ++i) {
      await page.keyboard.press('Tab');
      names.push(
        await page.evaluate(
          () => document.activeElement?.ariaLabel ?? document.activeElement?.textContent ?? '',
        ),
      );
    }
    assert.ok(
      names.some(name => name.includes('How it works')),
      names.join(' | '),
    );
    assert.ok(
      names.some(name => name.includes('What we promise')),
      names.join(' | '),
    );
  });

  read(
    'two things at once do not hide each other, and one without a moment lasts from the first to the last',
    async page => {
      const links = page.locator('.near a[href^="#odd#plan"]');
      await links.first().waitFor({ state: 'attached' });
      const boxes = await links.evaluateAll(all => all.map(link => link.getBoundingClientRect().toJSON()));
      const [cut, weld, paint, watch] = boxes;
      assert.equal(boxes.length, 4);
      for (const { width, height } of boxes) assert.ok(width > 20 && height > 8, `${width} x ${height}`);
      assert.ok(weld!.bottom <= paint!.top, 'the welding hides the painting');
      assert.ok(Math.abs(watch!.left - cut!.left) < 1 && Math.abs(watch!.right - paint!.right) < 1);
    },
    { at: '#/odd' },
  );

  read('a drawing may be the first page', async page => {
    await page.goto(planned);
    await calm(page);
    const links = page.locator('.near a[href^="##steps"]');
    const boxes = await links.evaluateAll(all => all.map(link => link.getBoundingClientRect().toJSON()));
    assert.equal(boxes.length, 2);
    for (const { width, height } of boxes) assert.ok(width > 20 && height > 8, `${width} x ${height}`);
    assert.ok(await page.locator('.cover h2', { hasText: 'Costs' }).isVisible());
  });

  read('a drawing that takes its time, made again for the night, is still at the same step', async page => {
    const says = (words: string) => page.locator('.near', { hasText: words }).waitFor({ state: 'attached' });
    await page.goto(`${heavy}#/turn`);
    await says('By day');
    await page.evaluate(() => {
      location.hash = '#/turn#then';
    });
    await says('By day, at turn#then');
    await page.emulateMedia({ colorScheme: 'dark' });
    await says('By night, at turn#then');
  });

  read('outside the company too, one sees when the cards of a source were read', async page => {
    await page.goto(`${heavy}#/faults#all`);
    await calm(page);
    const day = page.locator('.card.here > .body .brought');
    assert.ok(await day.isVisible());
    assert.match(await day.innerText(), /^read on \w+ \d+, \d{4}$/);
  });

  read('from one place, the map makes no more cards ahead than a reader may want', async page => {
    await page.goto(`${heavy}#/faults#all`);
    const made = () => page.locator('.card').count();
    await page.waitForFunction(() => document.querySelectorAll('.card').length >= 900, null, {
      timeout: 30_000,
    });
    await page.waitForTimeout(1500);
    assert.ok((await made()) < 1000, `${await made()} cards`);
  });

  read('at rest the map writes nothing, and it wakes for the mouse', async page => {
    /** How many images in a row wrote nothing, out of so many. */
    const stillImages = (most: number) =>
      page.evaluate(
        count =>
          new Promise<number>(done => {
            let [left, still] = [count, 0];
            const watch = new MutationObserver(() => {
              still = -1;
            });
            watch.observe(document.documentElement, { attributes: true, childList: true, subtree: true });
            const look = () => {
              ++still;
              if (--left) requestAnimationFrame(look);
              else done(still);
            };
            requestAnimationFrame(look);
          }),
        most,
      );
    const rests = async () => {
      for (let tries = 0; tries < 20; ++tries) if ((await stillImages(30)) >= 20) return true;
      return false;
    };
    assert.ok(await rests(), 'it never rests');
    const card = (await page.locator('.card.top').first().boundingBox())!;
    await page.mouse.move(card.x + 20, card.y + card.height / 2);
    assert.ok((await stillImages(4)) < 4, 'it did not wake');
    assert.ok(await rests(), 'it never rests under a mouse');
  });

  read(
    'a card whose address has odd signs is laid on its drawing',
    async page => {
      const link = (await page.locator('.near a').first().boundingBox())!;
      const [x, y] = await middleOf(page, 'A list');
      assert.ok(x > link.x && x < link.x + link.width && y > link.y && y < link.y + link.height);
    },
    { at: '#/odd#signs' },
  );

  for (const [name, isSeen] of [
    ['Poster', true],
    ['Stamp', false],
  ] as const)
    read(
      `the picture of a card is ${isSeen ? 'seen from far' : 'not painted under the title of a card that is too small'}`,
      async page => {
        await page.goto(`${album}#/${name.toLowerCase()}s`);
        await calm(page);
        const seen = await page
          .locator('.card', { has: page.locator('.cover h2', { hasText: `${name} 2` }) })
          .locator('.far')
          .evaluateAll(all => all.map(far => getComputedStyle(far).opacity));
        assert.deepEqual(seen, [isSeen ? '1' : '0']);
      },
    );

  read('a big picture is a small copy from far, as wide as itself, and itself from near', async page => {
    await page.goto(`${album}#/views`);
    const copy = page
      .locator('.card', { has: page.locator('.cover h2', { hasText: 'View 0' }) })
      .last()
      .locator('.far canvas');
    await copy.waitFor();
    assert.equal(await copy.getAttribute('aria-label'), 'The works');
    const [pixels, width, height, room] = await copy.evaluate((canvas: HTMLCanvasElement) => {
      const { width, height } = canvas.getBoundingClientRect();
      return [canvas.width, width, height, canvas.parentElement!.getBoundingClientRect().width] as const;
    });
    assert.equal(pixels, 640);
    assert.ok(Math.abs(width / height - 16 / 9) < 0.02, `it is ${width} x ${height}`);
    assert.ok(width > 0.9 * room, `it takes ${width} of ${room}`);
    await page.goto(`${album}#/views#view-0`);
    await calm(page);
    assert.ok(await page.locator('.near img').isVisible());
  });

  read('a card that comes back on the screen is not laid out again', async page => {
    await page.goto(`${heavy}#/turn`);
    // At rest all the cards are made, a few for each image: until no more of them come.
    await page.waitForFunction(
      () => {
        const made = [...document.querySelectorAll('.cover')].filter(cover => cover.firstChild).length;
        const before = document.body.dataset.made;
        document.body.dataset.made = `${made}`;
        return made > 100 && before === `${made}`;
      },
      null,
      { polling: 600, timeout: 20_000 },
    );
    await browser.startTracing(page, {
      categories: ['disabled-by-default-devtools.timeline.invalidationTracking', 'devtools.timeline'],
    });
    await page.evaluate(() => {
      location.hash = '#/faults';
    });
    await calm(page);
    const { traceEvents } = JSON.parse((await browser.stopTracing()).toString()) as {
      traceEvents: {
        name: string;
        args: { data?: { frame?: string; reason?: string; nodeName?: string } };
      }[];
    };
    // The trace is of the whole browser, and the other tests have their pages in it.
    const client = await page.context().newCDPSession(page);
    const { frameTree } = await client.send('Page.getFrameTree');
    const reasons = traceEvents.filter(
      ({ name, args }) => name === 'LayoutInvalidationTracking' && args.data?.frame === frameTree.frame.id,
    );
    assert.ok(reasons.length, 'the browser says what it lays out');
    const cards = reasons.filter(
      ({ args: { data } }) => data?.reason === 'Added to layout' && data.nodeName?.includes("class='card"),
    );
    assert.equal(cards.length, 0);
  });

  read(
    'a long text stays on its paper',
    async page => {
      const [card, body] = await page
        .locator('.card.here')
        .evaluate(here =>
          [here, here.querySelector('.body')!].map(part => part.getBoundingClientRect().bottom),
        );
      assert.ok(body! <= card!, `the words end at ${body}, and the card at ${card}`);
    },
    { at: '#/long' },
  );

  read(
    'a sentence stays beside the cards, and does not go under them',
    async page => {
      const right = await page
        .locator('.card.here .head:not(.cover) .lead')
        .evaluate(lead => lead.getBoundingClientRect().right);
      const lefts = await page
        .locator('.card:not(.away):not(.here)', { hasText: 'Recommenced' })
        .evaluateAll(cards => cards.map(card => card.getBoundingClientRect().left));
      assert.ok(lefts.length > 6);
      assert.ok(right <= Math.min(...lefts), `the sentence ends at ${right}`);
    },
    { at: '#/many' },
  );

  read(
    'the state of a card is seen from far, and no word of its title is cut',
    async page => {
      const seen = await page
        .locator('.card:not(.away):not(.here)', {
          has: page.locator('.cover h2', { hasText: 'Recommenced' }),
        })
        .evaluateAll(cards =>
          cards.map(card => {
            const sign = card.querySelector('.from-far')!;
            const word = document.createRange();
            const title = card.querySelector('h2')!.firstChild!;
            word.setStart(title, 0);
            word.setEnd(title, 'Recommenced'.length);
            return {
              isAlert: sign.matches('.alert'),
              isSeen: Number(getComputedStyle(sign).opacity) > 0.9 && sign.getBoundingClientRect().width > 3,
              lines: word.getClientRects().length,
            };
          }),
        );
      assert.equal(seen.length, 8);
      assert.deepEqual(
        seen.map(({ isAlert }) => isAlert),
        Array.from({ length: 8 }, (_, i) => !i),
      );
      for (const { isSeen, lines } of seen) assert.deepEqual([isSeen, lines], [true, 1]);
      await page.goto(`${site}#/long#r0`);
      await calm(page);
      const [sign, tag] = await page
        .locator('.card.here')
        .evaluate(near =>
          ['.cover', '.head:not(.cover)'].map(q => Number(getComputedStyle(near.querySelector(q)!).opacity)),
        );
      assert.ok(
        sign! < 0.05 && tag! > 0.95,
        `seen from near, the sign is at ${sign} and its words at ${tag}`,
      );
    },
    { at: '#/few', viewport: { width: 770, height: 600 } },
  );

  for (const [screen, options] of [
    ['a phone', PHONE],
    ['a phone with little height', { ...PHONE, viewport: { width: 393, height: 486 } }],
    ['a big screen', {}],
  ] as const) {
    read(
      `a card that says much is a page to turn on ${screen}, and its letters can be read`,
      async page => {
        const sizes = await page.locator('.card.here').evaluate(card => {
          const scale = new DOMMatrix(getComputedStyle(card).transform).a;
          return [...card.querySelectorAll('.body li, .rows b, .rows span')].map(
            words => Number.parseFloat(getComputedStyle(words).fontSize) * scale,
          );
        });
        assert.ok(sizes.length > 60 && Math.min(...sizes) > 12, `letters of ${Math.min(...sizes)} pixels`);

        const edges = () =>
          page.locator('.card.here').evaluate(card => {
            const { top, bottom } = card.getBoundingClientRect();
            return { top, bottom };
          });
        const start = await edges();
        assert.ok(start.top > 0 && start.bottom > innerHeightOf(page) * 1.5, JSON.stringify(start));
        for (let i = 0; i < 40; ++i) await page.keyboard.press('PageDown');
        await calm(page);
        const end = await edges();
        assert.equal(await here(page), 'long');
        assert.ok(
          end.bottom < innerHeightOf(page) && end.bottom > innerHeightOf(page) * 0.8,
          JSON.stringify(end),
        );
      },
      { at: '#/long', ...options },
    );
  }

  read(
    'the wheel turns a page, and zooms again at its end',
    async page => {
      const scale = () =>
        page.locator('.card.here').evaluate(card => new DOMMatrix(getComputedStyle(card).transform).a);
      // Each gesture at once: on a slow machine, a pause between two turns would make two gestures of one.
      const wheel = (turns: number) =>
        page.evaluate(count => {
          const at = { clientX: 640, clientY: 400, deltaY: 240, bubbles: true, cancelable: true };
          const card = document.elementFromPoint(at.clientX, at.clientY)!;
          for (let i = 0; i < count; ++i) card.dispatchEvent(new WheelEvent('wheel', at));
        }, turns);
      const before = await scale();
      await wheel(60);
      await calm(page);
      assert.equal(await here(page), 'long');
      assert.equal(await scale(), before);
      await page.waitForTimeout(300);
      await wheel(12);
      await calm(page);
      assert.equal(await here(page), '');
    },
    { at: '#/long' },
  );

  read(
    'a finger turns a page, which goes on when it lets go',
    async page => {
      const top = () => page.locator('.card.here').evaluate(card => card.getBoundingClientRect().top);
      const fingers = await page.context().newCDPSession(page);
      const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', y?: number) =>
        fingers.send('Input.dispatchTouchEvent', { type, touchPoints: y ? [{ x: 200, y }] : [] });
      const before = await top();
      await touch('touchStart', 700);
      for (let y = 680; y >= 300; y -= 20) await touch('touchMove', y);
      await touch('touchEnd');
      const then = await top();
      await calm(page);
      assert.equal(await here(page), 'long');
      assert.ok(before - then > 300, `the finger moved it by ${before - then}`);
      assert.ok(then - (await top()) > 20, 'it stopped at once');
    },
    { at: '#/long', ...PHONE },
  );

  read(
    'many cards are a list: each has its title beside it, and one enters by it',
    async page => {
      const rows = await page.locator('.card.here > .rows a').evaluateAll(all =>
        all.map(row => {
          const { top, bottom } = row.getBoundingClientRect();
          return { top, bottom, words: row.textContent };
        }),
      );
      assert.equal(rows.length, 20);
      for (const [i, { top, words }] of rows.entries()) {
        assert.ok(words.includes(`last year (${i})`) && words.includes(i ? 'Passed' : 'Failed'), words);
        if (i) assert.ok(top >= rows[i - 1]!.bottom, `${words} lies on the one before`);
      }
      await page.locator('.card.here > .rows a').nth(2).tap();
      await calm(page);
      assert.equal(await here(page), 'many#r2');
    },
    { at: '#/many', ...PHONE },
  );

  read(
    'nothing goes over the end of a card, seen from far or beside a long one',
    async page => {
      // From the first image on.
      await page.addInitScript(() => {
        const over: string[] = [];
        Object.assign(window, { over });
        const look = () => {
          for (const card of document.querySelectorAll<HTMLElement>('.card')) {
            if (card.classList.contains('away')) continue;
            const end = card.getBoundingClientRect().bottom + 1;
            for (const row of card.querySelectorAll('.rows a:not([hidden])'))
              if (row.getBoundingClientRect().bottom > end) over.push(`${row.textContent}`);
          }
          requestAnimationFrame(look);
        };
        look();
      });
      await page.reload();
      await calm(page);
      for (const address of ['', 'many', '', 'long', 'long#r3']) {
        await page.evaluate(to => {
          location.hash = `#/${to}`;
        }, address);
        await calm(page);
        await page.waitForTimeout(200);
      }
      assert.deepEqual(await page.evaluate(() => (window as unknown as { over: string[] }).over), []);
    },
    PHONE,
  );

  read(
    'a long card in a card that is short has paper around it to its end',
    async page => {
      for (let i = 0; i < 12; ++i) await press(page, 'PageDown');
      assert.equal(await here(page), 'deep#inside');
      const [card, around] = await page.evaluate(() => {
        const here = document.querySelector('.card.here')!.getBoundingClientRect();
        const all = [...document.querySelectorAll<HTMLElement>('.card:not(.here, .root)')];
        const under = all.filter(
          other => !other.classList.contains('away') && Number(other.style.opacity) > 0.02,
        );
        return [here.bottom, Math.max(...under.map(other => other.getBoundingClientRect().bottom))];
      });
      assert.ok(around! > card!, `the card ends at ${card}, and the one around it at ${around}`);
    },
    { at: '#/deep#inside', ...PHONE },
  );

  for (const [where, options] of [
    ['a computer', {}],
    ['a phone', PHONE],
  ] as const)
    read(
      `on ${where}, the language that one chooses is the one of all the code, and stays`,
      async page => {
        const seen = () =>
          page.evaluate(() =>
            [...document.querySelectorAll<HTMLElement>('.either pre')].flatMap(code =>
              code.offsetWidth ? (code.textContent ?? '') : [],
            ),
          );
        await page.locator('.either button:visible', { hasText: 'Python' }).first().click();
        await calm(page);
        assert.ok((await seen()).some(code => code.startsWith('def turn')));
        assert.ok(!(await seen()).some(code => code.startsWith('Result Turn')));
        assert.equal(await here(page), 'code#turn');
        await page.goto(`${site}#/code#stop`);
        await page.reload();
        await calm(page);
        assert.ok((await seen()).some(code => code.startsWith('def stop')));
        assert.ok(!(await seen()).some(code => code.startsWith('Result Stop')));
      },
      { at: '#/code#turn', ...options },
    );

  read(
    'on a phone, the button to copy hides no code, and a wide table goes under itself',
    async page => {
      const hidden = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('.code')].flatMap(code => {
          const button = code.querySelector('.copy')!.getBoundingClientRect();
          const words = document.createRange();
          words.selectNodeContents(code.querySelector('code')!);
          const texts = [...code.querySelectorAll('code, code i')].flatMap(({ childNodes }) =>
            [...childNodes].filter(({ nodeType }) => nodeType === Node.TEXT_NODE),
          );
          const boxes = texts.flatMap(text => {
            words.selectNodeContents(text);
            return [...words.getClientRects()];
          });
          const under = boxes.filter(
            box =>
              box.width && box.right > button.left + 1 && box.top < button.bottom && box.bottom > button.top,
          );
          return under.length ? [code.textContent] : [];
        }),
      );
      assert.deepEqual(hidden, []);
      await page.goto(`${site}#/code#values`);
      await calm(page);
      const [table, body] = await page.evaluate(() => {
        const wide = [...document.querySelectorAll<HTMLElement>('.body table')].find(t => t.offsetWidth)!;
        return [wide.scrollWidth, wide.parentElement!.clientWidth];
      });
      assert.ok(table! <= body! + 1, `${table} in ${body}`);
    },
    { at: '#/code#turn', ...PHONE },
  );

  for (const [where, options] of [
    ['a computer', {}],
    ['a phone', PHONE],
    ['a small phone', { ...PHONE, viewport: { width: 360, height: 676 } }],
  ] as const)
    read(
      `on ${where}, a map at rest shows its words whole, in their card, at any zoom`,
      async page => {
        const wrong = () =>
          page.evaluate(() =>
            [...document.querySelectorAll<HTMLElement>('.card')].flatMap(card => {
              const room = card.getBoundingClientRect();
              const title = card.querySelector('.head:not(.cover) h2')?.textContent;
              if (!room.width || !title) return [];
              // Around a card that one is in, the words go away with the zoom.
              if (room.width > innerWidth) return [];
              const shown = [...card.querySelectorAll<HTMLElement>('.lead')].map(lead => ({
                share:
                  Number(getComputedStyle(lead).opacity) *
                  Number(getComputedStyle(lead.parentElement!).opacity),
                box: lead.getBoundingClientRect(),
              }));
              const isHalf = shown.some(({ share }) => share > 0 && share < 1);
              const isTwice = shown.filter(({ share }) => share > 0).length > 1;
              const isOut = shown.some(
                ({ share, box }) => share > 0 && (box.left < room.left - 1 || box.right > room.right + 1),
              );
              return isHalf || isTwice || isOut ? [{ title, isHalf, isTwice, isOut }] : [];
            }),
          );
        /** One goes to the card in small steps. Returns which share of the screen it takes. */
        const nearer = () =>
          page.evaluate(() => {
            const cards = [...document.querySelectorAll<HTMLElement>('.card')];
            const card = cards.find(c => c.querySelector('h2')?.textContent === 'How it works')!;
            const { left, top, width } = card.getBoundingClientRect();
            const at = { clientX: left + width / 2, clientY: top + width / 4 };
            const more = { deltaY: -18, ctrlKey: true, bubbles: true, cancelable: true };
            document.getElementById('map')!.dispatchEvent(new WheelEvent('wheel', { ...at, ...more }));
            return width / innerWidth;
          });
        const shares: number[] = [];
        // On a small screen it is too small for words: they are written once the map has been at rest for a moment.
        await page.locator('.cover h2', { hasText: 'How it works' }).first().waitFor({ state: 'attached' });
        for (let share = 0; share < 0.8 && shares.length < 24; shares.push(share)) {
          assert.deepEqual(await wrong(), [], `when the card takes ${share} of the screen`);
          share = await nearer();
          await calm(page);
        }
        assert.ok(shares.at(-1)! > 0.8 && shares.length > 5, `it went by ${shares}`);
      },
      options,
    );

  for (const [width, height] of [
    [360, 676],
    [390, 844],
    [768, 1024],
  ] as const)
    read(
      `on a screen of ${width} by ${height}, one enters a card that is alone, and comes back`,
      async page => {
        await page.goto(alone);
        await calm(page);
        assert.equal(await here(page), '');
        await page.touchscreen.tap(...(await middleOf(page, 'The pump')));
        await calm(page);
        assert.equal(await here(page), 'pump');
        const size = await page
          .locator('.card.here')
          .evaluate(card => card.getBoundingClientRect().width / innerWidth);
        assert.ok(size > (width < 760 ? 0.9 : 0.6), `it takes ${size} of the screen`);
        await press(page, 'Escape');
        assert.equal(await here(page), '');
      },
      { ...PHONE, viewport: { width, height } },
    );
});

/** The films that play now. */
const playing = (page: Page) =>
  page.evaluate(() => [...document.querySelectorAll('video')].filter(film => !film.paused).length);

read('a film plays where the reader is, and a click stops it', async page => {
  await page.goto(cinema);
  await calm(page);
  assert.equal(await playing(page), 0);
  assert.match((await page.locator('.far video').first().getAttribute('poster')) ?? '', /^files\/\w+\.png$/);
  await page.goto(`${cinema}#/#turn`);
  await calm(page);
  // It starts once it is read, which may be after the map is calm.
  await page.waitForFunction(() => [...document.querySelectorAll('video')].some(film => !film.paused));
  assert.equal(await playing(page), 1);
  const film = page.locator('.near video');
  const box = (await film.boundingBox())!;
  const middle: [number, number] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.click(...middle);
  assert.equal(await playing(page), 0);
  await page.mouse.click(...middle);
  assert.equal(await playing(page), 1);
  await page.goto(`${cinema}#/#stop`);
  await calm(page);
  assert.equal(await playing(page), 0);
});

read('a film is there again when one comes back to it', async page => {
  await page.goto(`${cinema}#/#turn`);
  await calm(page);
  const seen = () => page.locator('.card.here .near').evaluate(near => getComputedStyle(near).opacity);
  assert.equal(await seen(), '1');
  await page.mouse.move(DESKTOP.width / 2, DESKTOP.height / 2);
  await page.mouse.wheel(0, 300);
  await calm(page);
  assert.equal(await here(page), '');
  await page.mouse.wheel(0, -300);
  await calm(page);
  assert.equal(await here(page), '#turn');
  assert.equal(await seen(), '1');
});

read('a film has the whole card, under its title', async page => {
  await page.goto(`${cinema}#/#turn`);
  await calm(page);
  const [card, film] = await Promise.all(
    ['.card.here', '.card.here .near'].map(async part => (await page.locator(part).boundingBox())!),
  );
  assert.ok(film!.width > 0.9 * card!.width, `${film!.width} of ${card!.width}`);
  assert.ok(film!.height > 0.6 * card!.height, `${film!.height} of ${card!.height}`);
});

read(
  'a reader who wants nothing to move starts the film',
  async page => {
    await page.goto(`${cinema}#/#turn`);
    await calm(page);
    assert.equal(await playing(page), 0);
    assert.ok(await page.locator('.near video').evaluate(film => (film as HTMLVideoElement).controls));
  },
  { reducedMotion: 'reduce' },
);
