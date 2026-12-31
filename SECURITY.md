# Security

Gigogne puts private and public things in the same place, and promises that the private ones do not come out. A card
that is seen by somebody who may not see it is the most serious bug this project can have.

## Report a problem

Please do not open a public issue. Use
[a private report](https://github.com/LumiverseAI/gigogne/security/advisories/new). You will have an answer within a
week.

Only the last version is corrected.

## What Gigogne protects

- **Hidden cards.** What an audience may not see is not in its files: neither the words, nor the title, the address,
  the pictures, the number of hidden cards or the name of a drawing. A mistake in a mark closes its card, and a mark
  that is above nothing closes its page. `tests/leaks.test.ts` tries honest mistakes, and each must stay inside.
- **Passwords.** An extension never receives one. The core adds it to the calls to its own host, by https, and checks
  the address again each time a service sends elsewhere.
- **The reader.** A page runs only its own code, and the browser forbids it to call another machine. No HTML goes
  through, from an author or from a ticket, and a file that a ticket brings never runs.
- **An assistant.** The MCP server reads the file of one audience. What a source brought reaches the assistant as a
  quotation, its title too.
- **Your machine.** `gigogne dev` answers this machine only.

## What it cannot know

An author who may open a card decides what is in it. These are not bugs, and
[the documentation](docs/share.md) says them too:

- What is written in a public card is public, a name for example. So is the id of a ticket, which is in its address.
- An extension is a program that you install: it runs with your rights when the site is made.
- An extension that writes a count by itself counts the hidden cards too.
- An open ticket may speak of a hidden one. It is closed when it says the title of the hidden one, of four words or more,
  or copies ten words in a row of its text from the same source. What goes through: a shorter title, one that is cut
  short, a title in a language without spaces, such as Japanese, a translation, a hint.
- An open ticket that writes the number of a hidden one, "after F-11", tells that this number exists.
- A public promise whose test is hidden says "Broken" when this test fails.
- While a service is down, or with `--offline`, a ticket that was closed there since is still shown.
- A picture of the site is copied as it is, with the comments of an `.svg` and the place where a photo was taken.
- `for` is a filter, not a lock.
- `out/public` is the only folder to publish. `out/internal` and `.gigogne/` hold everything: in a public repository,
  the cache of the build machine is no place for them.
