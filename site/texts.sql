-- The words of every text in the collection, without labels. A database of its own (wisdom-texts), built by `python -m pipeline.texts`.
-- It is kept apart from the graph because it is about fifty times as large. `places` leads from a text's row in the graph's `corpus` to its words.
DROP TABLE IF EXISTS about;
DROP TABLE IF EXISTS europe;
DROP TABLE IF EXISTS recordings;
DROP TABLE IF EXISTS places;
DROP TABLE IF EXISTS links;
DROP TABLE IF EXISTS within;
DROP TABLE IF EXISTS passages;
DROP TABLE IF EXISTS chapters;
DROP TABLE IF EXISTS texts;
CREATE TABLE texts (
  id INTEGER PRIMARY KEY, slug TEXT NOT NULL UNIQUE,
  source_id TEXT NOT NULL,                      -- its id in the index of the collection
  title TEXT NOT NULL, author TEXT NOT NULL,
  language TEXT NOT NULL, lang TEXT NOT NULL, direction TEXT NOT NULL CHECK (direction IN ('ltr', 'rtl')),
  translation INTEGER NOT NULL,                 -- 1 = a translation
  words INTEGER NOT NULL, chapters INTEGER NOT NULL, passages INTEGER NOT NULL,
  credit TEXT NOT NULL, url TEXT NOT NULL,
  problem TEXT NOT NULL,                        -- what is wrong with this copy, such as an uncorrected scan
  withheld TEXT NOT NULL,                       -- why its words may not be shown; '' if they may
  rights TEXT NOT NULL DEFAULT 'check'          -- free (public domain or an open licence), noncommercial, check (nobody has checked), no
);
CREATE TABLE chapters (text INTEGER NOT NULL, n INTEGER NOT NULL, key TEXT NOT NULL, title TEXT NOT NULL, passages INTEGER NOT NULL, PRIMARY KEY (text, n)) WITHOUT ROWID;
CREATE TABLE passages (                         -- one key and no index, because this table has millions of rows
  id INTEGER PRIMARY KEY,                       -- texts.id * 10000000000 + chapters.n * 100000 + place in the chapter
  kind TEXT NOT NULL,                           -- '' passage, h heading, s speaker, n note at the foot of the page
  ref TEXT NOT NULL,                            -- its number in the source, within the chapter; '' if it has none
  body TEXT NOT NULL
);
CREATE TABLE links (original INTEGER NOT NULL, translation INTEGER NOT NULL, partly INTEGER NOT NULL, PRIMARY KEY (original, translation)) WITHOUT ROWID;
CREATE INDEX ix_links ON links(translation);
CREATE TABLE within (original INTEGER NOT NULL, book INTEGER NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (original, book, n)) WITHOUT ROWID;  -- a translation of `original` that is one chapter of a larger book
CREATE TABLE places (tradition TEXT NOT NULL, key TEXT NOT NULL, text INTEGER NOT NULL, first INTEGER NOT NULL, last INTEGER NOT NULL, PRIMARY KEY (tradition, key)) WITHOUT ROWID;  -- corpus.tradition, corpus.id, and the chapters it fills
CREATE TABLE recordings (                       -- a chapter read aloud (pipeline/recordings.py)
  text INTEGER NOT NULL, n INTEGER NOT NULL,    -- as in chapters
  reader TEXT NOT NULL, licence TEXT NOT NULL, licence_url TEXT NOT NULL, page TEXT NOT NULL, url TEXT NOT NULL,
  seconds INTEGER NOT NULL,
  place INTEGER NOT NULL, covers TEXT NOT NULL, -- as in schema.sql
  PRIMARY KEY (text, n, place)
) WITHOUT ROWID;
CREATE INDEX ix_recordings ON recordings(url);
CREATE TABLE europe (                           -- what visitors in Europe may read (pipeline/europe.py). What is missing here is blocked for them (src/europe.js)
  kind TEXT NOT NULL,                           -- text (id: texts.source_id) or recording (id: recordings.page)
  id TEXT NOT NULL,
  not_in TEXT NOT NULL,                         -- codes of the countries in Europe where it is still blocked
  PRIMARY KEY (kind, id)
) WITHOUT ROWID;
CREATE TABLE about (key TEXT PRIMARY KEY, value TEXT NOT NULL);
