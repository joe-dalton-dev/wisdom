-- The graph behind the website. Built by `python -m pipeline.site`; the master copy stays in results.sqlite on the PC.
-- Findings point at words in the original text, never at a translation.
DROP TABLE IF EXISTS findings;
DROP TABLE IF EXISTS labels;
DROP TABLE IF EXISTS translations;
DROP TABLE IF EXISTS translators;
DROP TABLE IF EXISTS passages;
DROP TABLE IF EXISTS books;
DROP TABLE IF EXISTS credits;
DROP TABLE IF EXISTS plan;
DROP TABLE IF EXISTS history;
DROP TABLE IF EXISTS meta;

CREATE TABLE books (
  id TEXT PRIMARY KEY, position INTEGER NOT NULL, title TEXT NOT NULL, short TEXT NOT NULL,
  language TEXT NOT NULL,                       -- as in HTML lang: grc, he, ar, la
  direction TEXT NOT NULL CHECK (direction IN ('ltr', 'rtl')),
  edition TEXT NOT NULL, licence TEXT NOT NULL,
  missing_note TEXT NOT NULL,                   -- shown where this edition leaves a verse out
  published INTEGER NOT NULL DEFAULT 0          -- 1 = may be shown when the site is public
);
CREATE TABLE passages (
  id TEXT PRIMARY KEY, book TEXT NOT NULL REFERENCES books(id), position INTEGER NOT NULL,
  chapter INTEGER NOT NULL, verse INTEGER NOT NULL, ref TEXT NOT NULL,
  text TEXT NOT NULL,                           -- the original; empty if this edition leaves the verse out
  labels TEXT NOT NULL,                         -- '' none yet, partly, draft, final
  speaker TEXT NOT NULL, speaker_confidence TEXT NOT NULL, addressee TEXT NOT NULL,
  note TEXT NOT NULL, review INTEGER NOT NULL
);
CREATE INDEX ix_passages ON passages(book, chapter, verse);
CREATE TABLE translators (
  id TEXT PRIMARY KEY, position INTEGER NOT NULL, name TEXT NOT NULL, licence TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('published', 'ai', 'checked')),  -- ai = made by AI, not yet checked
  checked_by TEXT NOT NULL, checked_on TEXT NOT NULL
);
CREATE TABLE translations (
  passage TEXT NOT NULL REFERENCES passages(id), translator TEXT NOT NULL REFERENCES translators(id), text TEXT NOT NULL,
  ref TEXT NOT NULL,                            -- the verse's number in this translation, where it differs
  PRIMARY KEY (passage, translator)
) WITHOUT ROWID;
CREATE TABLE labels (
  id TEXT PRIMARY KEY, kind TEXT NOT NULL,      -- theme or topic
  name TEXT NOT NULL, grouping TEXT NOT NULL, definition TEXT NOT NULL
);
CREATE TABLE findings (
  id INTEGER PRIMARY KEY, passage TEXT NOT NULL REFERENCES passages(id),
  kind TEXT NOT NULL,                           -- theme, topic, rule, social or mention
  label TEXT,                                   -- labels.id for themes and topics
  name TEXT NOT NULL, detail TEXT NOT NULL,
  weight INTEGER NOT NULL, confidence TEXT NOT NULL,
  in_passing INTEGER NOT NULL,                  -- 1 = said here but not what the verse is about; not counted
  words TEXT NOT NULL, start INTEGER, length INTEGER  -- place in passages.text, in UTF-16 units as JavaScript counts
);
CREATE INDEX ix_findings_passage ON findings(passage);
CREATE INDEX ix_findings_label ON findings(label, in_passing);
CREATE TABLE credits (position INTEGER PRIMARY KEY, book TEXT NOT NULL, about TEXT NOT NULL, text TEXT NOT NULL, url TEXT NOT NULL, licence TEXT NOT NULL, licence_url TEXT NOT NULL);
CREATE TABLE plan (position INTEGER PRIMARY KEY, title TEXT NOT NULL, status TEXT NOT NULL, note TEXT NOT NULL);
CREATE TABLE history (day TEXT NOT NULL, book TEXT NOT NULL, passages INTEGER NOT NULL, labelled INTEGER NOT NULL, review INTEGER NOT NULL, PRIMARY KEY (day, book));
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
