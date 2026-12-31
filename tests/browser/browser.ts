// The Chrome of this machine, without a window: nothing is downloaded.
import type { Browser, Page } from 'playwright-core';
import { chromium } from 'playwright-core';

export const openBrowser = (): Promise<Browser> =>
  chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });

/** Waits until nothing moves on the map. */
export async function calm(page: Page) {
  await page.waitForTimeout(100);
  await page.waitForFunction(() => document.getElementById('map')?.dataset.moving === 'false');
}

/** The address of the card that the reader reads. */
export const here = (page: Page) => page.evaluate(() => document.getElementById('map')!.dataset.here);
