// What a build has to say to its author.

export interface Message {
  /** The file and the line, or the name of an extension. */
  at: string;
  message: string;
}

/** Says one thing about a place that the caller knows. */
export type Tell = (message: string) => void;

export class Report {
  /** The site itself cannot be read, its settings or an extension: nothing can be made. */
  readonly broken: Message[] = [];
  /** What an author wrote is wrong: `check` fails. `build` goes on, and what is in doubt stays inside. */
  readonly errors: Message[] = [];
  /** What a service answered is wrong: nobody stops. */
  readonly warnings: Message[] = [];

  broke(at: string, message: string) {
    add(this.broken, at, message);
  }
  error(at: string, message: string) {
    add(this.errors, at, message);
  }
  warn(at: string, message: string) {
    add(this.warnings, at, message);
  }
}

/** Two audiences meet the same mistake: it is said once. */
function add(messages: Message[], at: string, message: string) {
  if (!messages.some(m => m.at === at && m.message === message)) messages.push({ at, message });
}
