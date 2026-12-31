# Connections to copy

Each file is one extension, with no dependency. Copy the one you need into your project, and change it: which card
leaves the company, and which field, is a choice that only you can make.

| File | Brings | Tried on |
| --- | --- | --- |
| [github.ts](github.ts) | The open issues of a repository | The real service, and recorded answers |
| [jira.ts](jira.ts) | The tickets of a project | Answers written after Jira's documentation |
| [confluence.ts](confluence.ts) | The tree of the pages of a space | Answers written after Confluence's documentation |
| [junit.ts](junit.ts) | The results of your tests | Reports written by hand after the format |

The head of each file says what to write in `gigogne.config.ts` and on a page. The tests are in
[`tests/connections.test.ts`](../../tests/connections.test.ts).
