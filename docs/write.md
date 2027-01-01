---
access: public
for: author
---
# Write

Ordinary Markdown. It stays readable on GitHub, and in ten years.

## A page

One file of `docs/`, with one title. The first paragraph is what one reads from far; each heading makes a card inside.

`docs/pump.md` is the page `pump`, and `docs/pump/rotor.md` is inside it. The pages come in the order in which the page around links to them.

## A link

A link is a card one can fly to. A wrong one is an error.

- To a page, as everywhere: `[the rotor](pump/rotor.md)`
- To a card of a page: `[the noise](pump/rotor.md#noise)`
- To a ticket, by its address on the web: Gigogne opens its card if it has one.

A name between backticks opens the card that has this name. A card that a source brings, such as a function, then says which pages explain it.

## Code in several languages

Put the same code in C++ and in Python, one block just after the other. The reader sees one block and chooses the language, once for the whole site. GitHub shows both.

## A mark

An invisible comment, just above one thing, says what this thing is. GitHub does not show it.

```md
<!-- @issue #noise since=2.1 access=public -->
## It whistles at the first coffee

Let it warm up for two minutes.
```

`@issue` is the kind, `#noise` its address for ever, and the rest is what this kind of card holds. Without `access`, only your company sees the card.

A mark goes on its own line, above a heading, a table to draw or a link. Anywhere else it is a mistake, and [a mistake closes](share.md#when-in-doubt).

## The kinds that come with it

You can [add your own](connect.md#your-own-kind-of-card).

| Mark | Is | Holds |
| --- | --- | --- |
| `@plain` | A section, when it needs an address or an access | |
| `@issue` | A known issue | `since`, `ticket` |
| `@planned` | What will come | `expected` |
| `@promise` | What the product promises | `test` |
| `@result` | What a test said | `proves`, `took`, `on` |

## A promise

Nobody writes that a promise is kept: its tests say it. When one fails, the card says "Broken", the same day.

```md
<!-- @promise #quiet access=public -->
## Quieter than a conversation

Under 60 decibels at one metre.
```

A test says which promise it proves: [bring the results of your tests](connect.md).

## A question

The words of a reader are rarely the words of a title. Write the question in the head of a page: the search finds it first.

```md
---
access: public
asks:
  Why is my coffee bitter?: machine/grinder.md
---
```

## A picture

`![The rotor](rotor.png)`, from the folder of the page. A film too: `.mp4` or `.webm`. A picture of another site is refused, because that site would learn who reads.

Alone on its line, it is what one sees of the card, from far as from near. The words are beside it.

A film plays when one enters its card, without sound, and starts again. From far it is a picture: `turn.webp` beside `turn.mp4`, or else its beginning.

## For one reader

`for` is a filter: a reader who says who they are sees less. It is never a lock.

```md
<!-- @plain for=repairer -->
## Take it apart
```

The choices are in the settings: `choices: { 'You are': ['drinker', 'repairer'] }`.
Up to three are buttons above the map. More of them are a menu.
