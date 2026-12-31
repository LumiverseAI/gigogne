// The pages of a Confluence space, one inside the other as they are there. Their words stay in Confluence: the search
// finds a page by its title, and a click opens it.
//
//   extensions: { confluence: confluence('acme.atlassian.net') }
//   hosts:      'acme.atlassian.net': { authorization: 'Basic $JIRA_USER:$JIRA_TOKEN' }
//   on a page:  <!-- @confluence/pages space=PUMP -->
import { type Card, defineExtension, type ReadContext } from 'gigogne';

interface Page {
  id: string;
  title: string;
  parentId: string | null;
  _links: { webui: string };
}
interface Answer<T> {
  results: T[];
  _links: { next?: string };
}

async function everyPage<T>(host: string, path: string, ctx: ReadContext): Promise<T[]> {
  const all: T[] = [];
  for (let next: string | undefined = path; next; ) {
    const answer = await ctx.fetch(`https://${host}${next}`);
    if (!answer.ok) throw Error(`Confluence answers ${answer.status}`);
    const { results, _links } = (await answer.json()) as Answer<T>;
    all.push(...results);
    next = _links.next;
  }
  return all;
}

export const confluence = (host: string) =>
  defineExtension({
    sources: {
      pages: {
        options: ['space'],
        async read({ space }, ctx) {
          const [found] = await everyPage<{ id: string }>(host, `/wiki/api/v2/spaces?keys=${space}`, ctx);
          if (!found) throw Error(`Confluence has no space "${space}"`);
          const pages = await everyPage<Page>(host, `/wiki/api/v2/spaces/${found.id}/pages?limit=250`, ctx);

          const known = new Set(pages.map(page => page.id));
          const inside = Map.groupBy(pages, ({ parentId }) => (known.has(parentId ?? '') ? parentId : null));
          const cardsIn = (parent: string | null): Card[] =>
            (inside.get(parent) ?? []).map(({ id, title, _links }) => ({
              id,
              title,
              url: `https://${host}/wiki${_links.webui}`,
              cards: cardsIn(id),
            }));
          return cardsIn(null);
        },
      },
    },
  });
