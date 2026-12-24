-- Visitors who signed up, and who may read what. A database of its own (binding PEOPLE), because every load of the graph
-- replaces the graph's tables. Safe to run again: it adds what is missing and never changes or deletes a row.
-- Times are seconds since 1970. Keys sent by email and kept in cookies are stored only as SHA-256 hashes.
CREATE TABLE IF NOT EXISTS people (
  id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE,
  joined INTEGER NOT NULL, seen INTEGER NOT NULL,          -- first and latest visit while signed in
  list TEXT NOT NULL DEFAULT '' CHECK (list IN ('', 'asked', 'yes', 'left')),  -- the mailing list; write only to 'yes'
  list_wording TEXT NOT NULL DEFAULT '',                   -- the words they agreed to
  list_asked INTEGER, list_confirmed INTEGER, list_left INTEGER,
  country TEXT NOT NULL DEFAULT '', region TEXT NOT NULL DEFAULT '',  -- where they signed up: a country code, and the state in the US. Older databases need ALTER TABLE for both
  leave_key TEXT NOT NULL UNIQUE,                          -- for the link to leave the list, /wisdom/list/leave?key=
  track INTEGER NOT NULL DEFAULT 1                         -- 0: they asked us not to note their visits and the books they open.
                                                           -- An older database needs ALTER TABLE people ADD COLUMN track INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS links (                         -- keys sent by email, each good for one use
  hash TEXT PRIMARY KEY, purpose TEXT NOT NULL CHECK (purpose IN ('enter', 'list')), email TEXT NOT NULL,
  wants_list INTEGER NOT NULL, made INTEGER NOT NULL, expires INTEGER NOT NULL, used INTEGER
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS ix_links ON links(email, made);
CREATE TABLE IF NOT EXISTS codes (                         -- the short code in the same email as a link, for the browser that asked for it
  browser TEXT PRIMARY KEY, link TEXT NOT NULL,            -- the hash of that browser's cookie, and links.hash: the code ends when the link does
  code TEXT NOT NULL,                                      -- a hash of the cookie and the code together
  app INTEGER NOT NULL,                                    -- 1: an AI app is waiting in that browser
  tries INTEGER NOT NULL DEFAULT 0
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, person INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE, expires INTEGER NOT NULL) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS ix_sessions ON sessions(person);
CREATE TABLE IF NOT EXISTS visits (                        -- one row for each book a person opened
  person INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  book TEXT NOT NULL,                                      -- books.id, or text:<slug> for a text without labels
  first INTEGER NOT NULL, last INTEGER NOT NULL, pages INTEGER NOT NULL, PRIMARY KEY (person, book)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS connections (                   -- AI apps that readers connected (src/connect.js)
  id TEXT PRIMARY KEY, person INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  code TEXT UNIQUE, request TEXT NOT NULL,                 -- until the agent server has fetched the connection: the hash of the code, and what it asked for
  app TEXT NOT NULL,                                       -- the name the app gives itself
  country TEXT NOT NULL,                                   -- where the reader was when connecting, if in Europe: the app's servers may stand elsewhere
  made INTEGER NOT NULL, expires INTEGER NOT NULL
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS ix_connections ON connections(person);
CREATE TABLE IF NOT EXISTS tries (who TEXT NOT NULL, at INTEGER NOT NULL);  -- requests for a link, by a hash of the address on the internet that changes daily; kept one day
CREATE INDEX IF NOT EXISTS ix_tries ON tries(who, at);
CREATE TABLE IF NOT EXISTS sounds (day INTEGER PRIMARY KEY, n INTEGER NOT NULL);  -- about how often a recording was fetched on each day since 1970, by anyone (src/audio.js). Past the limit they stop until the next day
-- Who may read what: visitor (everyone), member (signed up) or tester (only the private site). What is not listed is for testers.
CREATE TABLE IF NOT EXISTS levels (what TEXT PRIMARY KEY, level TEXT NOT NULL CHECK (level IN ('visitor', 'member', 'tester'))) WITHOUT ROWID;
INSERT OR IGNORE INTO levels VALUES ('book:john', 'visitor'), ('book:enchiridion', 'visitor'),
('book:matthew', 'member'), ('book:mark', 'member'), ('book:luke', 'member'), ('book:acts', 'member'), ('book:romans', 'member'), ('book:1corinthians', 'member'), ('book:2corinthians', 'member'),
('book:galatians', 'member'), ('book:ephesians', 'member'), ('book:philippians', 'member'), ('book:colossians', 'member'), ('book:1thessalonians', 'member'), ('book:2thessalonians', 'member'),
('book:1timothy', 'member'), ('book:2timothy', 'member'), ('book:titus', 'member'), ('book:philemon', 'member'), ('book:hebrews', 'member'), ('book:james', 'member'), ('book:1peter', 'member'),
('book:2peter', 'member'), ('book:1john', 'member'), ('book:2john', 'member'), ('book:3john', 'member'), ('book:jude', 'member'), ('book:revelation', 'member'),
('book:providence', 'member'), ('book:shortness', 'member'), ('book:happylife', 'member'), ('book:meditations', 'member'),
('texts:free', 'member'), ('texts:noncommercial', 'member');
