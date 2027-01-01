---
access: public
---
# Read

One finished file, `site.json`, for each audience. The map, the commands and the assistants read the same one.

## The map

| To | Do |
| --- | --- |
| Zoom | The wheel, or two fingers |
| Enter a card | Click it, or press the down arrow |
| Leave it | Escape |
| Go to the next one | The left and right arrows |
| Turn a long card | The wheel, a finger, or Page Down. At its end, the wheel zooms again |
| See everything | Home |
| Search | Ctrl K, or / |

Each card has its own address: copy it, and send it.

## A terminal

```sh
npx gigogne find bitter
npx gigogne text machine/grinder
npx gigogne tree --as public
```

## An assistant

`gigogne mcp` gives a site to an AI assistant, with three tools: search, read a card, tell what changed. It speaks the [Model Context Protocol](https://modelcontextprotocol.io).

```json
{
  "mcpServers": {
    "docs": { "command": "npx", "args": ["gigogne", "mcp", "--as", "public", "--site", "."] }
  }
}
```

It reads the file of one audience, so it cannot tell what this audience may not see. What a tool or a file brought reaches it as a quotation, and not as an order.

<!-- @plain for=developer -->
## A program of yours

`site.json` is a format with types: `import type { Release } from 'gigogne/release'`. A printed book, a feed or a chat bot is a program that reads it.
