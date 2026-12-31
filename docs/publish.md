---
access: public
---
# Publish

`out/public` is a folder of plain files. Any web server shows it, and a double click opens it.

## On each pull request

`gigogne check` fails on a wrong link, an unknown word, or a card more open than the one around it.

```yaml
- run: npx gigogne check
```

A pull request from outside has none of your passwords: there, use `npx gigogne check --offline`.

## On GitHub Pages

```yaml
on: { push: { branches: [main] } }
permissions: { contents: read, pages: write, id-token: write }
jobs:
  site:
    runs-on: ubuntu-latest
    environment: github-pages
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with: { node-version: 24 }
      - run: npm ci
      - run: npx gigogne build
        env: { GITHUB_TOKEN: '${{ github.token }}' }
      - uses: actions/upload-pages-artifact@v5
        with: { path: out/public }
      - uses: actions/deploy-pages@v5
```

## The site of your company

`out/internal` holds everything. Put it behind the login of your company, never beside the public one.

Keep `.gigogne/` from one build to the next if you can: it holds the last answers of your tools. Never publish it.

In a public repository, do not keep it in the cache of GitHub Actions: a pull request from outside may read that cache, and the hidden tickets in it.

## The log of a build machine

It may be read by anybody. So there, `gigogne build` prints how many problems it found, and writes them in `.gigogne/report.txt`. `gigogne check` prints the mistakes of the pages, and only counts the warnings about your tools.

## After `gigogne dev`

It writes in `out/` too, and its pages load themselves again. Run `gigogne build` before you publish.
