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
const TWENTY = Array.from(
  { length: 20 },
  (_, i) => `<!-- @result #r${i} state=${i ? 'passed' : 'failed'} access=public -->
## Recommenced after a long night on the bench, with the rotor of last year (${i})`,
).join('\n\n');
const MANY = `# Twenty results

One sentence that is long enough to go to the end of its line, and to begin another one.

${TWENTY}`;
/** More words than a card has room for. */
const LONG = `# A page that says a lot

${'- The rotor turns, the pump follows, and somebody writes it down again.\n'.repeat(60)}
${TWENTY}`;
const ARROW = `export const render = (host, card) => {
  const link = host.appendChild(document.createElement('a'));
  link.href = '#' + card.cards[0].address;
  link.style.cssText = 'position:absolute; left:20%; top:20%; width:50%; height:50%';
};`;
let browser: Browser;
let site: string;

before(async () => {
  const { folder } = new TestSite({});
  for (const part of ['gigogne.config.ts', 'docs', 'extensions', 'exports'])
    cpSync(`${EXAMPLE}/${part}`, `${folder}/${part}`, { recursive: true });
  writeFileSync(`${folder}/docs/odd.md`, page(ODD));
  writeFileSync(`${folder}/docs/long.md`, page(LONG));
  writeFileSync(`${folder}/docs/many.md`, page(MANY));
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
      const isThere = () => page.locator('.card:visible .head', { hasText: 'Take it apart' }).count();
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
    'a phone keeps few pictures of the map, at rest and on the way',
    async page => {
      const browser = await page.context().newCDPSession(page);
      let most = 0;
      browser.on('LayerTree.layerTreeDidChange', ({ layers }) => {
        const drawn = layers?.filter(layer => layer.drawsContent) ?? [];
        most = Math.max(
          most,
          drawn.reduce((sum, { width, height }) => sum + width * height, 0),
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
      assert.ok(screens > 0 && screens < 5, `the pictures would cover the screen ${screens} times`);
    },
    { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
  );

  read(
    'a finger leaves no colour on a card, and pushes none',
    async page => {
      const cards = () =>
        page.evaluate(() =>
          [...document.querySelectorAll('.card.top')]
            .filter(card => getComputedStyle(card).display !== 'none')
            .map(card => ({
              colour: getComputedStyle(card).getPropertyValue('-webkit-tap-highlight-color'),
              x: card.getBoundingClientRect().x,
            })),
        );
      const pushed = async (pointerType: string) => {
        const before = await cards();
        await page.evaluate(type => {
          dispatchEvent(new PointerEvent('pointermove', { pointerType: type, clientX: 0, clientY: 0 }));
        }, pointerType);
        await page.waitForTimeout(700);
        const after = await cards();
        return Math.max(...after.map(({ x }, i) => Math.abs(x - before[i]!.x)));
      };
      for (const { colour } of await cards()) assert.equal(colour, 'rgba(0, 0, 0, 0)');
      // The cards float by a pixel or two, and the mouse pushes them further.
      const [finger, mouse] = [await pushed('touch'), await pushed('mouse')];
      assert.ok(finger < 2.5 && mouse > 3.5, `a finger: ${finger} pixels, the mouse: ${mouse}`);
    },
    { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
  );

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

  read(
    'a card whose address has odd signs is laid on its drawing',
    async page => {
      const link = (await page.locator('.near a').first().boundingBox())!;
      const [x, y] = await middleOf(page, 'A list');
      assert.ok(x > link.x && x < link.x + link.width && y > link.y && y < link.y + link.height);
    },
    { at: '#/odd#signs' },
  );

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
        .locator('.card:visible:not(.here)', { hasText: 'Recommenced' })
        .evaluateAll(cards => cards.map(card => card.getBoundingClientRect().left));
      assert.equal(lefts.length, 20);
      assert.ok(right <= Math.min(...lefts), `the sentence ends at ${right}`);
    },
    { at: '#/many' },
  );

  read(
    'the state of a card is seen from far, and no word of its title is cut',
    async page => {
      const seen = await page
        .locator('.card:visible:not(.here)', { hasText: 'Recommenced' })
        .evaluateAll(cards =>
          cards.map(card => {
            const sign = card.querySelector('.from-far')!;
            const word = document.createRange();
            const title = card.querySelector('h2')!.firstChild!;
            word.setStart(title, 0);
            word.setEnd(title, 'Recommenced'.length);
            return {
              isAlert: sign.matches('.alert'),
              isSeen: getComputedStyle(sign).opacity === '1' && sign.getBoundingClientRect().width > 3,
              lines: word.getClientRects().length,
            };
          }),
        );
      assert.equal(seen.length, 20);
      assert.deepEqual(
        seen.map(({ isAlert }) => isAlert),
        Array.from({ length: 20 }, (_, i) => !i),
      );
      for (const { isSeen, lines } of seen) assert.deepEqual([isSeen, lines], [true, 1]);
      await page.goto(`${site}#/long#r0`);
      await calm(page);
      const [sign, tag] = await page
        .locator('.card.here')
        .evaluate(near =>
          ['.from-far', '.tag'].map(q => Number(getComputedStyle(near.querySelector(q)!).opacity)),
        );
      assert.ok(
        sign! < 0.05 && tag! > 0.95,
        `seen from near, the sign is at ${sign} and its words at ${tag}`,
      );
    },
    { at: '#/long', viewport: { width: 1000, height: 640 } },
  );
});
