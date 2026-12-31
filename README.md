# Gigogne

**Documentation you zoom into.** Everything is a card inside a card: a page, a ticket, a test, a promise. You see the
whole from far, and the detail when you come near.

![From the whole map to one ticket, and back](pictures/zoom.webp)

*Une table gigogne* is a small table that slides under a bigger one.

- **Ordinary Markdown**, beside your code. It stays readable on GitHub, and without Gigogne.
- **One source, one site for each audience.** The public, a partner and your company read the same documentation, and
  not the same cards. What is hidden is not in the file.
- **Your tools inside.** Tickets, issues, wiki pages and test results become cards, in the right place. A promise says
  "Broken" when its test fails.
- **For people and for assistants.** The same words feed the map, the search, the terminal and an MCP server.
- **A folder of plain files.** No server, no tracker, no call to anybody.

> Gigogne is young. The API may change until version 1.0, and it is not on npm yet.
> [What it does not do](docs/limits.md) says the rest.

## Start

You need [Node.js](https://nodejs.org) 24 or later.

```sh
npm init -y
npm pkg set type=module
npm install github:LumiverseAI/gigogne
```

`gigogne.config.ts`:

```ts
import { defineSite } from 'gigogne';

export default defineSite({ title: 'The coffee machine' });
```

`docs/index.md`:

```md
---
access: public
---
# The coffee machine

Everything to make a good coffee.

<!-- @issue #noise since=2.1 access=public -->
## It whistles in the morning

Let it warm up for two minutes.

<!-- @planned expected=2027 -->
## A quieter pump

A card with a mark is closed until `access=public` opens it: only your company sees this one.
```

A section without a mark goes with its page.

```sh
npx gigogne dev      # look at it, while you write
npx gigogne check    # on a pull request: a wrong link or an open secret stops it
npx gigogne build    # out/public is ready for any web server
```

## Connect a tool

An extension is a function that returns cards. The password stays in the settings: the extension never sees it.

```ts
import { defineExtension } from 'gigogne';

export const tracker = defineExtension({
  sources: {
    tickets: {
      options: ['project'],
      async read({ project }, ctx) {
        const answer = await ctx.fetch(`https://tracker.example/${project}`);
        const tickets = (await answer.json()) as { key: string; title: string; open: boolean }[];
        return tickets.map(t => ({ id: t.key, title: t.title, access: t.open ? 'public' : 'internal' }));
      },
    },
  },
});
```

In the settings, its name and the host it may call:

```ts
export default defineSite({
  title: 'The coffee machine',
  extensions: { tracker },
  hosts: { 'tracker.example': { authorization: 'Bearer $TRACKER_TOKEN' } },
});
```

On a page:

```md
<!-- @tracker/tickets project=CAFE access=public -->
[The faults we follow](https://tracker.example/CAFE)
```

[GitHub, Jira, Confluence and JUnit](examples/connections) are ready to copy. An extension may also bring its own kinds
of cards, its own rules, and its own drawings, in 3D if you want.

## Who sees what

A page is closed until you open it. So is a card with a mark, and what a tool brings: a ticket needs two keys to leave,
that of the page and its own. Of its fields, only those that its kind publishes go with it. A mistake in a mark closes
the card.

What a program cannot know is written in [SECURITY.md](SECURITY.md).

## Read more

- [The documentation](docs/index.md), made with Gigogne: `npm run gigogne -- dev` shows it.
- [The coffee machine](examples/coffee), the example of the film.
- [The public API](src/index.ts), one file with its comments.
- [How to help](CONTRIBUTING.md).

## Licence

[Apache License 2.0](LICENSE). Copyright 2026 Lumiverse. The pages hold the [Barlow](https://github.com/jpt/barlow)
font, under the SIL Open Font License 1.1.
