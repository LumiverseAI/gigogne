import assert from 'node:assert/strict';
import { type ChildProcess, spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { after, describe, test } from 'node:test';
import { page, TestSite } from './site.ts';

const MAIN = ['--conditions=gigogne:source', `${import.meta.dirname}/../src/cli/main.ts`];
const { CI: _, ...QUIET } = process.env;
/** Runs one command to its end. */
const run = (site: TestSite, args: string[], env: object = {}) =>
  new Promise<{ status: number | null; says: string }>(resolve => {
    const child = spawn(process.execPath, [...MAIN, ...args, '--site', site.folder], {
      env: { ...QUIET, ...env },
    });
    let says = '';
    for (const stream of [child.stdout, child.stderr])
      stream.setEncoding('utf8').on('data', part => {
        says += part;
      });
    child.on('close', status => resolve({ status, says }));
  });

// Four commands at a time.
describe('the commands', { concurrency: 4 }, () => {
  test('check says that all is well, and writes no site', async () => {
    const site = new TestSite({ 'docs/rotor.md': page('# The rotor') });
    assert.deepEqual(await run(site, ['check']), { status: 0, says: '2 cards, all is well\n' });
    assert.ok(!existsSync(`${site.folder}/out`));
  });

  test('check fails on a mistake; build makes the site all the same', async () => {
    const site = new TestSite({ 'docs/rotor.md': page('# The rotor\n\nSee [the blade](blade.md).') });
    const checked = await run(site, ['check']);
    assert.equal(checked.status, 1);
    assert.match(checked.says, /^1 errors\n {2}docs\/rotor.md: .*blade.md/);
    assert.equal((await run(site, ['build'])).status, 0);
    assert.ok(existsSync(`${site.folder}/out/public/index.html`));
  });

  test('the site that was built is read by the other commands', async () => {
    const site = new TestSite({
      'docs/rotor.md': page('# The rotor\n\nIt turns.'),
      'docs/margin.md': '# Our margin\n\nForty percent.',
    });
    assert.match((await run(site, ['tree'])).says, /there is no .*site.json: run gigogne build first/);
    await run(site, ['build']);
    assert.equal(
      (await run(site, ['tree'])).says,
      'Rotor works   /\n  Our margin   margin\n  The rotor   rotor\n',
    );
    assert.equal(
      (await run(site, ['tree', '--as', 'public'])).says,
      'Rotor works   /\n  The rotor   rotor\n',
    );
    assert.equal((await run(site, ['text', 'rotor'])).says, '# The rotor\n\nIt turns.\n');
    assert.equal((await run(site, ['find', 'percent'])).says, 'Our margin   margin\n');
    assert.equal((await run(site, ['find', 'percent', '--as', 'public'])).says, 'nothing found\n');
  });

  test('build says which cards are new to the public', async () => {
    const site = new TestSite({ 'docs/rotor.md': '# The rotor' });
    await run(site, ['build']);
    site.write({ 'docs/rotor.md': page('# The rotor') });
    assert.match((await run(site, ['build'])).says, /1 cards new to the public\n {2}rotor: The rotor/);
  });

  test('the log of a build machine quotes no hidden card', async () => {
    const site = new TestSite({ 'docs/margin.md': '# Our margin\n\nSee [the sale](sale-to-acme.md).' });
    const { says } = await run(site, ['build'], { CI: 'true' });
    assert.match(says, /1 things to put right: .*, in .gigogne\/report.txt/);
    assert.ok(!says.includes('acme'));
    assert.match(readFileSync(`${site.folder}/.gigogne/report.txt`, 'utf8'), /sale-to-acme/);
  });

  test('there, check says the mistakes of the pages, and build the name of no partner', async () => {
    const site = new TestSite({
      'gigogne.config.ts': `import { defineSite } from 'gigogne';
export default defineSite({ title: 'Rotor works', groups: { acme: 'outside' } });`,
      'docs/rotor.md': page('# The rotor\n\nSee [the blade](blade.md).'),
    });
    assert.match((await run(site, ['check'], { CI: 'true' })).says, /blade.md" leads nowhere/);
    const { says } = await run(site, ['build'], { CI: 'true' });
    assert.match(says, /out\/public: 2 cards/);
    assert.ok(!says.includes('acme'));
  });

  test('what is typed wrong is said in one line', async () => {
    const site = new TestSite({});
    for (const [args, message] of [
      [['build', '--ofline'], /^gigogne: Unknown option '--ofline'.*\n$/],
      [['dev', '--port', 'abc'], /^gigogne dev: "abc" is no port\n$/],
    ] as const) {
      const { status, says } = await run(site, [...args]);
      assert.equal(status, 1);
      assert.match(says, message);
    }
  });

  test('a finished site that was cut does not stop the next build', async () => {
    const site = new TestSite({});
    await run(site, ['build']);
    writeFileSync(`${site.folder}/out/public/site.json`, '{"gigogne":1');
    assert.equal((await run(site, ['build'])).status, 0);
    assert.equal((await run(site, ['tree', '--as', 'public'])).says, 'Rotor works   /\n');
  });

  test('a folder that somebody else made is not emptied', async () => {
    const site = new TestSite({});
    mkdirSync(`${site.folder}/out`);
    writeFileSync(`${site.folder}/out/photo.txt`, 'mine');
    const { status, says } = await run(site, ['build']);
    assert.equal(status, 1);
    assert.match(says, /out holds files that gigogne did not make/);
    assert.equal(readFileSync(`${site.folder}/out/photo.txt`, 'utf8'), 'mine');
  });

  test('a word that is no command gets the help', async () => {
    const site = new TestSite({});
    assert.equal((await run(site, ['bild'])).status, 1);
    assert.match((await run(site, ['--help'])).says, /gigogne check/);
  });
});

const PORT = 4397;
const servers: ChildProcess[] = [];
after(() => {
  for (const server of servers) server.kill();
});
const get = (path: string, host = `localhost:${PORT}`) =>
  new Promise<{ status: number; body: string }>((resolve, reject) => {
    const asked = request({ host: '127.0.0.1', port: PORT, path, headers: { host } }, answer => {
      let body = '';
      answer.on('data', part => {
        body += part;
      });
      answer.on('end', () => resolve({ status: answer.statusCode!, body }));
    });
    asked.on('error', reject).end();
  });
const until = async (isTrue: () => Promise<boolean>) => {
  for (let i = 0; i < 100; ++i) {
    if (await isTrue().catch(() => false)) return;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.fail('it did not come in ten seconds');
};

test('dev shows the site, makes it again on a change, and answers only this machine', async () => {
  const site = new TestSite({ 'docs/rotor.md': page('# The rotor\n\nIt turns.') });
  const args = [...MAIN, 'dev', '--port', String(PORT), '--site', site.folder];
  servers.push(spawn(process.execPath, args, { stdio: 'ignore', env: QUIET }));
  await until(async () => (await get('/')).body.includes('It turns.'));
  assert.match((await get('/')).body, /new EventSource\('\/gigogne-events'\)/);

  assert.equal((await get('/', 'spy.example')).status, 403);
  for (const path of [
    '/../internal/site.json/',
    '/%2e%2e/%2e%2e/gigogne.config.ts',
    '/..%5c..%5cgigogne.config.ts',
    '/%',
    '//',
  ])
    assert.equal((await get(path)).status, 404, path);

  const out = `${site.folder}/out/public/index.html`;
  const makeAgain = async () => {
    const before = statSync(out).mtimeMs;
    // A file that changes nothing that one sees.
    site.write({ 'notes.txt': 'To do.' });
    await until(async () => statSync(out).mtimeMs !== before);
  };
  // The page is there a little before its build has ended, and the next build begins after that.
  await makeAgain();
  const loads: string[] = [];
  const reader = request({ host: '127.0.0.1', port: PORT, path: '/gigogne-events' }, response =>
    response.on('data', async piece => {
      if (`${piece}`.includes('data: made')) loads.push((await get('/')).body);
    }),
  );
  reader.end();
  await once(reader, 'response');
  await makeAgain();

  site.write({ 'docs/rotor.md': page('# The rotor\n\nIt stopped.') });
  await until(async () => loads.length > 0);
  assert.match(loads[0]!, /It stopped\./, 'the page was loaded again for nothing');
  reader.destroy();
});
