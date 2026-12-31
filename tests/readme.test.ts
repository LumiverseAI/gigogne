// What the README and the documentation show must work as it is written.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { TestSite } from './site.ts';

const ROOT = `${import.meta.dirname}/..`;
/** The pieces of code of a file, of one language. */
const codeIn = (file: string, language: string): string[] =>
  [...readFileSync(`${ROOT}/${file}`, 'utf8').matchAll(/^```(\w+)\n([\s\S]*?)^```$/gm)]
    .filter(match => match[1] === language)
    .map(match => match[2]!);

test('the page of the README shows to each what it says', async () => {
  const [config] = codeIn('README.md', 'ts');
  const [index] = codeIn('README.md', 'md');
  const { errors, cardsFor } = await new TestSite({
    'gigogne.config.ts': config!,
    'docs/index.md': index!,
  }).build();
  assert.deepEqual(errors, []);
  const titles = (audience: string) => cardsFor(audience).map(card => card.title);
  assert.deepEqual(titles('public'), ['The coffee machine', 'It whistles in the morning']);
  assert.deepEqual(titles('internal'), [
    'The coffee machine',
    'It whistles in the morning',
    'A quieter pump',
  ]);
});

test('the extensions of the README and of the documentation have the right types', async () => {
  const files = ['README.md', 'docs/connect.md'].map(file => {
    const code = codeIn(file, 'ts').find(text => text.includes('defineExtension'));
    return [`${file.replace(/\W/g, '-')}.ts`, code!];
  });
  const { folder } = new TestSite(Object.fromEntries(files));
  const options = '--noEmit --strict --target es2024 --module nodenext --types node'.split(' ');
  const conditions = ['--customConditions', 'gigogne:source', '--allowImportingTsExtensions'];
  const tsc = [`${ROOT}/node_modules/typescript/bin/tsc`, '--ignoreConfig', ...options, ...conditions];
  const names = files.map(([name]) => `${folder}/${name}`);
  await promisify(execFile)(process.execPath, [...tsc, ...names]).catch(error => assert.fail(error.stdout));
});
