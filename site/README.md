# Website

A small Cloudflare Worker that shows the graph at `/wisdom`. It reads one D1 database and serves plain HTML. Only the reader and the list of books use JavaScript in the browser, and both work without it. The master copy of the data stays on the PC; the database can be rebuilt at any time.

| File | Does |
| --- | --- |
| `schema.sql` | The graph: books, passages, translations, labels, findings, and older commentary |
| `src/index.js` | Who may see the site, and which page answers which address |
| `src/pages.js` | The pages |
| `src/funding.js` | "Get involved": the ways to help, what is labelled, what each text would cost, and a page for each book |
| `src/map.js` | The maps of writers, verses and themes, drawn as SVG with plain links |
| `src/collection.js` | Two pictures of the whole collection: its subgenres on the page Read, and what is funded on the funding page. Also the lists of books that the names on the wheel open |
| `src/read.js`, `src/reader-client.js` | The reader: a book read through, chapter after chapter. The second file is what it sends to the browser |
| `src/about.js` | Who is behind the site, and the list of people to extend |
| `src/agents.js` | How to connect an AI service. The server it leads to is in `mcp/` |
| `src/robots.js` | The check against robots on the sign-up form |
| `src/people.js`, `people.sql` | Free sign-up, the mailing list, the owner's page, and who may read what |
| `src/html.js` | Escapes every value; marks the words behind a finding |

## Try it on your PC

```
copy config\site.example.yaml config\site.yaml     # PowerShell: Copy-Item
python -m pipeline.site                             # results.sqlite -> data/site/graph.sql
cd site
npm install
npm run load                                        # into a local test database
npm run dev                                         # then open http://localhost:8787/wisdom
npm test
```

## Who sees what

`SITE_MODE` in `wrangler.jsonc` decides:

- `private`: every book, but only for people signed in through Cloudflare Access on this Worker. Without a sign-in the answer is 403, also when Access is switched off by mistake.
- `public`: everyone, but only books with `published: true` in `config/site.yaml`, and only commentary sources with `published: true` in `config/commentary.yaml`.
- `soon`: everyone, but only a "coming soon" page at `/wisdom`. Every other address leads back to it.

Anything else answers 403. Signed in on the private site, `/wisdom/soon` shows the "coming soon" page before anyone else can see it.

### Sign-up

With the `PEOPLE` binding (database `wisdom-people`, tables in `people.sql`, kept inside the EU) visitors can sign up at `/wisdom/join` with a link sent to their email. No password, no fee per person. What someone may read depends on the table `levels`, which the owner changes at `/wisdom/people`:

- **Everyone**: open without signing up.
- **Signed up**: opens with the free sign-up. Visitors see the titles.
- **Testers only**: only on the private site. A book that is not in the table counts as this.

Texts without labels are opened by the column `rights` in `texts.sql`: `free` or `noncommercial`. Those marked `check` or `no` can't be opened by any setting.

The form has a check against robots, Cloudflare Turnstile (`src/robots.js`, free). It runs when the Worker has `TURNSTILE_KEY` and the secret `TURNSTILE_SECRET`; with only the key, nobody gets through. To try it locally, put Cloudflare's [test keys](https://developers.cloudflare.com/turnstile/troubleshooting/testing/) in `site/.dev.vars`. Besides that there are limits per address, per place and per day (top of `src/people.js`), and `READS` in `wrangler.jsonc` limits how many pages one visitor opens in a minute.

The mailing list is separate: a box that starts empty, then a second email to confirm. Write only to `list = 'yes'`, and put `/wisdom/list/leave?key=<leave_key>` in every email. The owner's page shows who signed up, their last visit, the books they opened and who is on the list. It exists only on the private site, for the address in `OWNER`; that variable is set on the deployed Worker, not here. While the site is private, sign-in links go only to the address the person used for Cloudflare Access, so nobody else gets an email. **See it as a visitor** in the top bar shows the site as it will open.

Links work once, for 30 minutes, and only after a button is pressed, because mail programs open links to check them. The same email carries a code of eight digits (table `codes`) to type into the page that asked for it, `/join/code`: it works only in that browser, once, with five tries, and ends with the link. So whoever is connecting an AI app gets back to it even when the email opens in another browser. Limits: 10 sign-in emails to one address and 20 requests from one place in an hour (the page says when to try again), 180 emails in a day (Cloudflare allows a new account 200 at first; see `email/sending/limits` in its API). `test/people.test.js` tries the misuse.

`PEOPLE` is a database of its own because a load of the graph replaces its tables. Never load anything else into it.

### AI apps

A signed-up reader can connect an AI app at `/wisdom/connect` (`src/connect.js`). The agent server (`mcp/`) runs the sign-in for apps, sends the reader here, and gets a code back at the address in `AGENTS`. It asks the site through a service binding to `Readers` in `src/worker.js`, which no address on the internet leads to: `redeem({ code, request, app })` once, then `reads(connection)` before every answer. So `levels` decides for apps too, and the agent server never sees `PEOPLE`. While the site is closed, `redeem` answers null and `reads` answers `{ closed: true }`, so that an app keeps its connection. Both work only if `SITE_MODE` is `public` (or `AGENTS_TEST` is `on`, for a private test) and the secret `WHO_KEY` is set, a long random text. With it the site makes the number by which the agent server counts one person's calls, a new one each day. A connection lasts 30 days and ends when the reader disconnects it or deletes the account.

### Impressum

`/wisdom/impressum` shows `IMPRINT_NAME`, `IMPRINT_EMAIL` and `IMPRINT_ADDRESS` (optional; `\n` starts a new line). They are set on the deployed Worker, not here. Without a name the footer links to the main website's pages. `/wisdom/privacy` (`src/privacy.js`) says what the site knows about visitors: change it whenever that changes.

Visitors who offer help or report a mistake write to `MAIL_FROM`, the address the site also sends from, and never to the one in the Impressum. Without it those buttons lead to GitHub Discussions.

### A domain of its own

On the host named in `ROOT_HOST` the site starts at `/`; on any other at `/wisdom`. The pages always write `/wisdom/...`, and `index.js` takes it off. With `MOVED` set to `on`, the open site sends every other host there, so that it has one address.

### The private site after the opening

The same code can run as a second Worker that stays private, with the same databases: `SITE_MODE` `private`, its own `ROOT_HOST`, and its own Access sign-in. Leave out `AGENTS` and `WHO_KEY` there. Testers see everything on it, and the owner's page (`/people`) exists only there once the main site is `public`. Deploy both Workers with each change.

**`public` without `PEOPLE`, and `soon`, need a database of their own that holds only the published books.** The page filter is a second safeguard, not the first. `python -m pipeline.site --public` leaves out every book and commentary source that isn't `published: true`.

## Update the live site

The Worker is `wisdom`, its database is `wisdom` (D1, western Europe), and its sign-in is the Access application "Wisdom (private)".

```
python -m pipeline.site
cd site
npx wrangler d1 execute wisdom --remote --file ../data/site/graph.sql    # new data
npx wrangler deploy                                                       # new code
```

Loading replaces every table, so the data on Cloudflare is always exactly what the last export held.

## Load only what changed

Cloudflare's free plan allows 100,000 row writes a day, and `graph.sql` rewrites everything. Keep the `graph.sqlite` of the last load as the live copy, then run `python -m pipeline.changes LIVE.sqlite`. It writes `data/site/changes.sql` with only the rows that differ, says how many writes that is, and checks that the result equals the full graph. Load it once; `data/site/after.sqlite` is then the new live copy. New tables are created and dropped ones removed; a table whose columns changed is dropped and written afresh, unless another table refers to it: then load `graph.sql`.

## Add a book

Add a book by adding it to `config/site.yaml`. Set `direction: rtl` for Hebrew and Arabic. A translation needs a status: `published`, `ai` or `checked`; `checked` also needs `checked_by` and `checked_on`. For a text that is not cut into verses, set `unit: passage`; an English that is only divided into chapters goes in with `chapters:`. To show it beside each passage, add `passages:`, a file of `{passages: [{id, ref, original, text, note, from}], unplaced: [{chapter, text, why}]}`. It is refused if the original differs, or if any of the translator's words are changed, lost, or repeated without a note. Say in `note` where a match is not exact.

## The whole collection and its costs

`pipeline/corpus.py` puts every text we hold into the `corpus` table, from the index of the collection and `config/corpus.yaml` (see `config/corpus-costs.example.yaml`; the real one holds costs and is never committed). On `/wisdom/get-involved` the core list opens to its parts and books, and the whole collection from tradition to author to book, and `/wisdom/funding/<tradition>/<book>` is the page to share when asking for one book's funding. The first page shows the core list.

Nothing on those pages is fixed text: a cost is worked out in SQL from the text's length and the rates in `meta`. To mark a book as labelled, give it `status: done` and its real `cents` under `books:` (or in `extra:`), rebuild and load the change; every total follows. The button to pay appears only when `support_url` is set.

Each text also gets a subgenre, from `subgenres:` in `config/corpus.yaml`: a list of names for each tradition, with patterns for the text's collection, label, title or id. The first that fits counts. The build stops if a text fits none or a name fits nothing, so a new batch of texts can't drop out of the pictures unnoticed. The page Read draws the subgenres as a wheel of rays (a list on a phone). Each name opens `/wisdom/collection/<tradition>/<subgenre>`, its books with those this reader can open first. And `/wisdom/get-involved` draws every text as a dot on a disc, lit once its status is `done` or `running`. `funded_note:` is the line that says who paid; change it when donations open. `?open=<tradition>&genre=<subgenre>` lists one subgenre's books.

`/wisdom/get-involved` (until 24 December 2026 `/wisdom/funding`, which still leads there) starts with the ways to help (`ways` in `src/funding.js`). It reads the whole table each time (about 4,000 rows; the free plan allows 5 million reads a day). In `public` and `soon` mode every page is kept in Cloudflare's cache for an hour (`s-maxage=3600`), so many visitors don't mean many reads. After a load, changes can take that long to show. Private pages are never cached.

## The texts without labels

Every text of the collection can be read on the private site before anyone labels it. The words are in a second D1 database, `wisdom-texts` (binding `TEXTS`, tables in `site/texts.sql`), because they take about fifty times the room of the graph. `places` leads from a row of the graph's `corpus` to its chapters. `site/src/texts.js` fills three pages from it: `/wisdom/texts`, a page for each text, and one for each chapter, with the original and a translation side by side where both carry the same numbers. Without sign-up, none of them exist while `SITE_MODE` is `public` or `soon`. A text the index marks "No" or "Check first" is loaded, but the site says so instead of showing its words (`withhold:` in the config).

1. Copy `config/texts.example.yaml` to `config/texts.yaml` and set the paths. Keep the file under `ids:` for good: it gives each text the number its passages are stored under.
2. `python3 -m pipeline.texts build` reads every file of the index and writes `data/texts/texts.sqlite` and `report.json` (words per text beside the index's count, what was left out and why, errors). About three minutes on four cores.
3. `python3 -m pipeline.texts dump` writes load files for everything, or `dump --changed ID ID` for some texts. Load them in order. A load of everything writes about 8.6 million rows; the paid plan includes 50 million a month and 5 GB in all.

Each part gets a name people can read. `pipeline/part_names.py` takes the chapter's own heading where the source has one, and otherwise a number with what it counts ("Book 2, Chapter 5"). Names that no rule can find, such as the English and Chinese chapter names of the Kanripo works, are in `config/titles/parts-*.csv` (`id,key,title`, listed under `part_titles:`). Our English for those is not checked. A part's `n` and `key` stay as they are, because addresses, recordings and pairs use them. The build must leave no part without a name, apart from the Egyptian texts. Check with `select text, key from chapters where title = ''`.

When a book gets its labels and pages of its own, add it under `already:`.

`within` lists translations that are one chapter of a larger book, such as Sinuhe in Records of the Past (`config/within.csv`). `titles:` gives English titles to texts whose source names them in another language.

Letters most devices lack (Egyptian ꜣ ꜥ, ḏ with a mark on the next i, Sanskrit ṛ) come from a font of our own in `fonts.js`, 57 KB, cut from Gentium Book Plus (SIL Open Font License). A browser fetches it only for pages in those languages or with such letters. Languages: the `:is(:lang(...))` line in `style.css`.

## The reader

`/wisdom/read/<book>/<chapter>` and `/wisdom/texts/<text>/<part>/read` show a book to be read through. They fill themselves from the database and follow the same rules on who may read what as every other page. The settings (version, original and English together, text size, colours, scrolling or turning pages) are form fields the stylesheet reads, so they work without a script. The script adds the next chapter, turns pages, opens one passage in every version, and keeps the settings and the last place in the browser's own storage (`fs-reader`, `fs-places`); neither is sent to us. These pages and `/wisdom/read` allow scripts from this site only (`withScript` in `index.js`).

Paragraphs come from the table `breaks`: for the New Testament from `config/paragraphs/web-new-testament.csv`, which is the World English Bible's own layout (public domain), and for books with a translation by chapter from that translation's paragraphs. Another book numbered in verses needs a file like it, with `book,chapter,verse,kind` (`prose` or `verse`). Without one a chapter is one paragraph. A paragraph that starts inside a verse is not shown.

## Add our own translation

A translation with `file:` in `config/site.yaml` is read by `pipeline/readings.py`, with its word-by-word line and its notes on doubtful wording. Every book uses the same page: the original, our translation and the published one side by side, then word by word, notes, findings, commentary and maps. What a passage lacks is left out. The file is refused if it was made from a different original or skips a word. List it after the published translation it is compared with. The status stays `ai` until a named person has checked it.

## Add a recording

A list such as `config/recordings/henson-web.csv` names the sound files for each chapter, with their length and checksum. A chapter with several files has a row for each, numbered in `place`, and `covers` says what a file holds if that is not exactly the chapter. A row can also name its own `text`, `reader` and `page`, so that one list serves many texts, as `config/recordings/librivox-originals.csv` does. `recordings:` in `config/site.yaml` ties it to a translation of the labelled books, and `recordings:` in `config/texts.yaml` to a text without labels. A book that is added later gets its recordings by itself if the list covers it. Every chapter page with a recording then has a player that names the translation being read, and each verse page links to it. Nothing is fetched until someone presses play. Without a store of our own the files are played from their publisher's site, whose host must be in `media-src` in `src/index.js`.

With the R2 bucket `wisdom-audio` bound to the Worker as `AUDIO`, all players use our own copies at `/audio/…` (`src/audio.js`), and the page may no longer fetch sound from elsewhere. Someone gets a file only if they may read the text it holds: the levels, the closed texts and the block for Europe count here as on the pages. The Worker stops at 300,000 fetches a day, counted in the table `sounds` of the sign-up database, so that reading from the bucket stays within Cloudflare's free 10 million a month. The bucket must stay private, without an r2.dev address or a domain, or those rules are worth nothing. `copy-audio/worker.js` fills it: deploy it on its own with the binding `AUDIO`, a variable `LISTS` (`[{"list": "<address of the CSV>", "folder": "<the same folder as in recordings:>"}]`) and a trigger every minute, read `_report.json` in the bucket, and delete the Worker when `missing` is 0. Do this after every new list and before its rows are loaded: a file that isn't in the bucket doesn't play.

## Add older commentary

Every page comes from one template (`passage` and `chapter` in `src/pages.js`) and is filled from the database when it is opened. No page or book has code of its own there: a new book needs data and settings only.

`config/commentary.yaml` (John) and `config/commentary-new-testament.yaml` (the other 26 books) list the sources, their rights and how they name each book. `pipeline/commentary.py` matches each note to its verses by the source's own headings or by the words it quotes, without AI. It has a small reader for each kind of file. `homilies` reads any sermons or commentary that go through a book, so another work printed that way needs only an entry in the config. Origen covers only parts of John and is tied to verses by hand. After adding a source, read a sample of the result. The texts stay in `data/commentary/` and are never committed.

Footnotes, linked passages, topic indexes and the published word list (`glosses`) are kept as one row for each source and verse in `apparatus`. The word list stands in for our own reading until there is one: strung together as the middle column, and word by word below. It is left out where its Greek differs from ours. The writers' counts for the first page's map are worked out in the build (`ties`).

`config/commentary-enchiridion.yaml` does the same for Epictetus' Handbook, with Simplicius in Stanhope's English of 1694. Its chapters are numbered differently, so the file ties each comment to the modern passages by hand. Another book needs its own file and a line under `commentary:` in `config/site.yaml`.

`/wisdom/credits` lists who made every text on the site and its licence, from each book's `credits:` and `translations:` and from the commentary files. Name the author, editor or translator there. One used for several books is listed once.

The menu has four entries, Read, Ideas, Get involved and About, and every page belongs to one of them. The first page holds only what the project is for, a sample passage, the map, the respect note and how far the work is. The wheel of the collection and the older commentary are under Read, and the costs and the progress under Get involved. A graph with nothing to draw says so. When a theme joins the codebook after a book was labelled, the charts say "not looked for yet" instead of a false 0%, or show a minimum where it was added in part. That comes from `codebook/versions.yaml` and `codebook/labelled.yaml` (see `codebook/README.md`); `not_looked_for:` and `at_least:` in `config/site.yaml` are no longer read. `/wisdom/progress/tags` lists what each book still needs checking for, and the view `to_review` gives it passage by passage.

Books with the same `part_of:` (such as New Testament) share one bar in the charts and one entry on the progress page, and each stays listed on its own below. `cited_as:` is the short name used in references (Matt, 1 Cor), so that a reference in a commentary opens the verse here once that book is loaded.

Some originals (Greek Origen, Latin Augustine) are CC BY-SA: once public, anything adapted from them must be shared under the same licence.

## The map of ideas on the first page

The first page draws every text as a dot, by tradition, for one idea at a time: orange for related words, blue for the labelled books. Testers get all of them. Visitors get only the texts and books that are open to everyone or to people with a free account (table `levels`); the rest is taken out before the data is sent. The titles are shown in Europe too, but never the words. The page part and the data are in `src/atlas.js`, the browser's script in `src/atlas-client.js`.

- The places of the dots and the word levels are a stored copy, in the table `atlas` (`site/atlas.sql`). After loading texts or a labelled book, or changing the lists of words, make it again: mcp/README.md, "The map of ideas". A labelled book that is not in the copy is left out of the map until then.
- The labels of the books and the comments of the early writers are counted at each visit.
- "Colorblind colors" swaps orange for yellow, in steps of lightness that hold in every kind of color blindness and in gray, and draws the labelled books as squares. The choice stays in the reader's browser.
- The comments that use a related word are in `echoes` and `echo_ties` (`site/echoes.sql`). Make them again after loading commentary or changing the lists of words: `node mcp/echoes.js live.sqlite > echoes.sql`, then load the file into the database `wisdom`.

`pipeline.site` and `pipeline.changes` leave these three tables alone. Without them, or without the sign-up, the page shows the smaller map (`src/map.js`).

## Money raised for a book

The table `raised` holds what has been given for a book that is not paid for yet, in cents. Only real amounts belong there. Enter them in the live database; the build leaves the table empty and `pipeline.changes` never touches its rows:

```sql
INSERT INTO raised VALUES ('<tradition>', '<id in corpus>', 4000) ON CONFLICT DO UPDATE SET cents = excluded.cents;
```

Books that cost $25 or more always show a bar (`LARGE` in `src/funding.js`), smaller ones once something is raised. The goal is the upper end of the estimate. A full load of `graph.sql` starts from an empty database, so copy this table first.

## Visitors in Europe

Visitors in Europe read only what is known to be cleared there (`src/europe.js`). Every other text, translation, commentary or recording stays listed, with a note in place of its words. What is cleared stands in the table `europe` of each database. What is missing from it is blocked. `python -m pipeline.europe TEXTS.csv BOOKS.csv` writes the rows from the rights check; load `data/site/europe-graph.sql` and `europe-texts.sql` into the two databases. The build leaves the table empty and `pipeline.changes` never touches it, so load it again after a full load.

The place comes from Cloudflare (`request.cf`), at each visit. An unknown place counts as Europe. Testers on the private site see everything, and can choose "See it as a visitor in Europe". A new table that holds words of others must be added to `tables()` in `src/europe.js`.
