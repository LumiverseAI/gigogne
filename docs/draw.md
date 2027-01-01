---
access: public
---
# Draw

A table becomes a picture, and each row is a card. The words are always there, for whoever cannot see it.

## Who does what

`@lanes` above a table with `who` and `when`.

<!-- @lanes #morning -->
| step | who | when | summary |
| --- | --- | --- | --- |
| Grind | The grinder | 1 | The beans become a powder. |
| Heat | The boiler | 1-2 | The water rises to 93 degrees. |
| Push | The pump | 3 | The water goes through the coffee. |

## How many

`@dots` above a table with a `count`.

<!-- @dots #week -->
| what | count |
| --- | --- |
| Coffees with milk | 34 |
| Black coffees | 21 |
| Teas | 4 |

<!-- @setting least=6 best=9 most=12 unit=bar access=public -->
## Your own

This one is [forty lines of an example](https://github.com/LumiverseAI/gigogne/blob/main/examples/coffee/extensions/dial.browser.ts). Move the needle.

## From a block of words

A block with the name of a drawing is drawn, and the drawing reads its words. Another program shows them as they are.

````md
## It comes back

```scheme
box fallen > square Stop > box at its place
```
````

<!-- @plain for=developer -->
## Write a drawing

A module that exports `render`. It draws with what it wants: HTML, SVG, a canvas, a scene in 3D.

```ts
import type { Render } from 'gigogne';

export const render: Render = (host, card) => {
  for (const inside of card.cards) {
    const link = host.appendChild(document.createElement('a'));
    link.href = `#${inside.address}`;
    link.textContent = inside.title;
  }
};
```

The words of its block are in `text`, which comes third: `(host, card, { text })`.

A link says where a card is on the picture. Gigogne reads the place of each link, and lays the card there. This is all there is to learn.

<!-- @plain for=developer -->
## What a drawing may not do

It has the cards that its reader may see, and no other. It cannot call the network: the browser refuses. If it fails, the reader has the words.
