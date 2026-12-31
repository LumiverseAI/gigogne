// Pictures of a map: node scripts/pictures.ts <index.html> <folder> "<address>,<address>" [--size 1440x900] [--dark]
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { calm, here, openBrowser } from '../tests/browser/browser.ts';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { size: { type: 'string', default: '1440x900' }, dark: { type: 'boolean', default: false } },
});
const [file = '', folder = '', addresses = ''] = positionals;
const [width = 1440, height = 900] = values.size.split('x').map(Number);

mkdirSync(folder, { recursive: true });
const browser = await openBrowser();
try {
  const page = await browser.newPage({
    viewport: { width, height },
    colorScheme: values.dark ? 'dark' : 'light',
  });
  page.on('console', message => message.type() === 'error' && console.log(message.text()));
  page.on('pageerror', error => console.log(error.stack));
  await page.goto(pathToFileURL(resolve(file)).href);
  await calm(page);
  for (const [i, address] of addresses.split(',').entries()) {
    await page.evaluate(a => {
      location.hash = `#/${encodeURI(a)}`;
    }, address);
    await calm(page);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${folder}/${i + 1}.png` });
    console.log(`${i + 1}.png: ${(await here(page)) || 'the whole map'}`);
  }
} finally {
  await browser.close();
}
