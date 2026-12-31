# Contributing

Thank you for your help. For a small correction, open a pull request. For a new word in the API, open an issue first:
the API is small on purpose, and what one site needs is often an extension.

## Start

You need [Node.js](https://nodejs.org) 24 or later, and Chrome for the tests of the map.

```sh
npm install
npm test                                        # everything but the browser, a few seconds
npm run test:browser                            # what a reader does, in Chrome
npm run gigogne -- dev --site examples/coffee   # the example, from the sources
```

Before a pull request, `npm run types` and `npm run lint` say nothing. `npm run format` arranges the code.

## Where things are

| Folder | Holds |
| --- | --- |
| `src/index.ts` | The public API, and nothing else |
| `src/release.ts` | The format of a finished site |
| `src/build/` | From the pages and the sources to one finished site for each audience |
| `src/map/` | The page of a site. `client/` runs in the browser |
| `src/mcp/` | The server for the assistants |
| `src/cli/` | The commands |
| `src/basics/` | The extension that ships with Gigogne |
| `docs/` | The documentation, made with Gigogne |

## What we ask

- **A test that fails without your change.**
- **Closed when in doubt.** A mistake of an author, of a service or of an extension never opens a card. If you touch
  what leaves, add a case to `tests/leaks.test.ts`.
- **Simple.** No option that nobody asked for, and as few dependencies as we can.
- **Plain words**, in the code, in the messages and in the documentation. A message says what is wrong, where, and what
  to write instead.

Your contribution is under the [Apache License 2.0](LICENSE), as the rest is.
