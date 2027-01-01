// A service seen through the core: what an extension may call, and what happens when the service fails.
import assert from 'node:assert/strict';
import { readdirSync, writeFileSync } from 'node:fs';
import { test } from 'node:test';
import type { Transport } from '../src/build/network.ts';
import { page, TestSite } from './site.ts';

const extension = (read: string) => `import { defineExtension } from 'gigogne';
export default defineExtension({ sources: { tickets: { async read(_, ctx) { ${read} } } } });`;
const ASK = `const r = await ctx.fetch('https://t.example/all');
if (!r.ok) throw Error('it answers ' + r.status);
return (await r.json()).map(title => ({ id: title, title }));`;

const site = (read = ASK) =>
  new TestSite({
    'gigogne.config.ts': `import { defineSite } from 'gigogne';
import tracker from './tracker.ts';
export default defineSite({ title: 'Rotor', extensions: { tracker }, hosts: {
  't.example': { authorization: 'Basic $USER:$TOKEN' }, 'other.example': { 'x-key': '$OTHER' } } });`,
    'tracker.ts': extension(read),
    'docs/rotor.md': page('# The rotor\n\n<!-- @tracker/tickets #t -->\n[Tickets](https://t.example)'),
  });

type Call = { url: string; headers: Record<string, string>; method: string; body: unknown };
/** A network that gives these answers, one after the other, then the last one again. */
function transport(...answers: (() => Response)[]) {
  const calls: Call[] = [];
  const waits: number[] = [];
  const fake: Transport = {
    async fetch(url, { headers, method = 'GET', body }) {
      calls.push({ url, headers: Object.fromEntries(new Headers(headers)), method, body });
      return answers[Math.min(calls.length, answers.length) - 1]!();
    },
    async sleep(ms) {
      waits.push(ms);
    },
    env: { USER: 'ada', TOKEN: 'secret', OTHER: 'key' },
  };
  return { fake, calls, waits };
}
const says =
  (...titles: string[]) =>
  () =>
    Response.json(titles);
const status =
  (code: number, headers = {}) =>
  () =>
    new Response('', { status: code, headers });
const moved = (to: string, code = 302) => status(code, { location: to });

const titles = (built: Awaited<ReturnType<TestSite['build']>>) =>
  built.card('rotor#t', 'internal')!.cards.map(c => c.title);

test('the core adds the password, and the cards say when they were read', async () => {
  const { fake, calls } = transport(says('It hums'));
  const built = await site().build({ transport: fake });
  assert.deepEqual(built.errors, []);
  assert.deepEqual(titles(built), ['It hums']);
  assert.equal(calls[0]!.headers.authorization, `Basic ${Buffer.from('ada:secret').toString('base64')}`);
  assert.equal(built.card('rotor#t/It%20hums', 'internal')!.brought!.by, 'tracker/tickets');
});

test('a password only goes to its own host, also when the service sends elsewhere', async () => {
  const { fake, calls } = transport(moved('https://other.example/all'), says('It hums'));
  assert.deepEqual(titles(await site().build({ transport: fake })), ['It hums']);
  assert.equal(calls[1]!.headers.authorization, undefined);
  assert.equal(calls[1]!.headers['x-key'], 'key');
});

test('a post that is moved becomes a get', async () => {
  const post = ASK.replace(
    "'https://t.example/all'",
    "'https://t.example/all', { method: 'POST', body: '{}' }",
  );
  const { fake, calls } = transport(moved('/there', 303), says('It hums'));
  await site(post).build({ transport: fake });
  assert.deepEqual(
    calls.map(({ url, method, body }) => [url, method, body]),
    [
      ['https://t.example/all', 'POST', '{}'],
      ['https://t.example/there', 'GET', undefined],
    ],
  );
});

test('it waits as long as the service asks', async () => {
  const { fake, waits } = transport(
    status(429, { 'retry-after': '7' }),
    status(403, { 'x-ratelimit-remaining': '0' }),
    says('It hums'),
  );
  assert.deepEqual(titles(await site().build({ transport: fake })), ['It hums']);
  assert.deepEqual(waits, [7000, 4000]);
});

const refusals: [name: string, read: string, message: RegExp][] = [
  [
    'another host',
    "await ctx.fetch('https://spy.example/')",
    /"spy.example" is not in the hosts of the site/,
  ],
  ['no https', "await ctx.fetch('http://t.example/')", /"t.example" must be called by https/],
  ['a file above the site', "await ctx.files('../*.ts')", /is not a file of the project/],
  ['a file above the site, by a trick', "await ctx.files('{..,docs}/*')", /is not a file of the project/],
  ['a hidden file', "await ctx.files('.env')", /is not a file of the project/],
  ['no list', 'return {} as never', /it brought no list of cards/],
];
for (const [name, read, message] of refusals)
  test(`an extension is refused ${name}`, async () => {
    const { fake, calls } = transport(says());
    const { errors } = await site(`${read}; return [];`).build({ transport: fake });
    assert.match(errors.join('\n'), message);
    assert.equal(calls.length, 0);
  });

test('a secret that is missing is said by its name', async () => {
  const { fake } = transport(says());
  const { errors } = await site().build({ transport: { ...fake, env: {} } });
  assert.match(errors.join(), /the environment has no USER/);
});

test('when the service fails, the site keeps the last whole answer and says its date', async () => {
  const s = site();
  await s.build({ transport: transport(says('It hums')).fake });
  const built = await s.build({ transport: transport(status(500)).fake });
  assert.deepEqual(titles(built), ['It hums']);
  assert.deepEqual(built.errors, []);
  assert.match(
    built.warnings.join(),
    /@tracker\/tickets failed, so the cards of .* are shown: it answers 500/,
  );
  assert.equal(built.card('rotor#t', 'internal')!.brought!.old, true);
});

const faults = (length: number) => Array.from({ length }, (_, i) => `Fault ${i}`);
for (const [what, before, after, isBelieved] of [
  ['as many cards, which are all the same one', faults(12), faults(12).fill('Fault 0'), false],
  ['as many cards, without a title', faults(12), faults(12).fill(''), false],
  ['no card, after nine', faults(9), [], false],
  ['one card, after three', faults(3), ['Fault 0'], true],
] as const)
  test(`an answer that brings ${what} ${isBelieved ? 'takes' : 'never takes'} the place of the last one`, async () => {
    const s = site();
    await s.build({ transport: transport(says(...before)).fake });
    const { warnings } = await s.build({ transport: transport(says(...after)).fake });
    assert.equal(/cards, and brought/.test(warnings.join()), !isBelieved);
    assert.deepEqual(titles(await s.build({ offline: true })), isBelieved ? after : before);
  });

test('a service that never worked is an error, and the site is there', async () => {
  const built = await site().build({ transport: transport(status(401)).fake });
  assert.match(built.errors.join(), /failed, and it never worked before: it answers 401/);
  assert.deepEqual(titles(built), []);
});

test('a password never comes in a message', async () => {
  const { fake, calls } = transport(says('It hums'));
  const key = "await ctx.fetch('https://other.example/')";
  const { errors } = await site(key).build({ transport: { ...fake, env: { OTHER: 'top\nsecret' } } });
  assert.match(errors.join(), /the header "x-key" of "other.example" holds a letter that no header may hold/);
  assert.doesNotMatch(errors.join(), /secret/);
  assert.equal(calls.length, 0);
});

test('an answer that was cut on the disk is asked again', async () => {
  const s = site();
  await s.build({ transport: transport(says('It hums')).fake });
  const folder = `${s.folder}/.gigogne`;
  const [file] = readdirSync(folder).filter(name => name.startsWith('tracker'));
  writeFileSync(`${folder}/${file}`, '{"at":"2026-');
  assert.deepEqual(titles(await s.build({ transport: transport(says('It howls')).fake })), ['It howls']);
});

test('without the passwords, a site is checked offline: only what nobody can say is a warning', async () => {
  const s = site();
  s.write({
    'docs/rotor.md': page(
      '# The rotor\n\nSee [it](#t/It%20hums) and [the pump](pump.md).\n\n<!-- @tracker/tickets #t -->\n[Tickets](https://t.example)',
    ),
  });
  const { errors, warnings } = await s.build({ offline: true });
  assert.deepEqual(errors, ['docs/rotor.md: the link "pump.md" leads nowhere']);
  assert.match(warnings.join('\n'), /was never read, so its cards are not there/);
  assert.match(warnings.join('\n'), /"#t\/It%20hums" leads nowhere, or its source was never read/);
});

test('offline calls nobody', async () => {
  const s = site();
  await s.build({ transport: transport(says('It hums')).fake });
  const { fake, calls } = transport(says());
  assert.deepEqual(titles(await s.build({ transport: fake, offline: true })), ['It hums']);
  assert.equal(calls.length, 0);
});

test('what is wrong in one card is said, and the others stay', async () => {
  const cards = `[
    { id: '1', title: 'Good' }, { id: '1', title: 'Twice' }, { title: 'No id' }, { id: '2', title: 'Odd', sumary: 'x', url: 'javascript:x' },
    { id: '5', title: 'Two\\nlines', cards: {} as never }, { id: '3', title: 'Deep', cards: [{ id: '4', title: 'Deeper', body: 'One.\\n\\n## Two' }] }]`;
  const built = await site(`return ${cards};`).build();
  assert.deepEqual(titles(built), ['Good', 'Odd', 'Two lines', 'Deep']);
  const said = built.warnings.map(w => w.split(': ').slice(1).join(': '));
  assert.deepEqual(said, [
    'a second card with this id is left out',
    'a card without id or title is left out',
    'a card has no "sumary"',
    'its url is not a link',
    'its cards are no list',
  ]);
  assert.equal(built.card('rotor#t/4/two', 'internal')!.title, 'Two', 'an id is enough at any depth');
});
