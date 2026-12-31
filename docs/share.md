---
access: public
---
# Who sees what

A page is closed until you open it. So is a card with a mark, and what a tool brings.

<!-- @lanes #doors -->
| step | who | when | summary |
| --- | --- | --- | --- |
| Nothing written | Your company | 1-3 | A page or a mark without `access` stays inside. |
| access=public | Everybody | 1 | The page opens it. |
| And the ticket too | Everybody | 2 | What a tool brings needs two keys: that of the page and that of the ticket. |
| published | Everybody | 3 | Of its fields, only those that its kind names. The owner stays inside. |
| A group | A partner | 1-3 | A partner sees its cards, and not those of another one. |

## A section goes with its page

A heading without a mark is a part of its page: whoever reads the page reads it. To close it, put a mark above it.

```md
<!-- @plain access=internal -->
## Our margin
```

A mark closes the heading below it, never the one above.

## One site for each audience

What is hidden is not masked: it is not in the file.

`gigogne build` writes `out/public`, `out/internal`, and one folder for each group. Publish `out/public`, and nothing else of `out/`.

## Groups

```ts
groups: { acme: 'outside', board: 'inside' }
```

- `outside`: a partner. Your company sees what it sees.
- `inside`: a part of your company. The rest does not see it.

## When in doubt

`gigogne check` stops a pull request. `gigogne build` always makes a site, and what is in doubt stays inside:

- A mistake in a mark closes its card, whatever the mistake is.
- A mark that is above no card, or that is not written as a mark, closes its whole page: nobody knows what it wanted to close.
- A mistake in the head of a page closes the page.

Closed means for your company only. If you have a group `inside`, the card may have been for this group, so nobody sees it until the mistake is gone.

## What stays a matter of trust

An author who may open a card decides what is in it. No program can know these for you:

- What is written in a public card is public: a name in a sentence, or in the `who` of a drawing.
- The id of a ticket is in its address, so everybody who sees the ticket sees it.
- An extension that writes "12 tickets" by itself counts the hidden ones too. Leave the summary out, and Gigogne counts what each reader sees.
- A promise whose test is hidden says "Broken" when this test fails.
- While a service is down, a ticket that was closed there is still shown, with the date.
- A ticket may speak of a hidden one. Gigogne closes it when it says its title, of four words or more, or copies ten words of its text. It does not know a shorter title, a title cut short, one in a language without spaces, or other words for the same thing.
- A link of a public ticket to a hidden one becomes words. They stay when they do not say its title, so its number may be read.
- A comment in ordinary words, "for the board, not finished", closes nothing. Only a mark does.
- A file of yours leaves as it is, with what is hidden in it: a comment in an `.svg`, the place in a photo.
- `for` is a filter, not a lock.
