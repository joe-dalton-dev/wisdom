# Search for AI agents (MCP)

Lets an AI agent search and read the graph and the texts. Its tools only read; the one thing it writes is a count of calls per person. There are two Workers with the same tools, both apart from the website and without access to the database of people who signed up:

- `wisdom-mcp`, private, at `https://mcp.firstscrolls.com/mcp`: for the people Cloudflare Access lets in.
- `wisdom-agents`, for readers with a free First Scrolls account. **Built, not open:** it has no address until the owner opens it.

| File | Does |
| --- | --- |
| `src/index.js` | The private address. Answers 403 unless Cloudflare Access signed the person in |
| `src/readers.js` | The address for readers: signing in (OAuth), and the Europe block |
| `src/server.js` | The MCP server both use |
| `src/tools.js` | The nine tools, and what each kind of visitor may read. `search_texts` turns away words that stand in 550,000 passages or more, because sorting those holds up everyone else |
| `src/limit.js` | The most calls one person may make: 30 a minute, 500 a day (UTC), and 50,000 a day for all readers together. Also how many rows of the databases may be read a day, and how often apps may connect and renew, because no spending limit covers those |
| `src/indexer.js` | A second Worker, without an address, that keeps the full-text index up to date every hour |
| `src/related.js` | Words related to each theme, for `search_related_words`. Made by AI, not checked by a scholar. Its results are always kept apart from the labels |
| `src/endings.js` | Takes endings off English words (loved, loves), and leaves other words alone (author, authority) |
| `src/fold.js` | Accents, vowel points and Chinese signs in the index and in a question |
| `search.sql` | The index: database `wisdom-search-2`. It holds no copy of the words. Also the table `calls` for the limits, with a hash in place of each person |

`npm install`, then `npm test`.

## Connect

- **Claude (web, desktop, phone):** Settings, Connectors, Add custom connector, and paste the address. Claude opens the sign-in page, which sends a code by email.
- **Claude Code:** `claude mcp add --transport http first-scrolls https://mcp.firstscrolls.com/mcp`, then `/mcp` to sign in.

A sign-in lasts two weeks.

## How readers sign in

1. The AI service finds the sign-in by itself, registers (or shows its metadata document) and sends the reader to `/authorize`. That page names the app and where its access goes.
2. Continue leads to `firstscrolls.com/connect`, where the reader signs in to the site and says yes.
3. The site sends them back to `/callback` with a code that works once. This Worker exchanges it with the site for a connection: a random id, no email address.
4. At every request this Worker asks the site what that connection may read (`reads` in the site's class `Readers`, a service binding). The answer is nothing once the reader disconnected, deleted the account, or 30 days have passed.

The link in step 2 also carries the app's name and where its access goes, only for the reader to see. Limits by the minute are in `wrangler.readers.jsonc`: `TRIES` for signing in and `REGISTER` for apps introducing themselves, both per place, and `REQUESTS` for everything on `/mcp`, per connection.

Both cookies on the way stay in the reader's browser, so a sign-in that somebody else started can't be finished there. `OAUTH_KV` holds the tokens as hashes.

## Who sees what

- Private: `AUDIENCE` is `tester`. Everything the private site shows, also texts whose rights are not settled (marked as such).
- Readers: the books and kinds of rights the site names, from its table `levels`. Without an answer, nothing.
- Readers in Europe: words that are not cleared there are left out of the texts and of the search (`site/src/europe.js`). The AI service calls from its own servers, so the country is the one the reader was in when they connected.

Texts with a reason in `withheld`, or `rights = 'no'`, are never indexed and never shown. Both columns are read from `wisdom-texts` at every question, so a change counts at once. Every result carries its credit line, licence and a link to its page.

## The index

Each hour the indexer compares what it has with the two source databases and replaces a book or text whose number of passages, words or parts changed. A correction that keeps all of these is not noticed: delete the text's row in `texts` of `wisdom-search-2` **and** its words (`DELETE FROM words WHERE rowid BETWEEN id * 10000000000 AND (id + 1) * 10000000000 - 1`). `SELECT * FROM run` shows the last run. After a change to `fold.js` or `endings.js` the whole index has to be built again, in a new database, before the search uses the new code. `LAST_TEXT` stops it at a text number, to try it on a part.

## The map of ideas

The first page of the private site shows how far the words of each theme stand out in every text. The counts come from the full-text index:

1. `node mcp/atlas/questions.js > questions.sql` writes the word lists as a table `atlas_questions`, one row per theme and language. Load it into the index database for the time of the count, and drop it afterwards.
2. For each row: `SELECT rowid / 10000000000 t, COUNT(*) n FROM words WHERE words MATCH (SELECT match FROM atlas_questions WHERE rowid = ?) GROUP BY 1`. Save the answers as COUNTS.json, a list of `[theme, language, "text:count text:count ..."]`. All of it reads about 14 million rows.
3. TEXTS.json is `{"texts": ..., "links": ...}` from the database of the texts: `SELECT id, slug, source_id, title, author, lang, language, translation, words, passages, withheld <> '' hidden, rights FROM texts ORDER BY id` and `SELECT original o, translation t FROM links WHERE translation > 6101` (our own and later translations, which take the tradition of their original).
4. `python -m pipeline.atlas TEXTS.json COUNTS.json live.sqlite corpus.yaml corpus_index.csv SCORES.json`, then `cd mcp && npm install && node atlas/layout.js SCORES.json live.sqlite > atlas.sql`. Load that file into the database `wisdom`.

## Claude's connector directory

Built to its [review criteria](https://claude.com/docs/connectors/building/review-criteria): read-only tools with titles and hints, OAuth, plain error messages. Before it could be submitted it would still need the address for readers to be open, a public help page, a privacy policy, an icon and a test account.
