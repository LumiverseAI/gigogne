// What the commands print.
import type { Built } from '../build/build.ts';
import type { Message, Report } from '../build/report.ts';
import { STORE, type Store } from '../build/store.ts';
import { everyCard, type Release, type ReleaseCard } from '../release.ts';

const SHOWN = 30;

/**
 * The log of a build machine may be read by anybody, and a message may quote a hidden card: there, the details go to a
 * file that stays.
 */
const isPublicLog = !!process.env.CI;
const REPORT = 'report.txt';

/**
 * `check`: true when all is well. What an author wrote wrong is said everywhere: it quotes the page, which the reader
 * of the log has too. A warning speaks of the cards of a source.
 */
export function sayCheck({ report, releases, store }: Built): boolean {
  const { broken, errors, warnings } = parts(report, 'errors');
  for (const part of [broken, errors]) print(part);
  if (isPublicLog) keep([warnings], store);
  else print(warnings);
  const isWell = !report.broken.length && !report.errors.length;
  const cards = new Set([...releases.values()].flatMap(({ card }) => everyCard(card).map(c => c.address)));
  if (isWell) console.log(`${cards.size} cards, all is well`);
  return isWell;
}

export function sayBuild({ report, store }: Built) {
  const all = Object.values(parts(report, 'things to put right: what is in doubt stays inside'));
  if (isPublicLog) keep(all, store);
  else for (const part of all) print(part);
}

export function sayReleases(releases: Map<string, Release>, publicBefore: Release | undefined) {
  // The name of a partner is nobody's business.
  const said = isPublicLog ? [...releases].filter(([audience]) => audience === 'public') : [...releases];
  for (const [audience, { card }] of said) console.log(`out/${audience}: ${everyCard(card).length} cards`);
  const known = new Set(publicBefore ? everyCard(publicBefore.card).map(card => card.address) : []);
  const published = releases.get('public');
  const fresh = published && publicBefore ? everyCard(published.card).filter(c => !known.has(c.address)) : [];
  print({
    title: 'cards new to the public',
    messages: fresh.map(c => ({ at: c.address, message: c.title })),
  });
}

export function sayTree(card: ReleaseCard, depth = 0) {
  const kind = [card.label, card.state?.label].filter(Boolean).join(', ');
  const old = card.brought?.old ? `, read on ${card.brought.at.slice(0, 10)}` : '';
  console.log(`${'  '.repeat(depth)}${card.title}${kind && ` (${kind}${old})`}   ${card.address || '/'}`);
  for (const inside of card.cards) sayTree(inside, depth + 1);
}

interface Part {
  title: string;
  messages: Message[];
}

const parts = (report: Report, errors: string) => ({
  broken: { title: 'errors: this site cannot be made', messages: report.broken },
  errors: { title: errors, messages: report.errors },
  warnings: { title: 'warnings', messages: report.warnings },
});

const line = ({ at, message }: Message) => `  ${at}: ${message}`;

function print({ title, messages }: Part) {
  if (!messages.length) return;
  console.log(`${messages.length} ${title}`);
  for (const message of messages.slice(0, SHOWN)) console.log(line(message));
  if (messages.length > SHOWN) console.log(`  and ${messages.length - SHOWN} more`);
}

/** Says how many there are, and keeps the rest beside the answers of the sources. */
function keep(all: Part[], store: Store) {
  const said = all.filter(({ messages }) => messages.length);
  store.write(
    REPORT,
    said.map(({ title, messages }) => [title, ...messages.map(line), ''].join('\n')).join('\n'),
  );
  for (const { title, messages } of said) console.log(`${messages.length} ${title}, in ${STORE}/${REPORT}`);
}
