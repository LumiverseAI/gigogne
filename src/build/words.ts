// The words that ship with Gigogne, in the languages it knows.
const WORDS: Record<string, Record<string, string>> = {
  fr: {
    issue: 'défaut connu',
    since: 'depuis',
    ticket: 'ticket',
    planned: 'prévu',
    expected: 'attendu en',
    promise: 'promesse',
    kept: 'tenue',
    broken: 'pas tenue',
    'not tested': 'pas testée',
    test: 'test',
    result: 'résultat',
    passed: 'réussi',
    failed: 'raté',
    'not run': 'pas joué',
    proves: 'prouve',
    took: 'durée',
    on: 'le',
    who: 'qui',
    when: 'quand',
    count: 'nombre',
    summary: 'résumé',
  },
};

/**
 * A name as the reader sees it: `due-date` reads "Due date". `ours`: it ships with Gigogne, so it is translated. The
 * names of an extension are shown as its author wrote them.
 */
export function labelOf(name: string, language: string, ours = false): string {
  const word = (ours && WORDS[language]?.[name]) || name.replaceAll('-', ' ');
  return word.charAt(0).toUpperCase() + word.slice(1);
}
