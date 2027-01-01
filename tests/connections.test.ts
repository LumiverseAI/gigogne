// The connections of examples/connections, with services that answer as the real ones do.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Transport } from '../src/build/network.ts';
import { page, TestSite } from './site.ts';

const site = (extension: string, call: string, mark: string, files = {}) =>
  new TestSite({
    'gigogne.config.ts': `import { defineSite } from 'gigogne';
import { ${extension} } from '../../../../examples/connections/${extension}.ts';
export default defineSite({ title: 'Rotor', extensions: { ${extension}: ${call} }, hosts: {
  'api.github.com': { authorization: 'Bearer $TOKEN' }, 'acme.atlassian.net': { authorization: 'Basic $USER:$TOKEN' } } });`,
    'docs/rotor.md': page(`# The rotor\n\n<!-- @${mark} #all access=public -->\n[All](https://all.example)`),
    ...files,
  });

/** A service that has these answers, by path. What is not there is a 404. */
const service = (answers: Record<string, [body: unknown, headers?: Record<string, string>]>): Transport => ({
  env: { USER: 'ada@acme.example', TOKEN: 'secret' },
  sleep: async () => {},
  async fetch(address) {
    const { pathname, search } = new URL(address);
    const [body, headers] = answers[pathname + decodeURIComponent(search).replaceAll('+', ' ')] ?? [];
    return body ? Response.json(body, { headers }) : new Response('', { status: 404 });
  },
});

test('GitHub: the issues of all the pages, without the pull requests', async () => {
  const issue = (number: number, title: string, more = {}) => ({
    number,
    title,
    body: 'Since May.',
    html_url: `https://github.com/acme/rotor/issues/${number}`,
    updated_at: '2026-12-01T08:00:00Z',
    labels: [{ name: 'bug' }, { name: 'noise' }],
    ...more,
  });
  const path = '/repos/acme/rotor/issues?state=open&per_page=100';
  const next = `<https://api.github.com${path}&page=2>; rel="next", <https://api.github.com${path}&page=2>; rel="last"`;
  const transport = service({
    '/repos/acme/rotor': [{ private: false }],
    [path]: [[issue(1, 'It hums'), issue(2, 'A new blade', { pull_request: {} })], { link: next }],
    [`${path}&page=2`]: [[issue(3, 'It stops', { body: null })]],
  });
  const built = await site('github', 'github', 'github/issues repo=acme/rotor').build({ transport });
  assert.deepEqual([built.errors, built.warnings], [[], []]);
  const { cards } = built.card('rotor#all')!;
  assert.deepEqual(
    cards.map(card => [card.title, card.summary, card.fields.map(field => field.value)]),
    [
      ['It hums', 'Since May.', ['bug, noise', '2026-12-01T08:00:00Z']],
      ['It stops', '', ['bug, noise', '2026-12-01T08:00:00Z']],
    ],
  );
});

test('a connection changes no mark that comes with Gigogne', async () => {
  const marks = '<!-- @issue #noise since=2.1 -->\n## It hums\n\n<!-- @result #test took=3 -->\n## It runs';
  for (const name of ['github', 'jira', 'confluence', 'junit']) {
    const call = name === 'jira' || name === 'confluence' ? `${name}('acme.atlassian.net')` : name;
    const files = { 'docs/rotor.md': page(`# The rotor\n\n${marks}`) };
    const { errors } = await site(name, call, '', files).build();
    assert.deepEqual(errors, [], name);
  }
});

test('GitHub: the issues of a private repository stay inside', async () => {
  const transport = service({
    '/repos/acme/rotor': [{ private: true }],
    '/repos/acme/rotor/issues?state=open&per_page=100': [
      [
        {
          number: 1,
          title: 'It hums',
          body: '',
          html_url: 'https://github.com/x',
          updated_at: '2026-12-01',
          labels: [],
        },
      ],
    ],
  });
  const built = await site('github', 'github', 'github/issues repo=acme/rotor').build({ transport });
  assert.equal(built.card('rotor#all')!.cards.length, 0);
  assert.equal(built.card('rotor#all', 'internal')!.cards.length, 1);
});

test('Jira: a ticket with the label leaves, and its owner does not', async () => {
  const issue = (key: string, state: string, labels: string[]) => ({
    key,
    fields: {
      summary: `Fault ${key}`,
      status: { statusCategory: { key: state } },
      assignee: { displayName: 'Ada Kern' },
      updated: '2026-12-01T08:00:00.000+0100',
      labels,
    },
  });
  const path =
    '/rest/api/3/search/jql?jql=project = "PUMP" ORDER BY key&fields=summary,status,assignee,updated,labels&maxResults=100';
  const transport = service({
    [path]: [{ issues: [issue('PUMP-1', 'indeterminate', ['public'])], nextPageToken: 'more' }],
    [`${path}&nextPageToken=more`]: [{ issues: [issue('PUMP-2', 'done', [])] }],
  });
  const built = await site('jira', "jira('acme.atlassian.net')", 'jira/tickets project=PUMP').build({
    transport,
  });
  assert.deepEqual([built.errors, built.warnings], [[], []]);
  assert.equal(built.card('rotor#all')!.summary, 'Doing\u00a01');
  assert.equal(built.card('rotor#all', 'internal')!.summary, 'Doing\u00a01 · Done\u00a01');
  assert.ok(!built.seenBy('public').includes('Ada Kern'));
  assert.ok(!built.seenBy('public').includes('atlassian'));
});

test('Confluence: the pages are one inside the other', async () => {
  const wiki = (id: string, title: string, parentId: string | null) => ({
    id,
    title,
    parentId,
    _links: { webui: `/spaces/PUMP/pages/${id}` },
  });
  const transport = service({
    '/wiki/api/v2/spaces?keys=PUMP': [{ results: [{ id: '7' }], _links: {} }],
    '/wiki/api/v2/spaces/7/pages?limit=250': [
      {
        results: [wiki('2', 'Blades', '1')],
        _links: { next: '/wiki/api/v2/spaces/7/pages?limit=250&cursor=c' },
      },
    ],
    '/wiki/api/v2/spaces/7/pages?limit=250&cursor=c': [{ results: [wiki('1', 'Rotor', 'gone')], _links: {} }],
  });
  const call = "confluence('acme.atlassian.net')";
  const built = await site('confluence', call, 'confluence/pages space=PUMP').build({ transport });
  assert.deepEqual([built.errors, built.warnings], [[], []]);
  const [rotor] = built.card('rotor#all', 'internal')!.cards;
  assert.equal(rotor!.url, 'https://acme.atlassian.net/wiki/spaces/PUMP/pages/1');
  assert.equal(rotor!.cards[0]!.title, 'Blades');
});

test('JUnit: a test proves a promise', async () => {
  const report = `<?xml version="1.0"?><testsuite name="rotor">
    <testcase classname="rotor" name="speed &gt; 3000" time="0.2"/>
    <testcase classname="rotor" name="noise" time="1.5"><properties><property name="proves" value="rotor.md#quiet"/></properties>
      <failure message="62 dB > 60">...</failure></testcase>
    <testcase classname="rotor" name="noise" time="1.4"/>
    <testcase classname="rotor" name="ice" time="0"><skipped/></testcase></testsuite>`;
  const built = await site('junit', 'junit', 'junit/results files=out-of-tests/*.xml', {
    'out-of-tests/rotor.xml': report,
    'docs/rotor.md': page(`# The rotor

<!-- @promise #quiet access=public -->
## It is quiet

<!-- @junit/results #all files=out-of-tests/*.xml -->
[All](https://all.example)`),
  }).build();
  assert.deepEqual([built.errors, built.warnings], [[], []]);
  assert.deepEqual(
    built.card('rotor#all', 'internal')!.cards.map(card => [card.title, card.state!.name]),
    [
      ['speed > 3000', 'passed'],
      ['noise', 'failed'],
      ['ice', 'not run'],
    ],
  );
  assert.equal(built.card('rotor#quiet')!.state!.label, 'Broken');
});
