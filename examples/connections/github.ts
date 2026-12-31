// The open issues of a GitHub repository.
//
//   hosts:    'api.github.com': { authorization: 'Bearer $GITHUB_TOKEN' }
//   on a page: <!-- @github/issues repo=owner/name access=public -->
import { type Card, defineExtension, type ReadContext } from 'gigogne';

const API = 'https://api.github.com';

interface Issue {
  number: number;
  title: string;
  body: string | null;
  html_url: string;
  updated_at: string;
  labels: { name: string }[];
  /** GitHub counts a pull request as an issue. */
  pull_request?: object;
}

async function ask(url: string, ctx: ReadContext): Promise<Response> {
  const answer = await ctx.fetch(url, { headers: { accept: 'application/vnd.github+json' } });
  if (!answer.ok) throw Error(`GitHub answers ${answer.status}`);
  return answer;
}

async function everyPage<T>(first: string, ctx: ReadContext): Promise<T[]> {
  const all: T[] = [];
  for (let url: string | undefined = first; url; ) {
    const answer = await ask(url, ctx);
    all.push(...((await answer.json()) as T[]));
    url = /<([^>]+)>; rel="next"/.exec(answer.headers.get('link') ?? '')?.[1];
  }
  return all;
}

export const github = defineExtension({
  kinds: {
    // Not "issue": it would hide the kind of this name that comes with Gigogne.
    ticket: {
      fields: { labels: 'text', changed: 'date' },
      published: ['labels', 'changed', 'url'],
      look: 'alert',
    },
  },
  sources: {
    issues: {
      options: ['repo'],
      async read({ repo }, ctx) {
        const repository = (await (await ask(`${API}/repos/${repo}`, ctx)).json()) as { private: boolean };
        const issues = await everyPage<Issue>(`${API}/repos/${repo}/issues?state=open&per_page=100`, ctx);
        return issues
          .filter(issue => !issue.pull_request)
          .map(
            (issue): Card => ({
              id: String(issue.number),
              kind: 'ticket',
              title: issue.title,
              body: issue.body ?? '',
              url: issue.html_url,
              fields: { labels: issue.labels.map(label => label.name).join(', '), changed: issue.updated_at },
              // What anybody reads on GitHub, anybody may read here.
              access: repository.private ? 'internal' : 'public',
            }),
          );
      },
    },
  },
});
