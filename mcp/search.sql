-- The full-text index of the graph and of the texts without labels: a database of its own, wisdom-search-2, filled by src/indexer.js.
-- It holds no copy of the words (content=''), only which word stands where. The words, and whether they may be shown, are always read
-- from the two source databases when someone asks. Word endings are taken off in src/endings.js before a word gets here. It can be dropped and built again at any time.
CREATE VIRTUAL TABLE words USING fts5(body, content='', contentless_delete=1, tokenize="unicode61 remove_diacritics 0 categories 'L* N* M* Co'");  -- rowid = passages.id in wisdom-texts
CREATE VIRTUAL TABLE graph USING fts5(body, content='', contentless_delete=1, tokenize="unicode61 remove_diacritics 0 categories 'L* N* M* Co'");  -- rowid = entries.id
CREATE TABLE entries (                          -- what each row of `graph` stands for in the database wisdom
  id INTEGER PRIMARY KEY, unit TEXT NOT NULL,   -- units.id
  kind TEXT NOT NULL CHECK (kind IN ('original', 'translation', 'commentary')),
  item TEXT NOT NULL,                           -- passages.id or notes.id
  translator TEXT NOT NULL                      -- translators.id for a translation
);
CREATE INDEX ix_entries ON entries(unit);
CREATE TABLE units (id TEXT PRIMARY KEY, stamp TEXT NOT NULL) WITHOUT ROWID;            -- a book or a source of commentary, as last indexed
CREATE TABLE texts (id INTEGER PRIMARY KEY, stamp TEXT NOT NULL, upto INTEGER NOT NULL, done INTEGER NOT NULL);  -- upto = the last passage indexed
CREATE TABLE run (id INTEGER PRIMARY KEY CHECK (id = 1), until INTEGER NOT NULL, note TEXT NOT NULL);  -- only one run at a time
INSERT INTO run VALUES (1, 0, '');
CREATE TABLE calls (                            -- src/limit.js: how often each person used the tools; kept when the index is built again
  person TEXT PRIMARY KEY,                      -- a hash, never the address
  day INTEGER NOT NULL, of_day INTEGER NOT NULL, minute INTEGER NOT NULL, of_minute INTEGER NOT NULL,
  rows INTEGER NOT NULL DEFAULT 0               -- rows of the databases read that day, for the limit on costs
) WITHOUT ROWID;
