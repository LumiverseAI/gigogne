// A drawing of our own: a needle that the reader moves.
import { defineExtension } from 'gigogne';

export const gauge = defineExtension({
  kinds: {
    setting: {
      fields: { least: 'number', best: 'number', most: 'number', unit: 'text' },
      published: ['least', 'best', 'most', 'unit'],
      drawing: 'dial',
    },
  },
  drawings: { dial: { file: new URL('./dial.browser.ts', import.meta.url) } },
});
