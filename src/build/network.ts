// The network, as an extension has it: the hosts of the site and no other, by https, with a password it never sees.
import type { Site } from '../index.ts';

/** What the core needs of the network. A test brings its own. */
export interface Transport {
  fetch(url: string, init: RequestInit): Promise<Response>;
  sleep(ms: number): Promise<void>;
  env: Record<string, string | undefined>;
}

export const realTransport: Transport = {
  fetch: (url, init) => fetch(url, init),
  sleep: ms => new Promise(done => setTimeout(done, ms)),
  env: process.env,
};

const ANSWER_MS = 30_000;
const MOVES = 8;
const TRIES = 4;
const LONGEST_WAIT_S = 60;

export interface CallInit {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
}

export class Network {
  readonly #hosts: Record<string, Record<string, string>>;
  readonly #transport: Transport;

  constructor(hosts: Site['hosts'], transport: Transport) {
    this.#hosts = hosts ?? {};
    this.#transport = transport;
  }

  /** Follows the moves itself: each new address is checked too, and a password only goes to its own host. */
  async call(address: string, init: CallInit = {}): Promise<Response> {
    let url = new URL(address);
    let { method = 'GET', body } = init;
    for (let move = 0; move < MOVES; ++move) {
      const answer = await this.#patiently(url, { method, body, headers: init.headers });
      const next = answer.status >= 300 && answer.status < 400 && answer.headers.get('location');
      if (!next) return answer;
      url = new URL(next, url);
      if (answer.status === 303 || (answer.status < 303 && method === 'POST'))
        [method, body] = ['GET', undefined];
    }
    throw Error('it is sent from one address to another, without end');
  }

  /** Waits as long as the service asks when it is too busy, then tries again. */
  async #patiently(url: URL, init: CallInit): Promise<Response> {
    for (let tries = 1; ; ++tries) {
      const answer = await this.#transport.fetch(url.href, {
        ...init,
        headers: this.#headers(url, init.headers),
        redirect: 'manual',
        signal: AbortSignal.timeout(ANSWER_MS),
      });
      if (!isBusy(answer) || tries === TRIES) return answer;
      const asked = Number(answer.headers.get('retry-after') ?? 2 ** tries);
      await this.#transport.sleep(
        Math.min(Number.isFinite(asked) ? asked : 2 ** tries, LONGEST_WAIT_S) * 1000,
      );
    }
  }

  #headers(url: URL, given: Record<string, string> = {}): Headers {
    if (!Object.hasOwn(this.#hosts, url.host)) throw Error(`"${url.host}" is not in the hosts of the site`);
    if (url.protocol !== 'https:') throw Error(`"${url.host}" must be called by https`);
    const headers = new Headers(given);
    for (const [name, value] of Object.entries(this.#hosts[url.host]!)) {
      const secret = this.#withSecrets(value);
      try {
        headers.set(name, secret);
      } catch {
        // The reason would quote the password.
        throw Error(`the header "${name}" of "${url.host}" holds a letter that no header may hold`);
      }
    }
    return headers;
  }

  /** "Basic $USER:$TOKEN" is written the way a server wants it. */
  #withSecrets(value: string): string {
    const text = value.replace(/\$(\w+)/g, (_, name: string) => {
      const secret = this.#transport.env[name]?.trim();
      if (!secret) throw Error(`the environment has no ${name}`);
      return secret;
    });
    return text.startsWith('Basic ') ? `Basic ${Buffer.from(text.slice(6)).toString('base64')}` : text;
  }
}

function isBusy({ status, headers }: Response): boolean {
  if (status === 429 || status === 503) return true;
  return status === 403 && (headers.has('retry-after') || headers.get('x-ratelimit-remaining') === '0');
}
