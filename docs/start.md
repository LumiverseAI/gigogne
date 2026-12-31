---
access: public
---
# Start

Two files, and one command. You need [Node.js](https://nodejs.org) 24 or later.

## 1. Install

```sh
npm init -y
npm pkg set type=module
npm install github:LumiverseAI/gigogne
```

In a project that exists, only the last line. If its `package.json` does not say `"type": "module"`, put the site in a folder with a `package.json` that does.

## 2. Name the site

`gigogne.config.ts`, beside your `package.json`:

```ts
import { defineSite } from 'gigogne';

export default defineSite({ title: 'The coffee machine' });
```

## 3. Write the first page

`docs/index.md`:

```md
---
access: public
---
# The coffee machine

Everything to make a good coffee.

## The grinder

The finer it grinds, the stronger the coffee.
```

## 4. Look at it

```sh
npx gigogne dev
```

It gives an address: open it. The map follows what you write.

Without `access: public` a page stays inside your company: see [who sees what](share.md).
