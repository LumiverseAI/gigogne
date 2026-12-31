// What ships with Gigogne, written with the same doors as anybody's extension.
import { type Card, defineExtension, defineKind } from '../index.ts';

/** What a test, a check or an inspection said. */
export const result = defineKind({
  fields: { proves: 'link', took: 'text', on: 'date' },
  states: { passed: 'full', failed: 'alert', 'not run': 'faint' },
  published: ['state', 'on'],
});

/** What a product promises. Nobody writes its state: it comes from the results that prove it. */
export const promise = defineKind({
  fields: { test: 'link' },
  states: { kept: 'full', broken: 'alert', 'not tested': 'empty' },
  published: ['state'],
  look: 'good',
  state(card, cards) {
    const proofs = cards(result).filter(
      r => r.fields.proves?.includes(card.address) || card.fields.test?.includes(r.address),
    );
    if (proofs.some(r => r.state === 'failed')) return 'broken';
    return proofs.some(r => r.state === 'passed') ? 'kept' : 'not tested';
  },
});

/** A known issue. */
export const issue = defineKind({
  fields: { since: 'text', ticket: 'link' },
  published: ['since'],
  look: 'alert',
});

/** What will come. */
export const planned = defineKind({
  fields: { expected: 'text' },
  published: ['expected'],
  look: 'dashed',
});

export const basics = defineExtension({
  kinds: { result, promise, issue, planned },
  drawings: {
    /** Who does what, when. */
    lanes: {
      file: new URL('./lanes.browser.ts', import.meta.url),
      columns: { who: 'text', when: 'text' },
    },
    /** How many. */
    dots: { file: new URL('./dots.browser.ts', import.meta.url), columns: { count: 'number' } },
  },
  sources: {
    /** Cards made by any program, in any language: it writes a JSON file, and this reads it. */
    cards: {
      options: ['file'],
      async read({ file }, ctx) {
        const files = await ctx.files(file!);
        if (!files.length) throw Error(`there is no file "${file}"`);
        const cards = await Promise.all(files.map(async f => JSON.parse(await f.text()) as Card[]));
        return cards.flat();
      },
    },
  },
});
