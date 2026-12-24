# Search for AI agents (MCP)

Lets an AI agent search and read the graph and the texts, at `https://mcp.firstscrolls.com/mcp`. Its tools only read; the one thing it writes is a count of calls per person. It is a Worker of its own, apart from the website, and has no access to the database of people who signed up.

| File | Does |
| --- | --- |
| `src/index.js` | The address agents connect to. Answers 403 unless Cloudflare Access signed the person in |
| `src/tools.js` | The eight tools, and what each kind of visitor may read |
| `src/limit.js` | The most calls one person may make: 30 a minute, 500 a day (UTC) |
| `src/indexer.js` | A second Worker, without an address, that keeps the full-text index up to date every hour |
| `src/fold.js` | Accents, vowel points and Chinese signs in the index and in a question |
| `search.sql` | The index: database `wisdom-search`. It holds no copy of the words. Also the table `calls` for the limits, with a hash in place of each person |

`npm install`, then `npm test`.

## Connect

- **Claude (web, desktop, phone):** Settings, Connectors, Add custom connector, and paste the address. Claude opens the sign-in page, which sends a code by email.
- **Claude Code:** `claude mcp add --transport http first-scrolls https://mcp.firstscrolls.com/mcp`, then `/mcp` to sign in.

A sign-in lasts two weeks.

## Who sees what

Who may sign in is set in the Access application "First Scrolls for AI agents (private)". `AUDIENCE` in `wrangler.jsonc` sets what they get:

- `tester`: everything the private site shows, also texts whose rights are not settled (marked as such).
- anything else, or missing: books with `published = 1`, and texts whose `rights` are `free` or `noncommercial`.

Texts with a reason in `withheld`, or `rights = 'no'`, are never indexed and never shown. Both columns are read from `wisdom-texts` at every question, so a change counts at once. Every result carries its credit line, licence and a link to its page.

## The index

Each hour the indexer compares what it has with the two source databases and replaces a book or text whose number of passages, words or parts changed. A correction that keeps all of these is not noticed: delete the text's row in `texts` of `wisdom-search` **and** its words (`DELETE FROM words WHERE rowid BETWEEN id * 10000000000 AND (id + 1) * 10000000000 - 1`). `SELECT * FROM run` shows the last run. `LAST_TEXT` stops it at a text number, to try it on a part.

## Claude's connector directory

Built to its [review criteria](https://claude.com/docs/connectors/building/review-criteria): read-only tools with titles and hints, OAuth, plain error messages. Before it could be submitted it would still need `AUDIENCE` for visitors, a sign-in open to them, a public help page, a privacy policy, an icon and a test account.
