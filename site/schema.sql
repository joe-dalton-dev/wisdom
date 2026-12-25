-- The graph behind the website. Built by `python -m pipeline.site`; the master copy stays in results.sqlite on the PC.
-- Findings point at words in the original text, never at a translation.
DROP VIEW IF EXISTS to_review;
DROP TABLE IF EXISTS book_checks;
DROP TABLE IF EXISTS book_versions;
DROP TABLE IF EXISTS tag_ideas;
DROP TABLE IF EXISTS tag_changes;
DROP TABLE IF EXISTS tag_versions;
DROP TABLE IF EXISTS featured;
DROP TABLE IF EXISTS reading_notes;
DROP TABLE IF EXISTS reading_words;
DROP TABLE IF EXISTS reading_marks;
DROP TABLE IF EXISTS readings;
DROP TABLE IF EXISTS note_links;
DROP TABLE IF EXISTS note_refs;
DROP TABLE IF EXISTS note_passages;
DROP TABLE IF EXISTS notes;
DROP TABLE IF EXISTS apparatus;
DROP TABLE IF EXISTS ties;
DROP TABLE IF EXISTS sources;
DROP TABLE IF EXISTS findings;
DROP TABLE IF EXISTS labels;
DROP TABLE IF EXISTS recordings;
DROP TABLE IF EXISTS breaks;
DROP TABLE IF EXISTS chapter_texts;
DROP TABLE IF EXISTS translation_notes;
DROP TABLE IF EXISTS translations;
DROP TABLE IF EXISTS translators;
DROP TABLE IF EXISTS passages;
DROP TABLE IF EXISTS books;
DROP TABLE IF EXISTS europe;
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
  published INTEGER NOT NULL DEFAULT 0,         -- 1 = may be shown when the site is public
  unit TEXT NOT NULL DEFAULT 'verse',           -- what one passage is called: verse, passage
  shelf TEXT NOT NULL CHECK (shelf IN ('religious', 'philosophical'))  -- its tab on the first page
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
CREATE INDEX ix_passages_position ON passages(book, position);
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
CREATE TABLE translation_notes (                -- where a piece of a translation doesn't match its passage exactly
  passage TEXT NOT NULL REFERENCES passages(id), translator TEXT NOT NULL REFERENCES translators(id), note TEXT NOT NULL,
  PRIMARY KEY (passage, translator)
) WITHOUT ROWID;
-- Verses we translated closely ourselves (pipeline/readings.py). The translation itself is in translations.
CREATE TABLE readings (
  passage TEXT PRIMARY KEY REFERENCES passages(id),
  status TEXT NOT NULL CHECK (status IN ('agrees', 'smoothed', 'two meanings', 'copies differ')),
  label TEXT NOT NULL
);
CREATE TABLE reading_marks (                    -- where the versions part, or the original is uncertain
  passage TEXT NOT NULL REFERENCES passages(id), translator TEXT NOT NULL,  -- '' = the original
  start INTEGER NOT NULL, length INTEGER NOT NULL, PRIMARY KEY (passage, translator, start)
) WITHOUT ROWID;
CREATE TABLE reading_words (passage TEXT NOT NULL REFERENCES passages(id), position INTEGER NOT NULL, original TEXT NOT NULL, gloss TEXT NOT NULL, PRIMARY KEY (passage, position)) WITHOUT ROWID;
CREATE TABLE reading_notes (passage TEXT NOT NULL REFERENCES passages(id), position INTEGER NOT NULL, title TEXT NOT NULL, text TEXT NOT NULL, PRIMARY KEY (passage, position)) WITHOUT ROWID;
CREATE TABLE chapter_texts (                    -- a translation that its publisher divides into chapters
  book TEXT NOT NULL REFERENCES books(id), chapter INTEGER NOT NULL, translator TEXT NOT NULL REFERENCES translators(id), text TEXT NOT NULL,
  PRIMARY KEY (book, chapter, translator)
) WITHOUT ROWID;
CREATE TABLE breaks (                           -- passages that start a paragraph when a chapter is read through (pipeline/site.py, paragraphs)
  passage TEXT PRIMARY KEY REFERENCES passages(id), kind TEXT NOT NULL CHECK (kind IN ('prose', 'verse'))
) WITHOUT ROWID;
CREATE TABLE recordings (                       -- a chapter of a translation read aloud (pipeline/recordings.py)
  book TEXT NOT NULL REFERENCES books(id), chapter INTEGER NOT NULL, translator TEXT NOT NULL REFERENCES translators(id),
  reader TEXT NOT NULL, licence TEXT NOT NULL, licence_url TEXT NOT NULL,
  page TEXT NOT NULL,                           -- where the recording comes from
  url TEXT NOT NULL,                            -- the sound file; its host must be in media-src in src/index.js
  seconds INTEGER NOT NULL,
  place INTEGER NOT NULL,                       -- 1, 2 and so on where a chapter has several files
  covers TEXT NOT NULL,                         -- what the file holds, if that is not exactly the chapter
  PRIMARY KEY (book, chapter, translator, place)
) WITHOUT ROWID;
CREATE INDEX ix_recordings ON recordings(url);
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
CREATE INDEX ix_findings_both ON findings(passage, label);
-- Older commentary, footnotes and cross-references (pipeline/commentary.py).
-- (kind is also glosses, a word list. The comment inside stays as it is, because pipeline/changes.py compares it.)
CREATE TABLE sources (
  id TEXT PRIMARY KEY, position INTEGER NOT NULL, book TEXT NOT NULL REFERENCES books(id),
  kind TEXT NOT NULL,                           -- commentary, textual, crossrefs or index
  author TEXT NOT NULL, lived TEXT NOT NULL, work TEXT NOT NULL,
  language TEXT NOT NULL,                       -- of notes.original; '' if the original is not linked
  edition TEXT NOT NULL, licence TEXT NOT NULL, credit TEXT NOT NULL, url TEXT NOT NULL, about TEXT NOT NULL,
  placed TEXT NOT NULL,                         -- how its notes were matched to verses
  published INTEGER NOT NULL DEFAULT 0          -- 1 = may be shown when the site is public
);
CREATE TABLE notes (
  id TEXT PRIMARY KEY, source TEXT NOT NULL REFERENCES sources(id), position INTEGER NOT NULL, title TEXT NOT NULL,
  voice TEXT NOT NULL, voice_lived TEXT NOT NULL,  -- the writer quoted, where the source is a collection
  text TEXT NOT NULL, original TEXT NOT NULL,      -- English and original; one paragraph a line
  how TEXT NOT NULL                                -- how this note was matched, where that varies within a source
);
CREATE INDEX ix_notes ON notes(source, position);
CREATE INDEX ix_notes_voice ON notes(voice);
CREATE TABLE note_passages (note TEXT NOT NULL REFERENCES notes(id), passage TEXT NOT NULL REFERENCES passages(id), PRIMARY KEY (passage, note)) WITHOUT ROWID;
CREATE INDEX ix_note_passages ON note_passages(note);
CREATE TABLE note_refs (note TEXT NOT NULL REFERENCES notes(id), position INTEGER NOT NULL, ref TEXT NOT NULL, bible_book TEXT NOT NULL, passage TEXT REFERENCES passages(id), PRIMARY KEY (note, position)) WITHOUT ROWID;
CREATE TABLE note_links (note TEXT NOT NULL REFERENCES notes(id), whole TEXT NOT NULL REFERENCES notes(id), PRIMARY KEY (note, whole)) WITHOUT ROWID;  -- a quotation and the full work it comes from
CREATE INDEX ix_note_links ON note_links(whole);
-- What the other kinds of source say about a verse, one row each, as JSON. textual: [[words, editions, others]]. crossrefs: [[phrase, [[ref, passage or null]]]].
-- index: [heading]. glosses: [[word, English]]. n counts the entries.
CREATE TABLE apparatus (source TEXT NOT NULL REFERENCES sources(id), passage TEXT NOT NULL REFERENCES passages(id), n INTEGER NOT NULL, body TEXT NOT NULL, PRIMARY KEY (source, passage)) WITHOUT ROWID;
CREATE INDEX ix_apparatus ON apparatus(passage);  -- without it every verse page reads the whole table
-- For the map on the first page: how many comments a writer has in a book (theme ''), and on verses with a theme. Counted when the graph is built, because counting reads every comment.
CREATE TABLE ties (book TEXT NOT NULL REFERENCES books(id), writer TEXT NOT NULL, theme TEXT NOT NULL, published INTEGER NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (book, writer, theme, published)) WITHOUT ROWID;
CREATE TABLE credits (position INTEGER PRIMARY KEY, book TEXT NOT NULL, about TEXT NOT NULL, text TEXT NOT NULL, url TEXT NOT NULL, licence TEXT NOT NULL, licence_url TEXT NOT NULL);
-- The whole collection and what it costs to label (pipeline/corpus.py). Costs are worked out from `words` and the rates in meta.
CREATE TABLE traditions (id TEXT PRIMARY KEY, position INTEGER NOT NULL, name TEXT NOT NULL, shelf TEXT NOT NULL);
CREATE TABLE subgenres (tradition TEXT NOT NULL REFERENCES traditions(id), id TEXT NOT NULL, position INTEGER NOT NULL, name TEXT NOT NULL, PRIMARY KEY (tradition, id)) WITHOUT ROWID;
CREATE TABLE goals (id INTEGER PRIMARY KEY, name TEXT NOT NULL, shelf TEXT NOT NULL);  -- the parts of the core list, in order
CREATE TABLE holdings (position INTEGER PRIMARY KEY, name TEXT NOT NULL, url TEXT NOT NULL, texts INTEGER NOT NULL, terms TEXT NOT NULL);  -- where the collection came from, for the credits
CREATE TABLE corpus (
  tradition TEXT NOT NULL REFERENCES traditions(id), id TEXT NOT NULL,
  collection TEXT NOT NULL, title TEXT NOT NULL, author TEXT NOT NULL,
  language TEXT NOT NULL,                       -- what would be read: the original, or the English where that is all we have
  words INTEGER NOT NULL,                       -- of English length
  goal INTEGER NOT NULL,                        -- goals.id, 0 = not on the core list
  status TEXT NOT NULL,                         -- done, running, next or ''
  cents INTEGER,                                -- the real bill once it is done; before that, a closer estimate than its length gives
  book TEXT,                                    -- books.id where it can be read on this site
  note TEXT NOT NULL, edition TEXT NOT NULL,  -- author, editor or translator in full
  source TEXT NOT NULL, rights TEXT NOT NULL,
  genre TEXT NOT NULL,                          -- subgenres.id
  PRIMARY KEY (tradition, id), FOREIGN KEY (tradition, genre) REFERENCES subgenres(tradition, id)
) WITHOUT ROWID;
CREATE INDEX ix_corpus_goal ON corpus(goal) WHERE goal > 0;
-- Money received for a book that is not paid for yet, in cents. Real amounts only, entered in the live database: the build leaves this table empty, and pipeline.changes never touches its rows.
CREATE TABLE europe (                           -- what visitors in Europe may read (pipeline/europe.py). What is missing here is blocked for them (src/europe.js)
  kind TEXT NOT NULL,                           -- book (its original), translation, source, or recording (id: recordings.page)
  id TEXT NOT NULL,
  not_in TEXT NOT NULL,                         -- codes of the countries in Europe where it is still blocked
  PRIMARY KEY (kind, id)
) WITHOUT ROWID;
CREATE TABLE raised (tradition TEXT NOT NULL, id TEXT NOT NULL, cents INTEGER NOT NULL CHECK (cents >= 0), PRIMARY KEY (tradition, id)) WITHOUT ROWID;
CREATE TABLE featured (passage TEXT PRIMARY KEY REFERENCES passages(id), label TEXT NOT NULL);  -- the passage worked through on each tab
CREATE TABLE history (day TEXT NOT NULL, book TEXT NOT NULL, passages INTEGER NOT NULL, labelled INTEGER NOT NULL, review INTEGER NOT NULL, PRIMARY KEY (day, book));
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
-- Versions of the theme list, and what each book was labelled with (pipeline/versions.py).
CREATE TABLE tag_versions (version TEXT PRIMARY KEY, position INTEGER NOT NULL, day TEXT NOT NULL, note TEXT NOT NULL) WITHOUT ROWID;
CREATE TABLE tag_changes (
  version TEXT NOT NULL REFERENCES tag_versions(version), label TEXT NOT NULL, name TEXT NOT NULL,
  how TEXT NOT NULL CHECK (how IN ('new', 'wider', 'narrower')),
  what TEXT NOT NULL, PRIMARY KEY (version, label)
) WITHOUT ROWID;
CREATE TABLE tag_ideas (position INTEGER PRIMARY KEY, name TEXT NOT NULL, found_in TEXT NOT NULL);  -- suggested, not decided
CREATE TABLE book_versions (book TEXT PRIMARY KEY REFERENCES books(id), version TEXT NOT NULL REFERENCES tag_versions(version), method TEXT NOT NULL, day TEXT NOT NULL) WITHOUT ROWID;
CREATE TABLE book_checks (                      -- changes to the list that the book has not been read again for
  book TEXT NOT NULL REFERENCES books(id), label TEXT NOT NULL, version TEXT NOT NULL,
  partly INTEGER NOT NULL,                      -- 1 = already added where the first readers had suggested it
  PRIMARY KEY (book, label, version), FOREIGN KEY (version, label) REFERENCES tag_changes(version, label)
) WITHOUT ROWID;
-- Every labelled passage with every theme it still needs checking for. Worked out, not stored, so a new theme costs a few rows and not one per passage.
CREATE VIEW to_review AS
SELECT p.id AS passage, p.book AS book, c.label AS label, t.name AS name, t.how AS how, t.what AS what, c.version AS version, c.partly AS partly
FROM passages p JOIN book_checks c ON c.book = p.book JOIN tag_changes t ON t.version = c.version AND t.label = c.label
WHERE p.labels IN ('draft', 'final') AND (t.how = 'narrower') = EXISTS (SELECT 1 FROM findings f WHERE f.passage = p.id AND f.label = c.label);
