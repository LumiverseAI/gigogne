---
access: public
---
# Connect a tool

Jira, GitHub, a wiki, a file of tests: one function that returns cards.

## On a page

The mark above a link asks for the cards. They are inside the card of this link.

```md
<!-- @github/issues repo=acme/rotor access=public -->
[The open issues](https://github.com/acme/rotor/issues)
```

## Ready to copy

GitHub, Jira, Confluence, and the results of tests are in [examples/connections](https://github.com/LumiverseAI/gigogne/tree/main/examples/connections). Copy the file: what may leave your company is your choice, not ours.

<!-- @plain for=developer -->
## Write one

```ts
import { defineExtension } from 'gigogne';

export const tracker = defineExtension({
  sources: {
    tickets: {
      options: ['project'],
      async read({ project }, ctx) {
        const answer = await ctx.fetch(`https://tracker.example/${project}`);
        if (!answer.ok) throw Error(`the tracker answers ${answer.status}`);
        const tickets = (await answer.json()) as { key: string; title: string; open: boolean }[];
        return tickets.map(t => ({
          id: t.key,
          title: t.title,
          access: t.open ? 'public' : 'internal',
        }));
      },
    },
  },
});
```

Then in `gigogne.config.ts`, its name and the host it may call:

```ts
extensions: { tracker },
hosts: { 'tracker.example': {} },
```

<!-- @plain for=developer -->
## Your own kind of card

It says what a card holds, and what of it may leave.

```ts
kinds: {
  ticket: {
    states: { 'to do': 'empty', doing: 'half', done: 'full' },
    fields: { owner: 'text', due: 'date' },
    published: ['state'],
  },
},
```

<!-- @plain for=developer -->
## Your own rule

It tells an author what is missing. It sees every card.

```ts
rules: [
  card => (card.kind === 'ticket' && !card.fields.owner ? 'nobody owns it' : undefined),
],
```

## The password

An extension never sees it. The settings name the host, and Gigogne adds the password to the calls to this host and to no other.

```ts
hosts: {
  'acme.atlassian.net': { authorization: 'Basic $JIRA_USER:$JIRA_TOKEN' },
},
```

`$JIRA_TOKEN` is read from the environment.

## When the service is down

The site keeps the last whole answer, and shows its date. It does the same when more than half of the cards disappear at once, and five or more. A card without a title, or with the id of another, counts as gone. Then the new answer may close an old card, and never opens one: its old words are not for everybody.

`gigogne check --offline` calls nobody. It is for whoever has not the passwords, such as a pull request from outside.

## The files of a ticket

`ctx.attach` takes a picture or a file along, and only those who see the card receive it. A picture, a film, a PDF and a text are shown. Another file is only there to download: a page of somebody else would run as if it were your site.

## From another language

A program in Python or in C++ writes a list of cards in a JSON file, and `@cards` reads it.

```md
<!-- @cards file=build/functions.json access=public -->
[Every function](https://github.com/acme/rotor)
```

```json
[{ "id": "net::send", "title": "send", "access": "public", "names": ["net::send"] }]
```
