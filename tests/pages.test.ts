import assert from 'node:assert/strict';
import { test } from 'node:test';
import { markdownOf } from '../src/cards.ts';
import { type Files, page, TestSite } from './site.ts';

test('a page is a card, its first paragraph the summary, and each heading a card inside', async () => {
  const site = new TestSite({
    'docs/rotor.md': page(
      '# The rotor\n\nIt *turns*.\n\nFast.\n\n## Balance\n\nTwice a year.\n\n### Tools\n\nA scale.\n\n## Blades\n\nSix.',
    ),
  });
  const { card, errors } = await site.build();
  assert.deepEqual(errors, []);
  const rotor = card('rotor')!;
  assert.deepEqual([rotor.title, rotor.summary, rotor.body], ['The rotor', 'It *turns*.', 'Fast.']);
  assert.deepEqual(
    rotor.cards.map(c => c.address),
    ['rotor#balance', 'rotor#blades'],
  );
  assert.deepEqual(
    rotor.cards[0]!.cards.map(c => [c.address, c.summary]),
    [['rotor#tools', 'A scale.']],
  );
});

test('a page is inside the page of its folder, which may be its index.md', async () => {
  const site = new TestSite({
    'docs/index.md': page('# Works\n\n[Second](pump.md) and [first](rotor/index.md)'),
    'docs/rotor/index.md': page('# The rotor\n\nSee [the blades](blades.md) and [the pump](../pump.md).'),
    'docs/rotor/blades.md': page('# Blades\n\nBack to [the rotor](index.md).'),
    'docs/pump.md': page('# The pump'),
  });
  const { card, errors } = await site.build();
  assert.deepEqual(errors, []);
  assert.deepEqual(
    card('')!.cards.map(c => c.address),
    ['pump', 'rotor'],
    'in the order of the links of the page around them',
  );
  assert.equal(card('rotor')!.summary, 'See [the blades](#rotor/blades) and [the pump](#pump).');
  assert.equal(card('rotor/blades')!.summary, 'Back to [the rotor](#rotor).');
});

test('a mark gives a card its kind, its id, its fields and its state', async () => {
  const site = new TestSite({
    'docs/rotor.md': page(
      '# The rotor\n\n<!-- @issue #hum since="2.1 beta" access=public -->\n## It hums\n\nWait.\n\n<!-- @result state=passed on=2026-12-30 access=public -->\n## Balanced',
    ),
  });
  const { card, errors } = await site.build();
  assert.deepEqual(errors, []);
  const hum = card('rotor#hum')!;
  assert.deepEqual([hum.kind, hum.label, hum.look], ['issue', 'Issue', 'alert']);
  assert.deepEqual(hum.fields, [{ name: 'since', label: 'Since', type: 'text', value: '2.1 beta' }]);
  assert.deepEqual(card('rotor#balanced')!.state, { name: 'passed', label: 'Passed', sign: 'full' });
});

test('an id may be in any language', async () => {
  const text = '# The rotor\n\n<!-- @plain #arrêt -->\n## Stop it';
  const { card, errors } = await new TestSite({ 'docs/rotor.md': page(text) }).build();
  assert.deepEqual(errors, []);
  assert.equal(card('rotor#arrêt')!.title, 'Stop it');
});

test('the head of a page gives it a kind, its fields and a drawing', async () => {
  const site = new TestSite({
    'docs/blades.md': page(
      '# Ceramic blades',
      'access: public\nkind: planned\nexpected: 2027-03-01\ndraw: dots',
    ),
  });
  const { card, errors } = await site.build();
  assert.deepEqual(errors, []);
  const blades = card('blades')!;
  assert.equal(blades.fields[0]!.value, '2027-03-01');
  assert.deepEqual(blades.drawing, { name: 'dots', cards: [] });
});

test('each row of a drawn table is a card, and its columns may be in the language of the site', async () => {
  const site = new TestSite({
    'gigogne.config.ts': `import { defineSite } from 'gigogne';
export default defineSite({ title: 'Rotor', language: 'fr' });`,
    'docs/rotor.md': page(
      '# Le rotor\n\n<!-- @lanes #cycle -->\n| étape | qui | quand | résumé | id |\n|---|---|---|---|---|\n| [Tourner](index.md) | Moteur | 1-2 | Il *tourne*. | go |',
    ),
  });
  const { card, errors } = await site.build();
  assert.deepEqual(errors, []);
  assert.deepEqual(card('rotor')!.drawing, { name: 'lanes', cards: ['rotor#cycle/go'] });
  const row = card('rotor#cycle/go')!;
  assert.deepEqual([row.title, row.summary, row.same], ['Tourner', 'Il *tourne*.', '']);
  assert.deepEqual(
    row.fields.map(f => `${f.label}: ${f.value}`),
    ['Qui: Moteur', 'Quand: 1-2'],
  );
});

test('a block with the name of a drawing is drawn, and its words are still read by an assistant', async () => {
  const files = {
    'docs/rotor.md': page(
      '# The rotor\n\nIt turns.\n\n## Blades\n\n```dots\nsix blades\n```\n\nSteel.\n\n```sh\nturn\n```',
    ),
  };
  const { card, errors } = await new TestSite(files).build();
  assert.deepEqual(errors, []);
  const blades = card('rotor#blades')!;
  assert.deepEqual(blades.drawing, { name: 'dots', cards: [], text: 'six blades' });
  assert.equal(blades.summary, 'Steel.');
  assert.equal(blades.body, '```sh\nturn\n```');
  assert.match(markdownOf(blades), /```dots\nsix blades\n```/);
});

test('the sentence of a card may come after its picture, and after nothing else', async () => {
  const picture = '![The rotor](rotor.png)';
  const { card } = await new TestSite({
    'docs/rotor.png': 'a picture',
    'docs/rotor.md': page(
      `# The rotor\n\n## Seen\n\n${picture}\n\nIt turns.\n\n## Listed\n\n${picture}\n\n- One\n\nIt turns.\n\n## Twice\n\n${picture}\n\n${picture}\n\nIt turns.`,
    ),
  }).build();
  assert.deepEqual(
    ['seen', 'listed', 'twice'].map(id => card(`rotor#${id}`)!.summary),
    ['It turns.', '', ''],
  );
});

test('a long page that begins with a list is read as fast as another', async () => {
  const steps = Array.from({ length: 500 }, (_, i) => `- step ${i}\n\n\`\`\`sh\nturn ${i}\n\`\`\``);
  const site = new TestSite({ 'docs/rotor.md': page(`# The rotor\n\n${steps.join('\n\n')}`) });
  const began = performance.now();
  const { card } = await site.build();
  assert.ok(performance.now() - began < 5_000, 'it takes far too long');
  assert.match(card('rotor')!.body, /turn 499/);
});

test('a card has one drawing', async () => {
  const [block, table] = [
    '```dots\nsix\n```',
    '<!-- @lanes -->\n| step | who | when |\n|---|---|---|\n| Cut | saw | 1 |',
  ];
  for (const two of [
    [block, block],
    [table, table],
    [table, block],
    [block, table],
  ]) {
    const { errors } = await new TestSite({
      'docs/rotor.md': page(`# The rotor\n\n${two.join('\n\n')}`),
    }).build();
    assert.match(errors.join(), /rotor\.md:\d+: a section has one drawing/, two.join());
  }
});

test('a picture and a file of docs/ go with the card, under a name that tells nothing', async () => {
  const site = new TestSite({
    'docs/rotor.md': page(
      '# The rotor\n\n![Side view](img/side%20view.svg)\n\nRead [the manual](manual.pdf).',
    ),
    'docs/img/side view.svg': '<svg/>',
    'docs/manual.pdf': '%PDF',
  });
  const { card, errors, seenBy } = await site.build();
  assert.deepEqual(errors, []);
  assert.match(card('rotor')!.summary, /^Read \[the manual\]\(files\/[0-9a-f]{12}\.pdf\)\.$/);
  assert.match(card('rotor')!.body, /^!\[Side view\]\(files\/[0-9a-f]{12}\.svg\)$/);
  assert.ok(!seenBy('public').includes('manual.pdf'));
});

test('a film goes with the picture beside it that has its name', async () => {
  const site = new TestSite({
    'docs/rotor.md': page(
      '# The rotor\n\n## It turns\n\n![It turns](turn.mp4)\n\n## It stops\n\n![It stops](stop.mp4)',
    ),
    'docs/turn.mp4': 'turn',
    'docs/turn.webp': 'its last picture',
    'docs/stop.mp4': 'stop',
  });
  const { card, errors } = await site.build();
  assert.deepEqual(errors, []);
  const file = 'files/[0-9a-f]{12}';
  assert.match(
    card('rotor#it-turns')!.body,
    new RegExp(`^!\\[It turns\\]\\(${file}\\.mp4 "${file}\\.webp"\\)$`),
  );
  assert.match(card('rotor#it-stops')!.body, new RegExp(`^!\\[It stops\\]\\(${file}\\.mp4\\)$`));
});

test('a promise takes its state from the results that prove it, and its reader sees which', async () => {
  const site = new TestSite({
    'docs/promises.md': page(`# Promises

<!-- @promise #quiet access=public -->
## It is quiet

<!-- @promise #hot access=public test=heat -->
## It is hot

<!-- @promise #new access=public -->
## It is new

<!-- @basics/cards #tests file=tests.json access=public -->
[Tests](https://ci.example)`),
    'tests.json': JSON.stringify([
      {
        id: 'noise',
        kind: 'result',
        title: 'Noise',
        state: 'failed',
        fields: { proves: 'promises.md#quiet' },
      },
      { id: 'heat', kind: 'result', title: 'Heat', state: 'passed', access: 'public' },
    ]),
  });
  const { card, errors } = await site.build();
  assert.deepEqual(errors, []);
  const stateOf = (id: string) => card(`promises#${id}`)!.state!.label;
  assert.deepEqual([stateOf('quiet'), stateOf('hot'), stateOf('new')], ['Broken', 'Kept', 'Not tested']);
  assert.equal(card('promises#tests')!.summary, 'Passed\u00a01', 'the hidden result is not counted');
});

test('a card opens by its id, its url or its name, and code that names it is a link', async () => {
  const site = new TestSite({
    'docs/api.md': page(`# API

<!-- @basics/cards #functions file=api.json access=public -->
[Functions](https://code.example)

## Use

Call \`net::send\`, then [this one](close) or [that](https://code.example/send).`),
    'api.json': JSON.stringify([
      {
        id: 'send(int)',
        title: 'send',
        names: ['net::send'],
        url: 'https://code.example/send',
        access: 'public',
      },
      { id: 'close', title: 'close', access: 'public' },
    ]),
  });
  const { card, errors } = await site.build();
  assert.deepEqual(errors, []);
  assert.equal(
    card('api#use')!.summary,
    'Call [`net::send`](<#api#functions/send(int)>), then [this one](#api#functions/close) or [that](<#api#functions/send(int)>).',
  );
});

test('a choice is offered when it changes something', async () => {
  const files = (first: string, second: string): Files => ({
    'gigogne.config.ts': `import { defineSite } from 'gigogne';
export default defineSite({ title: 'Rotor', choices: { 'You are': ['user', 'maker', 'seller'] } });`,
    'docs/rotor.md': page(
      `# The rotor\n\n<!-- @plain for=${first} -->\n## One\n\n<!-- @plain for=${second} -->\n## Two`,
    ),
  });
  const two = await new TestSite(files('user', 'maker')).build();
  assert.deepEqual(two.releases.get('public')!.choices, { 'You are': ['user', 'maker'] });
  const one = await new TestSite(files('user', 'user')).build();
  assert.deepEqual(one.releases.get('public')!.choices, {});
});
