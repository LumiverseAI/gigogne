// What an author may write wrong. `check` says it at the right line, `build` still makes a site, and what is in doubt
// stays inside.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { page, TestSite } from './site.ts';

const EXTENSION = `import { defineExtension } from 'gigogne';
export default defineExtension({
  kinds: { ticket: { states: { open: 'empty' }, published: ['state'] } },
  sources: { tickets: { options: ['project'], read: async ({ project }) => [
    { id: 'T-1', kind: 'ticket', title: 'It hums', state: 'open', access: 'public' },
    { id: 'T-2', kind: 'ticket', title: 'Leave the supplier of ' + project },
  ] } },
});`;
const config = (more = '') => `import { defineSite } from 'gigogne';
import tracker from './tracker.ts';
export default defineSite({ title: 'Rotor works', extensions: { tracker }, choices: { 'You are': ['user'] }, ${more} });`;

const TICKETS =
  '<!-- @tracker/tickets #tickets project=ROTOR access=public -->\n[Tickets](https://t.example)';
const HEAD = '# The rotor\n\nIt turns.\n\n';
const site = (text: string, head?: string) =>
  new TestSite({
    'gigogne.config.ts': config(),
    'tracker.ts': EXTENSION,
    'docs/rotor.md': page(`${HEAD}${text}`, head),
  });

/** `text` starts at line 8 of the page. */
const mistakes: [name: string, text: string, error: string, head?: string][] = [
  ['a dead link', 'See [the pump](pump.md).', 'docs/rotor.md: the link "pump.md" leads nowhere'],
  [
    'a link to a hidden ticket',
    `${TICKETS}\n\nSee [it](#tickets/T-2).`,
    'docs/rotor.md: the link "#tickets/T-2" leads "public" to a card it may not see',
  ],
  [
    'an unknown mark',
    '<!-- @isue access=public -->\n## It hums',
    'docs/rotor.md:8: nothing is called "isue": perhaps basics/issue',
  ],
  [
    'a mark without @',
    '<!-- issue since=2 -->\n## It hums',
    'docs/rotor.md:8: a mark begins with "@": @issue',
  ],
  [
    'a mark without its name',
    '<!-- access=internal -->\n## It hums',
    'docs/rotor.md:8: a mark begins with "@" and a name: <!-- @plain access=internal -->',
  ],
  [
    'spaces around the sign',
    '<!-- @issue access = public -->\n## It hums',
    'docs/rotor.md:8: "access = public" means nothing in a mark: write name=value, or name="two words"',
  ],
  [
    'an unknown audience',
    '<!-- @issue access=publik -->\n## It hums',
    'docs/rotor.md:9: no audience is called "publik": there is public, internal',
  ],
  [
    'a card more open than its page',
    '<!-- @issue access=public -->\n## It hums',
    'docs/rotor.md:9: it is open to public, and the card around it is not',
    'access: internal',
  ],
  [
    'an option that is missing',
    '<!-- @tracker/tickets -->\n[Tickets](https://t.example)',
    'docs/rotor.md:8: "project" is missing',
  ],
  [
    'an option that does not exist',
    '<!-- @tracker/tickets project=A team=B -->\n[Tickets](https://t.example)',
    'docs/rotor.md:8: nothing is called "team" here: there is project',
  ],
  ['HTML', 'It <b>turns</b>.', 'docs/rotor.md:8: HTML is not read: write Markdown'],
  ['an unknown reader', '<!-- @plain for=usr -->\n## It hums', 'docs/rotor.md:9: no choice is called "usr"'],
  ['an unknown word in the head', 'Fast.', 'docs/rotor.md: nothing is called "acess" here', 'acess: public'],
  ['a head that does not end', 'Fast.', 'docs/broken.md: its head does not end: write --- below it'],
  [
    'an answer that is gone',
    'Fast.',
    'docs/rotor.md: the answer "gone.md" leads nowhere',
    'access: public\nasks:\n  Why?: gone.md',
  ],
  [
    'an unknown column',
    '<!-- @lanes -->\n| step | with |\n|---|---|\n| cut | saw |',
    'docs/rotor.md:11: nothing is called "with" here: there is who, when',
  ],
  [
    'a state written by hand, when it is worked out',
    '<!-- @promise state=kept -->\n## It is quiet',
    'docs/rotor.md:9: the state of a "promise" is worked out: nobody writes it',
  ],
  [
    'a state that does not exist',
    '<!-- @result state=done -->\n## Noise',
    'docs/rotor.md:9: "result" has no state "done": there is passed, failed, not run',
  ],
  [
    'a mark in a title',
    '## It hums <!-- @plain access=internal -->',
    'docs/rotor.md:8: a mark goes just above one thing, on its own line',
  ],
  [
    'a mark above nothing',
    'Fast.\n\n<!-- @plain access=internal -->',
    'docs/rotor.md:10: a mark goes just above one thing, on its own line',
  ],
  [
    'a mark above a paragraph',
    '<!-- @plain access=internal -->\nFast.',
    'docs/rotor.md:8: "@plain" goes above a link, a table or a heading',
  ],
  ['two titles', '# Again', 'docs/rotor.md:8: a page has one title: write ## for what is inside'],
  [
    'two cards with one address',
    '## Blades\n\n## Blades',
    'docs/rotor.md:10: two cards have the address "rotor#blades": give this one an id, <!-- @plain #other-id -->',
  ],
  [
    'a picture that is not there',
    '![Side](side.png)',
    'docs/rotor.md: there is no picture "side.png" in docs/',
  ],
  [
    'a picture of another machine',
    '![Side](https://spy.example/side.png)',
    'docs/rotor.md: there is no picture "https://spy.example/side.png" in docs/',
  ],
  [
    'a date that is none',
    '<!-- @result on=yesterday -->\n## Noise',
    'docs/rotor.md:9: "on" is "yesterday", not a date, "2026-12-31"',
  ],
];

for (const [name, text, error, head] of mistakes)
  test(name, async () => {
    const s = site(text, head);
    if (name === 'a head that does not end') s.write({ 'docs/broken.md': '---\naccess: public\n# Broken' });
    const { errors, card, seenBy } = await s.build();
    assert.ok(errors.includes(error), `expected "${error}" in\n${errors.join('\n')}`);
    assert.equal(card('')!.summary, 'We make rotors.', 'the site is there');
    assert.ok(!seenBy('public').includes('Leave the supplier'), 'the hidden ticket is not');
  });

test('a card whose mark cannot be read is closed', async () => {
  for (const mark of ['<!-- access=internal -->', '<!-- @plain access = internal -->', '<!-- @plian -->']) {
    const { cardsFor } = await site(`${mark}\n## Our margin`).build();
    assert.ok(cardsFor('internal').some(c => c.title === 'Our margin'));
    assert.ok(!cardsFor('public').some(c => c.title === 'Our margin'), mark);
  }
});

test('a kind and a field may have a name of any language', async () => {
  const s = site('<!-- @tracker/étape #go durée="two days" access=public -->\n## Turn it');
  s.write({
    'tracker.ts': EXTENSION.replace(
      'kinds: {',
      "kinds: { étape: { fields: { durée: 'text' }, published: ['durée'] },",
    ),
  });
  const { errors, seenBy } = await s.build();
  assert.deepEqual(errors, []);
  assert.ok(seenBy('public').includes('two days'));
});

test('a mark in another language that lost its "@" or its name is told too, and closes the card', async () => {
  for (const mark of ['<!-- durée=2 access=internal -->', '<!-- étape : internal -->', '<!-- @étpe -->']) {
    const s = site(`${mark}\n## Our margin`);
    s.write({ 'tracker.ts': EXTENSION.replace('kinds: {', 'kinds: { étape: {},') });
    const { errors, seenBy } = await s.build();
    assert.equal(errors.length, 1, `${mark}: ${errors.join(', ')}`);
    assert.ok(!seenBy('public').includes('Our margin'), mark);
  }
});

test('a page without its folder is not lost in silence', async () => {
  const s = new TestSite({ 'docs/rotor/blades.md': page('# Blades') });
  const { errors } = await s.build();
  assert.deepEqual(errors, ['docs/rotor/blades.md: its folder has no page: write docs/rotor.md']);
});

const broken: [name: string, files: Record<string, string>, message: RegExp][] = [
  ['no settings', { 'gigogne.config.ts': 'export {}' }, /it exports no site/],
  ['settings that cannot be read', { 'gigogne.config.ts': 'export default {' }, /it cannot be read/],
  [
    'an unknown word',
    { 'gigogne.config.ts': config('plugins: []') },
    /a site has no "plugins": there is title/,
  ],
  [
    'a wrong group',
    { 'gigogne.config.ts': config("groups: { public: 'inside' }") },
    /cannot be called "public"/,
  ],
  [
    'two groups that some machines take for one',
    { 'gigogne.config.ts': config("groups: { acme: 'inside', Acme: 'outside' }") },
    /cannot be called "Acme"/,
  ],
  [
    'a host that is an address',
    { 'gigogne.config.ts': config("hosts: { 'https://acme.example': {} }") },
    /"https:\/\/acme.example" is no host/,
  ],
  [
    'a language that is none',
    { 'gigogne.config.ts': config("language: 'fr_FR'") },
    /"fr_FR" is no language: write it as a browser does/,
  ],
  [
    'an extension that is not there',
    { 'gigogne.config.ts': config().replace('{ tracker }', '{ tracker: undefined as never }') },
    /tracker: it is no extension/,
  ],
  [
    'a package of the old kind of modules',
    { 'package.json': '{ "type": "commonjs" }' },
    /Write "type": "module" in package.json/,
  ],
  [
    'an extension with an unknown door',
    { 'tracker.ts': EXTENSION.replace('kinds:', 'hooks: {}, kinds:') },
    /tracker: an extension has no "hooks"/,
  ],
  [
    'an extension that is not made with defineExtension',
    { 'tracker.ts': 'export default {}' },
    /tracker: it is not made with defineExtension/,
  ],
  [
    'a kind that publishes what it does not have',
    { 'tracker.ts': EXTENSION.replace("['state']", "['price']") },
    /tracker\/ticket: it publishes "price", which is none of its fields/,
  ],
  [
    'a field that is called like a word of the core',
    { 'tracker.ts': EXTENSION.replace('published:', "fields: { access: 'text' }, published:") },
    /tracker\/ticket: "access" is a word of the core/,
  ],
];
for (const [name, files, message] of broken)
  test(`no site can be made with ${name}`, async () => {
    const s = site('Fast.');
    s.write(files);
    const { broken: said, releases } = await s.build();
    assert.match(said.join('\n'), message);
    assert.equal(releases.size, 0);
  });

test('a rule of an extension speaks to the author of a page, and only warns about a service', async () => {
  const s = site(`<!-- @issue access=public -->\n## It hums\n\n${TICKETS}`);
  s.write({
    'tracker.ts': EXTENSION.replace(
      'kinds:',
      "rules: [card => card.kind === 'issue' && !card.fields.since ? 'since when?' : undefined, card => card.kind === 'ticket' && card.access.includes('public') ? 'too open' : undefined], kinds:",
    ),
  });
  const { errors, warnings } = await s.build();
  assert.deepEqual(errors, ['docs/rotor.md:9: since when? (a rule of "tracker")']);
  assert.deepEqual(warnings, ['docs/rotor.md:12 tracker/tickets T-1: too open (a rule of "tracker")']);
});

test('a mistake is told once: not for each card inside, nor for each partner', async () => {
  const s = site('## Blades\n\nSee [the plan](leave.md).\n\n## Balance', 'access: publik');
  s.write({
    'gigogne.config.ts': config("groups: { acme: 'outside', bolt: 'outside' }"),
    'docs/leave.md': '# Leave',
    'docs/index.md': page('# Rotor works\n\nWe make rotors. See [the plan](leave.md).'),
  });
  const { errors } = await s.build();
  assert.deepEqual(errors, [
    'docs/rotor.md: no audience is called "publik": there is public, acme, bolt, internal',
    'docs/index.md: the link "leave.md" leads "public" to a card it may not see',
  ]);
});

const oddHeads: [name: string, head: string, error: RegExp | undefined][] = [
  ['a drawing in a list', 'draw: [dots]', undefined],
  ['a drawing that does not exist', 'draw: [dot]', /nothing is called "dot": perhaps basics\/dots/],
  ['questions that are a sentence', 'asks: Why?', /asks holds questions/],
  ['questions that are a list', 'asks: [Why?]', /asks holds questions/],
  ['a kind that is a number', 'kind: 3', /nothing is called "3"/],
];
for (const [name, head, error] of oddHeads)
  test(`the head of a page may hold ${name}`, async () => {
    const { errors } = await site('Fast.', `access: public\n${head}`).build();
    if (error) assert.match(errors.join(), error);
    else assert.deepEqual(errors, []);
  });
