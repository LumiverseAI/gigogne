// The tickets of a Jira project. One that has the label "public" may leave the company.
//
//   extensions: { jira: jira('acme.atlassian.net') }
//   hosts:      'acme.atlassian.net': { authorization: 'Basic $JIRA_USER:$JIRA_TOKEN' }
//   on a page:  <!-- @jira/tickets project=PUMP access=public -->
import { type Card, defineExtension } from 'gigogne';

interface Issue {
  key: string;
  fields: {
    summary: string;
    status: { statusCategory: { key: 'new' | 'indeterminate' | 'done' } };
    assignee: { displayName: string } | null;
    updated: string;
    labels: string[];
  };
}

/** Each team names its columns, and Jira sorts them all in these three. */
const STATES = { new: 'to do', indeterminate: 'doing', done: 'done' } as const;

export const jira = (host: string) =>
  defineExtension({
    kinds: {
      ticket: {
        states: { 'to do': 'empty', doing: 'half', done: 'full' },
        fields: { owner: 'text', changed: 'date' },
        // The owner, and the address of the ticket, stay inside.
        published: ['state', 'changed'],
      },
    },
    sources: {
      tickets: {
        options: ['project'],
        async read({ project }, ctx) {
          const cards: Card[] = [];
          let next: string | undefined;
          do {
            const query = new URLSearchParams({
              jql: `project = "${project}" ORDER BY key`,
              fields: 'summary,status,assignee,updated,labels',
              maxResults: '100',
              ...(next && { nextPageToken: next }),
            });
            const answer = await ctx.fetch(`https://${host}/rest/api/3/search/jql?${query}`);
            if (!answer.ok) throw Error(`Jira answers ${answer.status}`);
            const page = (await answer.json()) as { issues: Issue[]; nextPageToken?: string };
            for (const { key, fields } of page.issues)
              cards.push({
                id: key,
                kind: 'ticket',
                title: fields.summary,
                state: STATES[fields.status.statusCategory.key],
                url: `https://${host}/browse/${key}`,
                fields: { owner: fields.assignee?.displayName, changed: fields.updated },
                access: fields.labels.includes('public') ? 'public' : 'internal',
              });
            next = page.nextPageToken;
          } while (next);
          return cards;
        },
      },
    },
  });
