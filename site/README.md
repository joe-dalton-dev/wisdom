# Website

A small Cloudflare Worker that shows the graph at `/wisdom`. It reads one D1 database and serves plain HTML, with no JavaScript in the browser. The master copy of the data stays on the PC; the database can be rebuilt at any time.

| File | Does |
| --- | --- |
| `schema.sql` | The graph: books, passages, translations, labels, findings |
| `src/index.js` | Who may see the site, and which page answers which address |
| `src/pages.js` | The pages |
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
- `public`: everyone, but only books with `published: true` in `config/site.yaml`.

**Before switching to public, load only the books that are published.** The page filter is a second safeguard, not the first.

## Update the live site

The Worker is `wisdom`, its database is `wisdom` (D1, western Europe), and its sign-in is the Access application "Wisdom (private)".

```
python -m pipeline.site
cd site
npx wrangler d1 execute wisdom --remote --file ../data/site/graph.sql    # new data
npx wrangler deploy                                                       # new code
```

Loading replaces every table, so the data on Cloudflare is always exactly what the last export held.

## Add a book

Add a book by adding it to `config/site.yaml`. Set `direction: rtl` for Hebrew and Arabic. A translation needs a status: `published`, `ai` or `checked`; `checked` also needs `checked_by` and `checked_on`.
