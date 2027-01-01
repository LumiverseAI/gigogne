// The names of a site: what each extension brings, under the name the site gives it.
import { existsSync } from 'node:fs';
import { basics } from '../basics/index.ts';
import type { Drawing, Extension, Kind, Site, Source } from '../index.ts';
import { mistakesBetween } from '../search.ts';
import { moduleFile } from './module-file.ts';
import type { Report, Tell } from './report.ts';
import { onlyKeys } from './values.ts';

// biome-ignore lint/suspicious/noExplicitAny: each kind has its own fields and states.
export type AnyKind = Kind<any, any>;

/** What one name means. A source and a kind may share a name: the place of a mark says which is meant. */
export interface Named {
  extension: string;
  name: string;
  source?: Source;
  kind?: AnyKind;
  drawing?: Drawing;
}
export type NamedKind = Named & { kind: AnyKind };
export type NamedSource = Named & { source: Source };
export type NamedDrawing = Named & { drawing: Drawing };
type Door = 'source' | 'kind' | 'drawing';
type Rule = NonNullable<Extension['rules']>[number];

export const fullName = (named: Named) => `${named.extension}/${named.name}`;

/** The extension that ships with Gigogne. */
export const BASICS = 'basics';
/** A card of no kind: a section of a page. */
export const PLAIN: NamedKind = { extension: BASICS, name: 'plain', kind: {} };

/** The words of a mark and of the head of a page that belong to the core, today or one day. */
const RESERVED = ['access', 'draw', 'state', 'kind', 'id', 'asks', 'draft', 'for', 'every', 'language'];
const SITE_KEYS = ['title', 'language', 'extensions', 'hosts', 'groups', 'choices', 'colors'];

/** What closes a thing, in the words of everybody. */
const LOCKS = ['internal', 'private', 'draft', 'hidden', 'secret', 'confidential', 'not public'];

const isLanguage = (name: unknown) => {
  try {
    return typeof name === 'string' && !!Intl.getCanonicalLocales(name)[0];
  } catch {
    return false;
  }
};
const isHost = (name: string) => URL.parse(`https://${name}`)?.host === name;

export class Names {
  /** What an author may write alone in a comment, "internal", to close a thing: it is not enough. */
  readonly locks: ReadonlySet<string>;
  readonly rules: { extension: string; rule: Rule }[] = [];
  readonly #all = new Map<string, Named>([[fullName(PLAIN), PLAIN]]);
  readonly #report: Report;

  constructor(site: Site, report: Report) {
    this.#report = report;
    const groups = Object.keys(site.groups ?? {}).map(group => group.toLowerCase());
    this.locks = new Set([...LOCKS, ...groups]);
    onlyKeys('a site', site, SITE_KEYS, m => report.broke('gigogne.config', m));
    if (typeof site.title !== 'string' || !site.title) report.broke('gigogne.config', 'a site needs a title');
    if (site.language !== undefined && !isLanguage(site.language))
      report.broke(
        'gigogne.config',
        `"${site.language}" is no language: write it as a browser does, "fr" or "pt-BR"`,
      );
    for (const host of Object.keys(site.hosts ?? {}))
      if (!isHost(host)) report.broke('hosts', `"${host}" is no host: write it alone, "acme.atlassian.net"`);
    this.#addExtension(BASICS, basics);
    for (const [name, extension] of Object.entries(site.extensions ?? {})) {
      if (name === BASICS || !/^[\w-]+$/.test(name)) report.broke(name, 'an extension cannot have this name');
      else this.#addExtension(name, extension);
    }
  }

  get drawings(): NamedDrawing[] {
    return [...this.#all.values()].filter((n): n is NamedDrawing => !!n.drawing);
  }

  /** The full names of a kind: one extension may be there twice, under two names. */
  namesOfKind(kind: AnyKind): string[] {
    return [...this.#all.values()].filter(n => n.kind === kind).map(fullName);
  }

  /**
   * "jira/tickets", or "tickets" when only one extension has it. A name of an extension of the site hides one that
   * ships with Gigogne. A text is the reason why nothing was found.
   */
  find(name: string, door: 'kind'): NamedKind | string;
  find(name: string, door: 'source'): NamedSource | string;
  find(name: string, door: 'drawing'): NamedDrawing | string;
  find(name: string, door?: Door): Named | string;
  find(name: string, door?: Door): Named | string {
    const fits = (n: Named) => !door || !!n[door];
    const exact = this.#all.get(name);
    if (exact && fits(exact)) return exact;
    const same = [...this.#all.values()].filter(n => n.name === name && fits(n));
    const own = same.filter(n => n.extension !== BASICS);
    const found = own.length ? own : same;
    if (found.length > 1) return `"${name}" could be ${found.map(fullName).join(' or ')}: write which`;
    return found[0] ?? `nothing is called "${name}"${this.#suggest(name, fits)}`;
  }

  /** The name of a drawing outside the company, where nobody learns which extension made it. */
  outside(drawing: NamedDrawing): string {
    const same = this.drawings.filter(({ name }) => name === drawing.name).map(fullName);
    const rank = same.indexOf(fullName(drawing));
    return rank ? `${drawing.name} ${rank + 1}` : drawing.name;
  }

  /** The drawing that every card of this kind has. */
  drawingOf({ extension, kind }: NamedKind): NamedDrawing | undefined {
    return this.drawings.find(d => d.extension === extension && d.name === kind.drawing);
  }

  /** The drawing that an author asks for, if they ask for one. */
  drawing(name: string | undefined, tell: Tell): NamedDrawing | undefined {
    const drawing = name === undefined ? undefined : this.find(name, 'drawing');
    if (typeof drawing !== 'string') return drawing;
    tell(drawing);
    return undefined;
  }

  /** The kind of a card that a source brings: one of its own extension, then one that ships with Gigogne. */
  kindFor(extension: string, name = PLAIN.name): NamedKind | undefined {
    const candidates = [`${extension}/${name}`, `${BASICS}/${name}`].map(n => this.#all.get(n));
    return candidates.find((n): n is NamedKind => !!n?.kind);
  }

  /** Is it the name of a source, of a kind or of a drawing? Capitals do not count. */
  knows(name: string): boolean {
    const written = name.toLowerCase();
    return [...this.#all.values()].some(n => [n.name, fullName(n)].some(k => k.toLowerCase() === written));
  }

  /** The names that look like this one. */
  near(name: string, fits: (n: Named) => boolean = () => true): string[] {
    const written = name.split('/').at(-1)!.toLowerCase();
    const allowed = written.length > 4 ? 2 : 1;
    const isNear = ({ name }: Named) =>
      name.toLowerCase().startsWith(written) || mistakesBetween(written, name.toLowerCase()) <= allowed;
    return [...this.#all.values()].filter(n => fits(n) && isNear(n)).map(fullName);
  }

  #suggest(name: string, fits: (n: Named) => boolean): string {
    const near = this.near(name, fits);
    return near.length ? `: perhaps ${near.join(', ')}` : '';
  }

  #addExtension(name: string, extension: Extension) {
    const broke = (at: string) => (message: string) => this.#report.broke(at, message);
    if (!extension || typeof extension !== 'object') {
      broke(name)('it is no extension: is it exported under this name?');
      return;
    }
    if ((extension as { api?: number }).api !== 1)
      broke(name)('it is not made with defineExtension, or for another version of the API');
    onlyKeys('an extension', extension, ['api', 'sources', 'kinds', 'rules', 'drawings'], broke(name));

    for (const [n, source] of Object.entries(extension.sources ?? {})) {
      onlyKeys('a source', source, ['options', 'read'], broke(`${name}/${n}`));
      this.#add(name, n, { source }, source.options);
    }
    for (const [n, kind] of Object.entries(extension.kinds ?? {})) {
      const tell = broke(`${name}/${n}`);
      const fields = Object.keys(kind.fields ?? {});
      onlyKeys('a kind', kind, ['fields', 'states', 'state', 'published', 'look', 'drawing'], tell);
      for (const p of kind.published ?? [])
        if (!['state', 'url', 'names', ...fields].includes(p))
          tell(`it publishes "${p}", which is none of its fields`);
      if (kind.drawing && !extension.drawings?.[kind.drawing])
        tell(`its extension has no drawing "${kind.drawing}"`);
      this.#add(name, n, { kind }, fields);
    }
    for (const [n, drawing] of Object.entries(extension.drawings ?? {})) {
      const tell = broke(`${name}/${n}`);
      onlyKeys('a drawing', drawing, ['file', 'columns'], tell);
      if (!(drawing.file instanceof URL) || !existsSync(moduleFile(drawing.file)))
        tell("its file is not there: write file: new URL('./lanes.browser.ts', import.meta.url)");
      this.#add(name, n, { drawing });
    }
    for (const rule of extension.rules ?? []) this.rules.push({ extension: name, rule });
  }

  #add(extension: string, name: string, what: Partial<Named>, words: string[] = []) {
    const full = `${extension}/${name}`;
    for (const word of words)
      if (RESERVED.includes(word))
        this.#report.broke(full, `"${word}" is a word of the core: use another one`);
    this.#all.set(full, { ...this.#all.get(full), extension, name, ...what });
  }
}
