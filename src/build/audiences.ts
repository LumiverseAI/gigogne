// Who may see a card. There is one finished site for each audience: the public, each partner, the company, and each
// part of the company.
import type { Site } from '../index.ts';
import type { Report } from './report.ts';

export const PUBLIC = 'public';
export const INTERNAL = 'internal';
/** Written as the access of a card that nobody may see, the company neither. */
export const NOBODY = 'nobody';

export class Audiences {
  /** The company as a whole, then each of its parts. */
  readonly company: string[];
  readonly all: string[];
  /**
   * Who may see a card in doubt. When a part of the company has cards of its own, the card may be one of them: then
   * nobody.
   */
  readonly inDoubt: ReadonlySet<string>;
  readonly #groups: Record<string, 'inside' | 'outside'>;

  constructor(site: Site, report: Report) {
    this.#groups = site.groups ?? {};
    // Each has a folder, and for some machines "Acme" and "acme" are the same one.
    const taken = new Set([PUBLIC, INTERNAL, NOBODY]);
    for (const [group, side] of Object.entries(this.#groups)) {
      if (!/^[\w-]+$/.test(group) || taken.has(group.toLowerCase()))
        report.broke('groups', `a group cannot be called "${group}"`);
      taken.add(group.toLowerCase());
      if (side !== 'inside' && side !== 'outside')
        report.broke('groups', `"${group}" is "${side}": write inside or outside`);
    }
    const on = (side: string) => Object.keys(this.#groups).filter(group => this.#groups[group] === side);
    this.company = [INTERNAL, ...on('inside')];
    this.all = [PUBLIC, ...on('outside'), ...this.company];
    this.inDoubt = new Set(this.company.length > 1 ? [] : this.company);
  }

  knows(name: string): boolean {
    return this.all.includes(name);
  }

  isCompany(audience: string): boolean {
    return this.company.includes(audience);
  }

  /**
   * Everybody meant by the word `access`. Nothing written: the company. A partner: the partner and the company. A
   * part of the company: that part only and, beside a partner, that part and the partner.
   */
  meantBy(access: string[]): Set<string> {
    if (access.includes(NOBODY)) return new Set();
    const known = access.filter(name => this.knows(name));
    if (!known.length) return new Set(this.company);
    const namesAPart = known.some(name => this.#groups[name] === 'inside');
    return new Set(
      known.flatMap(name => {
        if (name === PUBLIC) return this.all;
        if (name === INTERNAL) return this.company;
        return this.#groups[name] === 'inside' || namesAPart ? [name] : [name, ...this.company];
      }),
    );
  }
}
