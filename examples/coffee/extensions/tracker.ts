// The tickets of the workshop. Here they are a file that the tracker exports: `examples/connections/jira.ts` asks a
// service instead.
import { defineExtension } from 'gigogne';

interface Ticket {
  key: string;
  title: string;
  state: 'to do' | 'doing' | 'done';
  owner: string;
  open: boolean;
}

export const tracker = defineExtension({
  kinds: {
    ticket: {
      states: { 'to do': 'empty', doing: 'half', done: 'full' },
      fields: { owner: 'text' },
      // The public learns the state of an open ticket, and never who works on it.
      published: ['state'],
    },
  },
  sources: {
    tickets: {
      options: ['project'],
      async read({ project }, ctx) {
        const [file] = await ctx.files(`exports/${project}.json`);
        if (!file) throw Error(`the tracker has no project "${project}"`);
        const tickets: Ticket[] = JSON.parse(await file.text());
        return tickets.map(ticket => ({
          id: ticket.key,
          kind: 'ticket',
          title: ticket.title,
          state: ticket.state,
          fields: { owner: ticket.owner },
          access: ticket.open ? 'public' : 'internal',
        }));
      },
    },
  },
});
