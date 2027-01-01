// What a build keeps for the next one, in .gigogne/: the last whole answer of each source, and the files of the cards.
// Hidden cards are there too: this folder never leaves the machine.
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, extname } from 'node:path';
import type { Card } from '../index.ts';

export interface Answer {
  /** When it was read. */
  at: string;
  cards: Card[];
}

export const STORE = '.gigogne';
const digest = (data: string | Uint8Array) => createHash('sha256').update(data).digest('hex').slice(0, 12);

/** What a browser only shows, and never runs. */
const PICTURES = ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.avif', '.mp4', '.webm'];
const PAPERS = [
  '.pdf',
  '.txt',
  '.log',
  '.csv',
  '.json',
  '.zip',
  '.docx',
  '.xlsx',
  '.pptx',
  '.odt',
  '.ods',
  '.mp3',
];
const SAFE = [...PICTURES.filter(end => end !== '.svg'), ...PAPERS];
export const isPicture = (file: string): boolean => PICTURES.includes(extname(file).toLowerCase());
export const isFilm = (file: string): boolean => /\.(mp4|webm)$/i.test(file);

/** The address of a stored file, as it stands in the text of a card. */
const FILE = /files\/[0-9a-f]{12}(\.\w+)?/g;
export const isStoredFile = (url: string): boolean => /^files\/[0-9a-f]{12}(\.\w+)?$/.test(url);
export const storedFilesIn = (text: string): string[] => [...new Set(text.match(FILE) ?? [])];

export class Store {
  readonly folder: string;

  constructor(project: string) {
    this.folder = `${project}/${STORE}`;
  }

  /** The name of the answer to one question. */
  answerFile(source: string, options: Record<string, string>): string {
    return `${source.replaceAll('/', '-')}-${digest(JSON.stringify([source, options]))}.json`;
  }

  /** Nothing either when the file was cut, by a machine that stopped: the source is then asked again. */
  lastAnswer(file: string): Answer | undefined {
    try {
      const answer: Answer = JSON.parse(readFileSync(`${this.folder}/${file}`, 'utf8'));
      return Array.isArray(answer?.cards) && typeof answer.at === 'string' ? answer : undefined;
    } catch {
      return undefined;
    }
  }

  keepAnswer(file: string, answer: Answer) {
    this.write(file, JSON.stringify(answer));
  }

  /**
   * `isBrought`: it comes with a card of a source. A page or a drawing of somebody else could run as if it were this
   * site: such a file is kept to be downloaded, not shown.
   */
  keepFile(name: string, bytes: Uint8Array, isBrought = false): string {
    const end = extname(name)
      .toLowerCase()
      .replace(/[^.\w]/g, '');
    const file = `files/${digest(bytes)}${isBrought && !SAFE.includes(end) ? '.bin' : end}`;
    this.write(file, bytes);
    return file;
  }

  copyFile(file: string, to: string) {
    if (existsSync(`${this.folder}/${file}`)) copyFileSync(`${this.folder}/${file}`, to);
  }

  write(file: string, data: string | Uint8Array) {
    const path = `${this.folder}/${file}`;
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(`${this.folder}/.gitignore`, '*\n');
    writeFileSync(path, data);
  }
}
