import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makeSearch, matchingParts, mistakesBetween } from '../src/search.ts';

const card = (title: string, summary = '', body = '', weight = 1) => ({
  title,
  summary,
  body,
  names: '',
  weight,
});
const search = makeSearch([
  card('Drain the boiler', 'Before you move the machine.', 'Turn the valve, and wait.'),
  card('The grinder', 'It cuts the beans.', 'Clean it each week: the boiler is not concerned.'),
  card('Réglage de la mouture', 'Une vis règle la finesse.'),
  card('PlacedRows', 'The rows that the scene has.'),
]);
const first = (question: string) => search(question)[0]?.title;

test('a question finds its card', () => {
  assert.equal(first('how do I drain the boiler?'), 'Drain the boiler');
  assert.equal(first('grind'), 'The grinder', 'the first letters are enough');
  assert.equal(first('reglage'), 'Réglage de la mouture', 'an accent does not count');
  assert.equal(first('boilre'), 'Drain the boiler', 'nor does a mistake');
  assert.equal(first('rows'), 'PlacedRows', 'nor capitals in the middle of a name');
  assert.deepEqual(search('unicorn'), []);
  assert.deepEqual(search(''), []);
});

test('the words found are shown', () => {
  const parts = matchingParts('Drain the boiler', 'the boil');
  assert.deepEqual(
    parts.filter(part => part.isMatch).map(part => part.text),
    ['boiler'],
  );
  assert.equal(parts.map(part => part.text).join(''), 'Drain the boiler');
});

test('mistakes are counted', () => {
  assert.equal(mistakesBetween('issue', 'isue'), 1);
  assert.equal(mistakesBetween('boiler', 'boiler'), 0);
  assert.equal(mistakesBetween('a', 'abcd'), Number.POSITIVE_INFINITY);
});
