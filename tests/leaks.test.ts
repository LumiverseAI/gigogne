// Honest mistakes, and the words that must not be seen. Each site is invented, and each does one thing in good faith.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import { writeSite } from '../src/build/write.ts';
import { Tools } from '../src/mcp/tools.ts';
import { type Files, page, TestSite } from './site.ts';

const MARK = '<!-- @tracker/tickets #tickets access=public -->\n[Known faults](https://faults.example/open)';
const settings = (hasTracker: boolean) => `import { defineSite } from 'gigogne';
${hasTracker ? "import tracker from './tracker.ts';" : ''}
export default defineSite({ title: 'Rotor works', groups: { partner: 'outside', board: 'inside' },
  choices: { 'You are': ['staff'] }${hasTracker ? ', extensions: { tracker }' : ''} });`;

const rotor = (text: string, head?: string): Files => ({
  'gigogne.config.ts': settings(false),
  'docs/rotor.md': page(`# The rotor\n\nIt turns.\n\n${text}`, head),
});

/** An extension that reads what a service gave in service.json. */
const tracker = (cards = 'cards', kind = '') => `import { defineExtension, defineKind } from 'gigogne';
const ticket: any = defineKind({ ${kind} });
export default defineExtension({ kinds: { ticket }, sources: { tickets: { async read(_, ctx) {
  const [file] = await ctx.files('service.json');
  const cards: any[] = JSON.parse(await file!.text());
  return ${cards};
} } } });`;

type Ticket = { id: string; title: string; [more: string]: unknown };
const service = (...tickets: Ticket[]): Files => ({
  'service.json': JSON.stringify(tickets.map(ticket => ({ kind: 'ticket', ...ticket }))),
});
const tracked = (extension: string, text: string, ...tickets: Ticket[]): Files => ({
  ...rotor(text),
  'gigogne.config.ts': settings(true),
  'tracker.ts': extension,
  ...service(...tickets),
});
const open: Ticket = { id: 'F-10', title: 'It hums', access: 'public' };
const hidden: Ticket = { id: 'F-11', title: 'Leave the pump supplier in March' };

interface Case {
  did: string;
  files: Files;
  secret: string;
  /** Who must not see it. Absent: the public. */
  audience?: string;
  /** Nobody sees it, the company neither. */
  isNowhere?: boolean;
}

const pages: Case[] = [
  {
    did: 'a mark without access in a public page',
    files: rotor('<!-- @planned expected=3.0 -->\n## Ceramic blades\n\nThey last longer.'),
    secret: 'Ceramic blades',
  },
  {
    did: 'a comment in a title, which no Markdown shows',
    files: rotor('## Balance <!-- Ada Kern left, ask Bo -->\n\nTwice a year.'),
    secret: 'Ada Kern',
    isNowhere: true,
  },
  {
    did: 'a comment in a cell of a drawn table',
    files: rotor(
      '<!-- @lanes -->\n| step | who | when |\n|---|---|---|\n| cut <!-- Ada Kern left --> | saw | 1 |',
    ),
    secret: 'Ada Kern',
    isNowhere: true,
  },
  {
    did: 'a comment between two words',
    files: rotor('It turns <!-- Ada Kern left --> fast.'),
    secret: 'Ada Kern',
    isNowhere: true,
  },
  {
    did: 'a note written [//]: # (...)',
    files: rotor('[//]: # (Ada Kern left, ask Bo)'),
    secret: 'Ada Kern',
    isNowhere: true,
  },
  {
    did: 'the ticket of a public known issue',
    files: rotor('<!-- @issue access=public ticket=https://faults.example/F-11 -->\n## It hums\n\nWait.'),
    secret: 'faults.example',
  },
  {
    did: 'the link under the mark of a source',
    files: tracked(tracker(), MARK, open),
    secret: 'faults.example',
  },
  {
    did: 'a first page without access, of a kind that has fields',
    files: { 'docs/index.md': page('# Our handbook\n\nFor us.', 'kind: planned\nexpected: after the sale') },
    secret: 'after the sale',
  },
  {
    did: 'the address of a hidden page, written [the plan][p]',
    files: {
      ...rotor('See [the plan][p].\n\n[p]: leave-the-supplier.md'),
      'docs/leave-the-supplier.md': '# Leave\n\nIn March.',
    },
    secret: 'leave-the-supplier',
  },
  {
    did: 'a card for a partner and the board, and for these two only',
    files: rotor(
      '<!-- @plain access=partner,board -->\n## Price of the deal\n\nSix.',
      'access: [public, board]',
    ),
    secret: 'Price of the deal',
    audience: 'internal',
  },
  {
    did: 'a page for the board, saved with a mark before its first line (BOM)',
    files: { ...rotor(''), 'docs/cuts.md': `\uFEFF${page('# Next cuts\n\nIn March.', 'access: board')}` },
    secret: 'In March',
    audience: 'internal',
  },
  {
    did: 'a page for the board, with an empty line before its head',
    files: { ...rotor(''), 'docs/cuts.md': `\n${page('# Next cuts\n\nIn March.', 'access: board')}` },
    secret: 'In March',
    audience: 'internal',
  },
  {
    did: 'a table under a hidden heading',
    files: rotor(
      '<!-- @plain access=internal -->\n## Our people\n\n<!-- @lanes -->\n| step | who |\n|---|---|\n| cut and weld | saw |',
    ),
    secret: 'cut and weld',
  },
  {
    did: 'an open section in a draft',
    files: rotor('<!-- @plain access=public -->\n## Next blade\n\nSoon.', 'access: public\ndraft: true'),
    secret: 'Next blade',
  },
  {
    did: 'a public page in the folder of a draft',
    files: {
      ...rotor('', 'access: public\ndraft: true'),
      'docs/rotor/blade.md': page('# Next blade'),
    },
    secret: 'Next blade',
  },
  {
    did: 'a question whose answer is hidden',
    files: {
      ...rotor('', 'access: public\nasks:\n  Do we leave the supplier?: leave.md'),
      'docs/leave.md': '# Leave\n\nIn March.',
    },
    secret: 'supplier',
  },
  {
    did: 'a row of a table that is a link to a hidden page',
    files: {
      ...rotor('<!-- @lanes -->\n| step | who |\n|---|---|\n| [cut](leave.md) | saw |'),
      'docs/leave.md': '# Leave\n\nIn March.',
    },
    secret: 'eave',
  },
  {
    did: 'a choice that only hidden cards use',
    files: rotor('<!-- @plain access=internal for=staff -->\n## Our margin\n\nForty percent.'),
    secret: 'staff',
  },
  {
    did: 'a link to a page whose name has a space',
    files: { ...rotor('See [the plan](leave%20us.md).'), 'docs/leave us.md': '# Leave\n\nIn March.' },
    secret: '.md)',
    isNowhere: true,
  },
  {
    did: 'a link to a page whose name has an accent',
    files: { ...rotor('See [the team](%C3%A9quipe.md).'), 'docs/équipe.md': '# Team\n\nAda Kern.' },
    secret: '.md)',
    isNowhere: true,
  },
  {
    did: 'a link to a page with a capital that is not in its name',
    files: { ...rotor('See [the plan](Leave.md).'), 'docs/leave.md': '# Leave\n\nIn March.' },
    secret: '.md)',
    isNowhere: true,
  },
  {
    did: 'a link to a page that has no place, for lack of a page for its folder',
    files: { ...rotor('See [the plan](hr/leave.md).'), 'docs/hr/leave.md': '# Leave\n\nIn March.' },
    secret: '.md)',
    isNowhere: true,
  },
  {
    did: 'a link to a page written under another ending',
    files: { ...rotor('See [the plan](leave.markdown).'), 'docs/leave.markdown': '# Leave\n\nIn March.' },
    secret: '.markdown)',
    isNowhere: true,
  },
  {
    did: 'the colour of a hidden page',
    files: {
      ...rotor(''),
      'gigogne.config.ts': settings(false).replace(', groups', ", colors: [['#fc3', '#c91']], groups"),
      'docs/leave-the-supplier.md': '# Leave\n\nIn March.',
    },
    secret: 'leave-the-supplier',
  },
  {
    did: 'the kind of a first page that stays inside',
    files: { 'docs/index.md': page('# Our handbook\n\nFor us.', 'kind: planned') },
    secret: 'lanned',
  },
  {
    did: 'a picture of a hidden page',
    files: { ...rotor(''), 'docs/leave.md': '# Leave\n\n![Plan](plan.svg)', 'docs/plan.svg': '<svg/>' },
    secret: '.svg',
  },
];

const extensions: Case[] = [
  {
    did: 'a field that the kind does not publish',
    files: tracked(
      tracker('cards', "published: ['since'], fields: { customer: 'text', since: 'text' }"),
      '<!-- @tracker/ticket customer=Acme since=2.1 access=public -->\n## It hums\n\nWait.',
    ),
    secret: 'Acme',
  },
  {
    did: 'a name that is an address of the company',
    files: tracked(tracker(), MARK, { ...open, names: ['git.acme.example/hum.c'] }),
    secret: 'git.acme.example',
  },
  { did: 'the name of the tool behind', files: tracked(tracker(), MARK, open), secret: 'tracker' },
  {
    did: 'the name of the tool behind a drawing',
    files: {
      ...tracked(
        tracker().replace(
          'kinds:',
          "drawings: { gauge: { file: new URL('./gauge.ts', import.meta.url) } }, kinds:",
        ),
        '<!-- @gauge -->\n| step |\n|---|\n| cut |',
      ),
      'gauge.ts': 'export const render = () => {};',
    },
    secret: 'tracker',
  },
  {
    did: 'a ticket for a group that the site does not know',
    files: tracked(tracker(), MARK, open, { ...hidden, access: 'hr-only' }),
    secret: 'Leave the pump',
    audience: 'internal',
  },
  {
    did: 'a ticket for nobody',
    files: tracked(tracker(), MARK, open, { ...hidden, access: [] }),
    secret: 'Leave the pump',
    audience: 'internal',
  },
  {
    did: 'a summary that copies the title of a hidden ticket',
    files: tracked(
      tracker(
        "[{ id: 'last', title: 'Last', summary: `Last: ${cards[1].title}`, access: 'public' }, ...cards]",
      ),
      MARK,
      open,
      hidden,
    ),
    secret: 'Leave the pump',
  },
  {
    did: 'a body that copies a sentence of a hidden ticket',
    files: tracked(
      tracker("cards.map((c, i) => i ? c : { ...c, body: 'Like: ' + cards[1].body })"),
      MARK,
      open,
      { ...hidden, body: '## Why\n\nThey raised their price by a third in one year without any warning.' },
    ),
    secret: 'raised their price',
  },
  {
    did: 'a link to a hidden ticket, of one word',
    files: tracked(
      tracker(),
      MARK,
      { ...open, body: 'Waits for [Bluebird](https://faults.example/b).' },
      { id: 'b', title: 'Bluebird', url: 'https://faults.example/b' },
    ),
    secret: 'Bluebird',
  },
  {
    did: 'a link to a hidden ticket, with its title among other words',
    files: tracked(
      tracker(),
      MARK,
      { ...open, body: 'Waits for [B: Bluebird, 2027](https://faults.example/b).' },
      { id: 'b', title: 'Bluebird', url: 'https://faults.example/b' },
    ),
    secret: 'Bluebird',
  },
  {
    did: 'a title that holds the title of a hidden ticket',
    files: tracked(tracker(), MARK, { ...open, title: `After: ${hidden.title}` }, hidden),
    secret: 'Leave the pump',
  },
  {
    did: 'the title of a hidden ticket in a published field',
    files: tracked(
      tracker('cards', "published: ['after'], fields: { after: 'text' }"),
      MARK,
      { ...open, fields: { after: hidden.title } },
      hidden,
    ),
    secret: 'Leave the pump',
  },
  {
    did: 'the title of a hidden ticket in an address',
    files: tracked(
      tracker(),
      MARK,
      { ...open, body: 'See <https://wiki.example/Leave%20the+pump+supplier-in-March>, 100 % sure.' },
      hidden,
    ),
    secret: 'pump+supplier',
  },
  {
    did: 'the title of a hidden ticket, half in the summary and half in the body',
    files: tracked(
      tracker(),
      MARK,
      { ...open, summary: 'After: Leave the pump', body: 'supplier in March.' },
      hidden,
    ),
    secret: 'Leave the pump',
  },
  {
    did: 'the title of a hidden ticket, with a link in it',
    files: tracked(
      tracker(),
      MARK,
      { ...open, body: 'After: Leave [the pump](https://p.example) supplier in March.' },
      hidden,
    ),
    secret: 'p.example',
  },
  {
    did: 'the title of a hidden ticket as a heading',
    files: tracked(tracker(), MARK, { ...open, body: `One.\n\n## ${hidden.title}\n\nTwo.` }, hidden),
    secret: 'Leave the pump',
  },
  {
    did: 'a link to a hidden ticket, whose title has a sign written for the web',
    files: tracked(
      tracker(),
      MARK,
      { ...open, body: 'Waits for [R&amp;D cuts](https://faults.example/b).' },
      { id: 'b', title: 'R&D cuts', url: 'https://faults.example/b' },
    ),
    secret: 'cuts',
  },
  {
    did: 'a link to a comment in a hidden ticket',
    files: tracked(
      tracker(),
      MARK,
      { ...open, body: 'See [Bluebird](https://faults.example/b?focus=1#comment-2).' },
      { id: 'b', title: 'Bluebird', url: 'https://faults.example/b' },
    ),
    secret: 'Bluebird',
  },
  {
    did: 'the title of a hidden ticket, with its signs written for the web',
    files: tracked(
      tracker(),
      MARK,
      { ...open, body: 'After: Leave &amp; sue the supplier' },
      { ...hidden, title: 'Leave & sue the supplier' },
    ),
    secret: 'sue the supplier',
  },
  {
    did: 'the title of a hidden ticket of another tool',
    files: {
      ...tracked(
        tracker(),
        `${MARK}\n\n<!-- @cards file=wiki.json access=public -->\n[Wiki](https://w.example)`,
        {
          ...hidden,
          access: 'internal',
        },
      ),
      'wiki.json': JSON.stringify([{ id: 'w', title: 'Week 12', body: hidden.title, access: 'public' }]),
    },
    secret: 'Leave the pump',
  },
  {
    did: 'the same ticket under two marks, one closed',
    files: {
      ...tracked(
        tracker(),
        MARK,
        { ...open, body: 'Waits for [another](https://faults.example/b).' },
        { id: 'b', title: 'Bluebird', url: 'https://faults.example/b' },
      ),
      'docs/all.md': `# All\n\n${MARK.replace(' access=public', '')}`,
    },
    secret: 'faults.example/b',
  },
  {
    did: 'a public ticket under a mark that stays inside',
    files: tracked(tracker(), MARK.replace(' access=public', ''), open),
    secret: 'It hums',
  },
  {
    did: 'a public ticket under a mark for a partner',
    files: tracked(tracker(), MARK.replace('access=public', 'access=partner'), open),
    secret: 'It hums',
  },
  { did: 'a hidden ticket under a public mark', files: tracked(tracker(), MARK, hidden), secret: 'Leave' },
  {
    did: 'a picture on the machine of a stranger, who then knows who reads',
    files: tracked(tracker(), MARK, { ...open, body: '![x](https://spy.example/p.png)' }),
    secret: 'spy.example',
    isNowhere: true,
  },
  {
    did: 'the same picture in a link',
    files: tracked(tracker(), MARK, {
      ...open,
      body: '[![x](https://spy.example/p.png)](https://ci.example)',
    }),
    secret: 'spy.example',
    isNowhere: true,
  },
  {
    did: 'a link that runs',
    files: tracked(tracker(), MARK, {
      ...open,
      body: '[x](javascript:alert(1)) [y](<java\tscript:alert(1)>) [z](data:text/html,x)',
    }),
    secret: '](',
    isNowhere: true,
  },
];

describe('what stays inside', () => {
  for (const { did, files, secret, audience = 'public', isNowhere } of [...pages, ...extensions])
    test(did, async () => {
      const { releases, seenBy } = await new TestSite(files).build();
      assert.ok(!seenBy(audience).includes(secret), `"${secret}" is seen by ${audience}`);
      const everybody = [...releases.keys()].map(seenBy).join();
      const isSomewhere = everybody.includes(secret);
      if (isNowhere) assert.ok(!isSomewhere, 'somebody sees it');
      else if (audience === 'public') assert.ok(isSomewhere, 'nobody sees it: this test proves nothing');
    });

  /** Each is in a public page, and wanted to close "Forty percent". */
  const closing: [did: string, text: string][] = [
    ['an option with a wrong letter', '<!-- @plain acess=internal -->\n## Our margin\n\nForty percent.'],
    ['an option with a capital', '<!-- @plain Access=internal -->\n## Our margin\n\nForty percent.'],
    ['a word of the head of a page', '<!-- @plain draft=true -->\n## Our margin\n\nForty percent.'],
    ['a comma for a space', '<!-- @plain for=staff,access=internal -->\n## Our margin\n\nForty percent.'],
    ['a comma after a drawing', '<!-- @plain draw=lanes,access=board -->\n## Our margin\n\nForty percent.'],
    ['nothing between the quotes', '<!-- @plain access="" -->\n## Our margin\n\nForty percent.'],
    [
      'the same option twice',
      '<!-- @plain access=internal access=public -->\n## Our margin\n\nForty percent.',
    ],
    ['the quotes of a word processor', '<!-- @plain access=“internal” -->\n## Our margin\n\nForty percent.'],
    ['no name', '<!-- access: internal -->\n## Our margin\n\nForty percent.'],
    ['an unknown kind', '<!-- @plian access=public -->\n## Our margin\n\nForty percent.'],
    ['a rule below it', '<!-- @plain access=internal -->\n\n---\n\n## Our margin\n\nForty percent.'],
    ['a sentence below it', '<!-- @plain access=internal -->\nSecret:\n\n## Our margin\n\nForty percent.'],
    ['a paragraph', '<!-- @plain access=internal -->\nForty percent.'],
    ['a paragraph, and spaces', '<!-- @plain access = internal -->\nForty percent.'],
    ['words on its line', '<!-- @plain access=internal --> Forty percent.'],
    [
      'another mark below it',
      '<!-- @plain access=internal -->\n<!-- @plain #margin -->\n## Our margin\n\nForty percent.',
    ],
    [
      'the end of an HTML tag',
      '</details>\n<!-- @plain access=internal -->\n## Our margin\n\nForty percent.',
    ],
    ['a place in a list', '- <!-- @plain access=internal -->\n\n## Our margin\n\nForty percent.'],
    ['a place in a quotation', '> <!-- @plain access=internal -->\n\n## Our margin\n\nForty percent.'],
    ['a place in the title', '## Our margin <!-- @plain access=internal -->\n\nForty percent.'],
    ['the title of the page below it', '<!-- @plain access=internal -->\n# Our margin\n\nForty percent.'],
    ['a drawing', '<!-- @lanes acess=internal -->\n| step | who |\n|---|---|\n| Forty percent | saw |'],
    ['a cell', '<!-- @lanes -->\n| step |\n|---|\n| Forty percent <!-- @plain access=internal --> |'],
    ['a column', '<!-- @lanes -->\n| step | access |\n|---|---|\n| Forty percent | internal |'],
    ['another way to write a note', '[//]: # (@plain access=internal)\n\n## Our margin\n\nForty percent.'],
    ['the dashes of a word processor', '<!—- @plain access=internal —->\n\n## Our margin\n\nForty percent.'],
    ['a space in its first sign', '<! -- @plain access=internal -->\n\n## Our margin\n\nForty percent.'],
    ['a dash that is missing', '<!- @plain access=internal -->\n\n## Our margin\n\nForty percent.'],
    ['the comment of another language', '{/* @plain access=internal */}\n\n## Our margin\n\nForty percent.'],
    ['four spaces before it', '    <!-- @plain access=internal -->\n\n## Our margin\n\nForty percent.'],
    ['a kind without "@"', '<!-- planned -->\n## Our margin\n\nForty percent.'],
    ['a kind and an id without "@"', '<!-- issue #noise -->\n## Our margin\n\nForty percent.'],
    ['the whole name of a kind without "@"', '<!-- basics/issue -->\n## Our margin\n\nForty percent.'],
    ['one word, internal', '<!-- internal -->\n## Our margin\n\nForty percent.'],
    ['one word, private', '<!-- Private -->\n## Our margin\n\nForty percent.'],
    ['two words, access internal', '<!-- access internal -->\n## Our margin\n\nForty percent.'],
    [
      'a place under its heading, above a link',
      '## Our margin\n<!-- @plain access=internal -->\n[Home](index.md)\n\nForty percent.',
    ],
    ['a kind with a capital, without "@"', '<!-- Planned -->\n## Our margin\n\nForty percent.'],
    ['a kind with a capital, and an id', '<!-- Issue #noise -->\n## Our margin\n\nForty percent.'],
    ['a kind in capitals', '<!-- @PLANNED for 2027 -->\n## Our margin\n\nForty percent.'],
    ['a kind with a wrong letter, without "@"', '<!-- isue #noise -->\n## Our margin\n\nForty percent.'],
    ['two words, plain internal', '<!-- plain internal -->\n## Our margin\n\nForty percent.'],
    ['two words, after a sign and a space', '<!-- @ plain internal -->\n## Our margin\n\nForty percent.'],
    ['an audience with "@"', '<!-- @internal only -->\n## Our margin\n\nForty percent.'],
    ['an option alone, with a wrong letter', '<!-- acess=internal -->\n## Our margin\n\nForty percent.'],
    ['an option alone, and spaces', '<!-- acess = internal -->\n## Our margin\n\nForty percent.'],
    ['a colon, with a wrong letter', '<!-- acces: internal -->\n## Our margin\n\nForty percent.'],
    ['the word of another tool', '<!-- visibility: hidden -->\n## Our margin\n\nForty percent.'],
    ['its kind after a colon', '<!-- kind: planned -->\n## Our margin\n\nForty percent.'],
    ['a state alone', '<!-- state=draft -->\n## Our margin\n\nForty percent.'],
    ['two words, internal only', '<!-- Internal only -->\n## Our margin\n\nForty percent.'],
    ['parentheses around it', '<!-- (@planned) -->\n## Our margin\n\nForty percent.'],
    ['its sign twice', '<!-- @@planned -->\n## Our margin\n\nForty percent.'],
    ['its id first', '<!-- #margin @planned -->\n## Our margin\n\nForty percent.'],
    ['words before it', '<!-- note: @planned #margin -->\n## Our margin\n\nForty percent.'],
    ['a sign that nobody sees before it', '<!-- \u200b@planned -->\n## Our margin\n\nForty percent.'],
    ['two words, not public', '<!-- not public -->\n## Our margin\n\nForty percent.'],
    ['the arrows of a drawing for its signs', '<-- internal -->\n\n## Our margin\n\nForty percent.'],
    ['a place under its heading', '## Forty percent\n<!-- @plain access=internal -->\n\n### Why\n\nIt is.'],
    [
      'a piece of code above it that does not end',
      '```sh\nls\n\n<!-- @plain access=internal -->\n## Our margin\n\nForty percent.',
    ],
  ];
  for (const [did, text] of closing)
    test(`a mark that wanted to close: ${did}`, async () => {
      const files = { ...rotor(text), 'gigogne.config.ts': settings(false).replace(", board: 'inside'", '') };
      const { errors, seenBy } = await new TestSite(files).build();
      assert.ok(!seenBy('public').includes('Forty percent'), 'the public sees it');
      assert.ok(!seenBy('partner').includes('Forty percent'), 'the partner sees it');
      assert.ok(seenBy('internal').includes('Forty percent'), 'the company does not see it');
      assert.notEqual(errors.length, 0, 'nobody is told');
    });

  test('a space after its sign changes nothing', async () => {
    const text = '<!-- @ planned #blades expected=2027 -->\n## Ceramic blades\n\nThey last longer.';
    const { errors, card, seenBy } = await new TestSite(rotor(text)).build();
    assert.deepEqual(errors, []);
    assert.ok(!seenBy('public').includes('Ceramic blades'));
    assert.equal(card('rotor#blades', 'internal')?.title, 'Ceramic blades');
  });

  test('between a mark and its heading, what nobody sees does not count', async () => {
    for (const between of ['', '<!-- to check in June -->\n', '[//]: # (to check)\n\n']) {
      const text = `  <!-- @plain access=internal -->\n${between}## Our margin\n\nForty percent.`;
      const { errors, seenBy } = await new TestSite(rotor(text)).build();
      assert.deepEqual(errors, []);
      assert.ok(!seenBy('public').includes('Forty percent'));
    }
  });

  /** Each is a comment that Markdown ends before its author does. */
  const cutInTwo: [did: string, text: string][] = [
    ['by an empty line, in a sentence', 'One <!-- ask\n\nForty percent -->'],
    ['by an empty line, in a list', '- One.\n\n  <!-- ask\n\nForty percent -->'],
    ['by another one in it', '<!-- one <!-- two --> Forty percent -->'],
    ['by the paragraph above it', 'One.\n[//]: # (Forty percent)'],
    ['by an empty line, in its signs', '< !-- ask\nForty percent -->'],
    ['by its parentheses', '[//]: # (Forty percent (net) this year)'],
  ];
  for (const [did, text] of cutInTwo)
    test(`a comment that is cut ${did}, closes its page`, async () => {
      const { errors, seenBy } = await new TestSite(rotor(text)).build();
      assert.ok(!seenBy('public').includes('Forty percent'));
      assert.notEqual(errors.length, 0, 'nobody is told');
    });

  test('a mistake in the first page does not hide those of the others', async () => {
    const files: Files = {
      ...rotor('<!-- @plain for=intern -->\n## Our margin\n\nForty percent.'),
      'docs/cuts.md': '---\naccess: bord\n---\n# Next cuts',
      'docs/index.md': page('# Works\n\nAll.', 'acess: public'),
    };
    const { errors, seenBy } = await new TestSite(files).build();
    assert.ok(!seenBy('public').includes('Forty percent'));
    assert.ok(!seenBy('internal').includes('Next cuts'));
    assert.equal(errors.length, 3, errors.join('\n'));
  });

  /** Each is a page for the board, with a mistake: the company must not see it. */
  const forTheBoard: [did: string, text: string][] = [
    ['a head that cannot be read', '---\naccess: board\n  for: [\n---\n# Next cuts'],
    ['a head that does not end', '---\naccess: board\n# Next cuts'],
    ['a head without its lines', 'access: board\n\n# Next cuts'],
    ['a kind that does not exist', '---\naccess: board\nkind: plan\n---\n# Next cuts'],
    ['a word with a wrong letter', '---\nacess: board\n---\n# Next cuts'],
    ['an empty access', '---\naccess:\n---\n# Next cuts'],
    ['a mark with a wrong letter', '# Works\n\n<!-- @plain acess=board -->\n## Next cuts'],
    ['a mark without @', '# Works\n\n<!-- plain access=board -->\n## Next cuts'],
    ['a mark in a title', '# Works\n\n## Next cuts <!-- @plain access=board -->'],
    ['four dashes around its head', '----\naccess: board\n----\n# Next cuts'],
    ['two dashes around its head', '--\naccess: board\n--\n# Next cuts'],
    ['the head of another tool', '+++\naccess = "board"\n+++\n# Next cuts'],
    ['its head in a piece of code', '```yaml\naccess: board\n```\n# Next cuts'],
    ['its head in a quotation', '> access: board\n\n# Next cuts'],
    ['its head in bold', '**access: board**\n\n# Next cuts'],
    ['its name in bold', '# Next cuts\n\n**Access**: board'],
    ['its head below its title', '# Next cuts\n\n---\naccess: board\n---\n'],
  ];
  for (const [did, text] of forTheBoard)
    test(`a page for a part of the company, with ${did}`, async () => {
      const { errors, seenBy } = await new TestSite({ ...rotor(''), 'docs/cuts.md': text }).build();
      assert.ok(!seenBy('internal').includes('Next cuts'), 'the company sees it');
      assert.notEqual(errors.length, 0, 'nobody is told');
    });
  test('a head is read with spaces after its lines, below a comment, and with the lines of an old Mac', async () => {
    for (const cuts of [
      '---  \naccess: board\n---\t\n# Next cuts',
      '<!-- Copyright Rotor works -->\n\n---\naccess: board\n---\n# Next cuts',
      '---\raccess: board\r---\r# Next cuts\r',
    ]) {
      const { errors, seenBy } = await new TestSite({ ...rotor(''), 'docs/cuts.md': cuts }).build();
      assert.deepEqual(errors, []);
      assert.ok(!seenBy('internal').includes('Next cuts'));
      assert.ok(seenBy('board').includes('Next cuts'));
    }
  });

  /** No Markdown shows them: they are in no file, whoever wrote them. */
  const notes: [did: string, text: string][] = [
    ['a definition in a list', '- One.\n\n  [//]: # (Ada Kern left)'],
    ['a definition in a quotation', '> One.\n>\n> [n]: https://acme.example "Ada Kern left"'],
    ['a comment in a piece of HTML', '<div>\nOne.\n<!-- Ada Kern left -->\n</div>'],
    ['a comment that does not end', 'One.\n\n<!-- Ada Kern left'],
    ['a comment before some words', '<!-- Ada Kern left --> One.'],
    ['an instruction', 'One. <?xml Ada Kern left ?>'],
    ['an instruction with a sign in it', '<?php if ($a > 3) echo "Ada Kern left" ?> One.'],
    ['a piece of data', '<![CDATA[ a > b, Ada Kern left ]]> One.'],
    ['a comment in the words of a picture', '![One. <!-- Ada Kern left -->](a.svg)'],
    ['words beside the language of a piece of code', '```sh Ada Kern left\nOne.\n```'],
  ];
  for (const [did, text] of notes)
    test(`a note that no Markdown shows: ${did}`, async () => {
      const files = tracked(tracker(), `${MARK}\n\n## Notes\n\n${text}`, {
        ...open,
        summary: text,
        body: `Two.\n\n${text}`,
      });
      const { cardsFor, seenBy } = await new TestSite(files).build();
      for (const audience of ['public', 'internal']) assert.ok(!seenBy(audience).includes('Ada Kern'));
      const words = cardsFor('internal').map(card => `${card.summary}\n${card.body}`);
      assert.ok(words.join().includes('One.'), 'the words around it stay');
    });

  test('HTML of a service is only words', async () => {
    const files = tracked(tracker(), MARK, {
      ...open,
      body: 'It <script>runs</script>.\n\n<img src=x onerror=y>',
    });
    const { card } = await new TestSite(files).build();
    const hum = card('rotor#tickets/F-10')!;
    assert.equal(hum.summary, 'It \\<script>runs\\</script>.');
    assert.equal(hum.body, '\\<img src=x onerror=y>');
  });

  test('the words of a stranger make no new link', async () => {
    const evil = 'x](https://spy.example) *y*';
    const files = tracked(
      tracker(),
      MARK,
      { ...open, body: `<https://faults.example/F-12>\n\n![${evil.replace(']', '\\]')}](gone.png)` },
      { id: 'F-12', title: evil, url: 'https://faults.example/F-12', access: 'public' },
    );
    const { card } = await new TestSite(files).build();
    const { summary, body } = card('rotor#tickets/F-10')!;
    assert.equal(summary, '[x\\](https://spy.example) \\*y\\*](#rotor#tickets/F-12)');
    assert.equal(body, 'x\\](https://spy.example) y');
  });

  test('a hidden ticket is not counted', async () => {
    const files = tracked(
      tracker('cards', "published: ['state'], states: { hums: 'half' }"),
      MARK,
      { ...open, state: 'hums' },
      { ...hidden, state: 'hums' },
    );
    const { card } = await new TestSite(files).build();
    assert.equal(card('rotor#tickets')!.summary, 'Hums\u00a01');
    assert.equal(card('rotor#tickets', 'internal')!.summary, 'Hums\u00a02');
  });
});

describe('from one build to the next', () => {
  const read = (folder: string) =>
    existsSync(folder)
      ? readdirSync(folder, { recursive: true, withFileTypes: true })
          .filter(file => file.isFile())
          .map(file => `${file.name}\n${readFileSync(`${file.parentPath}/${file.name}`, 'utf8')}`)
          .join('\n')
      : '';
  const buildTwice = async (first: Files, then: Files) => {
    const site = new TestSite(first);
    await writeSite(site.folder, await site.build());
    const before = read(`${site.folder}/out/public`);
    site.write(then);
    const built = await site.build();
    await writeSite(site.folder, built);
    return { before, after: read(`${site.folder}/out/public`), built };
  };

  test('a page that is closed leaves the published folder, with its pictures', async () => {
    const { before, after } = await buildTwice(
      { ...rotor('![Margin](margin.svg)\n\nForty percent.'), 'docs/margin.svg': '<svg id="forty"/>' },
      rotor('![Margin](margin.svg)\n\nForty percent.', 'access: internal'),
    );
    for (const secret of ['Forty percent', 'id="forty"', '.svg']) {
      assert.ok(before.includes(secret));
      assert.ok(!after.includes(secret), secret);
    }
  });

  test('the files of hidden cards are not in the public folder', async () => {
    const attach =
      'cards.map((c, i) => ({ ...c, body: `![T](${ctx.attach("t.svg", new Uint8Array([65, 66, 67 + i]))})` }))';
    const site = new TestSite(tracked(tracker(attach), MARK, open, hidden));
    await writeSite(site.folder, await site.build());
    assert.ok(read(`${site.folder}/out/public`).includes('ABC'));
    assert.ok(!read(`${site.folder}/out/public`).includes('ABD'));
    assert.ok(read(`${site.folder}/out/internal`).includes('ABD'));
  });

  test('two marks never share an answer', async () => {
    const files = tracked(tracker().replace('tickets:', "'b-tickets':"), '');
    const other = tracker("[{ id: 'x', title: 'Our margin' }]");
    const names = "extensions: { 'a-b': tracker, a: other }";
    const built = await new TestSite({
      ...files,
      'gigogne.config.ts': settings(true)
        .replace('import tracker', "import other from './other.ts';\nimport tracker")
        .replace('extensions: { tracker }', names),
      'tracker.ts': tracker(),
      'other.ts': other.replace('tickets:', "'b-tickets':"),
      'docs/rotor.md': page(
        '# The rotor\n\n<!-- @a/b-tickets -->\n[One](https://o.example)\n\n<!-- @a-b/tickets #two -->\n[Two](https://t.example)',
      ),
      ...service(open),
    });
    await built.build();
    built.write({ 'service.json': 'down' });
    const { card } = await built.build();
    assert.equal(card('rotor#two', 'internal')!.cards[0]!.title, open.title);
  });

  test('a file of a stranger that could run is only one to download', async () => {
    const attach =
      'cards.map(c => ({ ...c, body: `[T](${ctx.attach("t.html", new Uint8Array([65])) }) ![U](${ctx.attach("u.svg", new Uint8Array([66]))}) ![V](${ctx.attach("v.png", new Uint8Array([67]))})` }))';
    const { card, errors } = await new TestSite(tracked(tracker(attach), MARK, open)).build();
    assert.deepEqual(errors, []);
    assert.match(
      card('rotor#tickets/F-10')!.summary,
      /^\[T\]\(files\/\w+\.bin\) \[U\]\(files\/\w+\.bin\) !\[V\]\(files\/\w+\.png\)$/,
    );
  });

  test('the mark is closed while the service is down', async () => {
    const { after } = await buildTwice(tracked(tracker(), MARK, open), {
      ...tracked(tracker(), MARK.replace(' access=public', '')),
      'service.json': 'down',
    });
    assert.ok(!after.includes('It hums'));
  });

  test('most tickets are withdrawn at once: the old ones are shown, and those that are gone are closed', async () => {
    const many = (n: number) =>
      Array.from({ length: n }, (_, i) => ({
        id: `F-${i}`,
        title: `Fault of customer ${i}`,
        access: 'public',
      }));
    const { after, built } = await buildTwice(tracked(tracker(), MARK, ...many(12)), service(...many(3)));
    assert.match(built.warnings.join(), /brings 3 cards, and brought 12/);
    assert.ok(after.includes('Fault of customer 2'));
    assert.ok(!after.includes('Fault of customer 11'));
    assert.ok(built.seenBy('internal').includes('Fault of customer 11'));
  });

  test('the old ones are shown to nobody new: one that was cleaned, then opened, still has its old words', async () => {
    const faults = Array.from({ length: 12 }, (_, i) => ({ ...open, id: `F-${i}` }));
    const was: Ticket[] = [
      { id: 'F-20', title: 'It hums at Acme' },
      { id: 'F-21', title: 'The partner pays forty percent', access: 'partner' },
      { id: 'F-22', title: 'The board sells the pump', access: 'board' },
      { id: 'F-23', title: 'Ada Kern leaves in March', access: [] },
    ];
    const cleaned = ['F-20', 'F-21'].map(id => ({ id, title: 'It hums at a customer', access: 'public' }));
    const { after, built } = await buildTwice(
      tracked(tracker(), MARK, ...faults, ...was),
      service(open, ...cleaned),
    );
    assert.match(built.warnings.join(), /brings 3 cards, and brought 16/);
    const seenBy = (audience: string) =>
      was.filter(({ title }) => built.seenBy(audience).includes(title)).map(({ id }) => id);
    assert.deepEqual(['public', 'partner', 'internal', 'board'].map(seenBy), [
      [],
      ['F-21'],
      ['F-20', 'F-21'],
      ['F-20', 'F-21', 'F-22'],
    ]);
    for (const { title } of was) assert.ok(!after.includes(title), title);
  });

  test('an assistant is told that a card is gone, and not which', async () => {
    const older = await new TestSite(rotor('## It hums at Acme\n\nSince May.')).build();
    const newer = await new TestSite(rotor('')).build();
    const tools = new Tools(newer.releases.get('public')!, older.releases.get('public')!);
    const answer = JSON.stringify(tools.call('what_changed', {}));
    assert.match(answer, /Removed: 1/);
    assert.ok(!answer.includes('Acme'));
  });
});

/**
 * What no program can know: an author who may open a card says what is in it. These are written down in SECURITY.md,
 * and a test says when one of them changes.
 */
describe('what is a matter of trust', () => {
  const trusted: Case[] = [
    {
      did: 'a person named in a public card',
      files: rotor('<!-- @lanes -->\n| step | who |\n|---|---|\n| cut | Ada Kern |'),
      secret: 'Ada Kern',
    },
    {
      did: '`for`, taken for a lock',
      files: rotor('<!-- @plain for=staff -->\n## Our margin\n\nForty percent.'),
      secret: 'Forty percent',
    },
    {
      did: 'a public promise whose test is hidden: it says "Broken", because it is',
      files: {
        ...rotor(
          '<!-- @promise #quiet access=public -->\n## It is quiet\n\n<!-- @basics/cards file=tests.json -->\n[Tests](https://ci.example)',
        ),
        'tests.json': JSON.stringify([
          {
            id: 'noise',
            kind: 'result',
            title: 'Noise',
            state: 'failed',
            fields: { proves: 'rotor.md#quiet' },
          },
        ]),
      },
      secret: 'Broken',
    },
    {
      did: 'an extension that counts the hidden cards itself',
      files: tracked(
        tracker("[{ id: 'all', title: 'All', access: 'public', summary: `${cards.length} tickets`, cards }]"),
        MARK,
        open,
        hidden,
      ),
      secret: '2 tickets',
    },
    {
      did: 'the login of a person as the id of a public card',
      files: tracked(tracker(), MARK, { id: 'ada.kern@acme.example', title: 'Support', access: 'public' }),
      secret: 'ada.kern',
    },
  ];
  for (const { did, files, secret } of trusted)
    test(did, async () => {
      const { seenBy } = await new TestSite(files).build();
      assert.ok(seenBy('public').includes(secret));
    });
});

describe('no false alarm', () => {
  test('ordinary comments are ordinary', async () => {
    const comments = [
      '<!-- TODO: say who has access: Ada or Bo -->',
      '<!-- access to the motor is on the left -->',
      '<!-- draft: 2026-03-01 -->',
      '<!-- const access = open() -->',
      '<!-- issue with rpm=3000 -->',
      '<!-- @ada please check the number -->',
      '<!-- ask ada@acme.example -->',
      '<!-- prettier-ignore -->',
      '<!-- @format -->',
      '<!-- @prettier -->',
      '<!-- @generated -->',
      '<!-- @todo -->',
      '<!-- @ada #12 must be fixed first -->',
      '<!-- issue #12 must be closed first -->',
      '<!-- planned for March -->',
      '<!-- #region -->',
      '<!-- toc: true -->',
      '<!-- SPDX-License-Identifier: Apache-2.0 -->',
      '[comment]: <> (a note)\n',
      '[//]: <> (a note)\n',
      '[//]: # (a note)\n',
    ];
    for (const comment of comments) {
      const { errors, seenBy } = await new TestSite(rotor(`${comment}\n## Balance\n\nTwice a year.`)).build();
      assert.deepEqual(errors, [], comment);
      assert.ok(seenBy('public').includes('Twice a year'), comment);
    }
  });

  test('an arrow is no comment', async () => {
    const mark = '<!-- @issue #hum access=public -->\n## It hums\n\n';
    for (const text of [
      'Open File --> Settings.',
      `${mark}Open **File** --> Settings --> Motor.`,
      `${mark}| from | to |\n|---|---|\n| File --> Settings | Motor |`,
      '## File --> Settings',
      '- File --> Settings',
    ]) {
      const { errors, seenBy } = await new TestSite(rotor(`${text}\n\nTwice a year.`)).build();
      assert.deepEqual(errors, [], text);
      assert.ok(seenBy('public').includes('Twice a year'), text);
    }
  });

  test('a mark between a sentence and a heading is the mark of the heading', async () => {
    const text = 'Twice a year.\n<!-- @plain access=internal -->\n\n## Our margin\n\nForty percent.';
    const { errors, seenBy } = await new TestSite(rotor(text)).build();
    assert.deepEqual(errors, []);
    assert.ok(seenBy('public').includes('Twice a year'));
    assert.ok(!seenBy('public').includes('Forty percent'));
  });

  test('a mark that is shown is no mark', async () => {
    const shown =
      '`<!-- @plain access=internal -->`\n\n```md\n<!-- @plain access=internal -->\n## Our margin\n```';
    const { errors, seenBy } = await new TestSite(rotor(`${shown}\n\nTwice a year.`)).build();
    assert.deepEqual(errors, []);
    assert.ok(seenBy('public').includes('Twice a year'));
  });

  test('a form that everybody fills is no copy', async () => {
    const form = 'I have searched the existing issues and I did not find one that is like mine.';
    const filled = Array.from({ length: 5 }, (_, i) => ({
      ...open,
      id: `F-${i}`,
      body: `Fault ${i}.\n\n${form}`,
    }));
    const { warnings } = await new TestSite(
      tracked(tracker(), MARK, ...filled, { ...hidden, body: form }),
    ).build();
    assert.deepEqual(warnings, []);
  });

  test('a form with headings is no copy, however few filled it', async () => {
    const form = (words: string) =>
      `### Is there an existing issue for this?\n\n${words}\n\n### What did you expect to see?\n\n${words}`;
    for (const count of [1, 2, 6]) {
      const filled = Array.from({ length: count }, (_, i) => ({
        ...open,
        id: `F-${i}`,
        body: form(`Fault ${i}`),
      }));
      const files = tracked(tracker(), MARK, ...filled, { id: 'H', title: 'Bluebird', body: form('Ada') });
      const { warnings, seenBy } = await new TestSite(files).build();
      assert.deepEqual(warnings, []);
      assert.ok(seenBy('public').includes('Fault 0'));
      assert.ok(!seenBy('public').includes('Bluebird'));
    }
  });

  test('a form that thousands filled is compared once', async () => {
    const form = 'I have searched the existing issues and I did not find one that is like mine.';
    const words = (i: number) => Array.from({ length: 60 }, (_, k) => `w${i}x${k}`).join(' ');
    const tickets = Array.from({ length: 2000 }, (_, i) => ({
      id: `T-${i}`,
      title: `Fault ${i}`,
      body: `${form} ${words(i)}`,
      ...(i % 2 && { access: 'public' }),
    }));
    const began = performance.now();
    const { warnings } = await new TestSite(tracked(tracker(), MARK, ...tickets)).build();
    assert.deepEqual(warnings, []);
    assert.ok(performance.now() - began < 10_000, 'it takes far too long');
  });

  const calm: [string, Files][] = [
    [
      'a hidden title that is common: "Known issue"',
      { ...rotor('<!-- @issue access=public -->\n## It hums'), 'docs/notes.md': '# Notes\n\n## Known issue' },
    ],
    [
      'a public question with the words of a hidden title',
      {
        ...rotor('', 'access: public\nasks:\n  How do I balance the rotor?: rotor.md'),
        'docs/notes.md': '# The rotor\n\n## Balance the rotor of the pump',
      },
    ],
    [
      'a public ticket that says the number of a hidden one',
      tracked(tracker(), MARK, { ...open, body: 'Comes after F-11.' }, hidden),
    ],
    [
      'a page that says the words of a hidden ticket',
      tracked(tracker(), `We leave the pump supplier in March.\n\n${MARK}`, open, hidden),
    ],
  ];
  for (const [did, files] of calm)
    test(did, async () => {
      const { errors, warnings } = await new TestSite(files).build();
      assert.deepEqual([errors, warnings], [[], []]);
    });
});
