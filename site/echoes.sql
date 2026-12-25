-- The "related words" links of the map on the first page (private site only). Filled by mcp/echoes.js, apart from the rest of the graph,
-- so that loading a book leaves them alone. The site works without these tables: it then draws only the links from the labels.
DROP TABLE IF EXISTS echoes;
DROP TABLE IF EXISTS echo_ties;
CREATE TABLE echoes (theme TEXT NOT NULL, note TEXT NOT NULL,       -- a comment that uses a word related to the theme
  field TEXT NOT NULL, start INTEGER NOT NULL, length INTEGER NOT NULL,  -- where the first one stands: in the English text, the original or the title
  PRIMARY KEY (theme, note)) WITHOUT ROWID;
CREATE TABLE echo_ties (book TEXT NOT NULL, writer TEXT NOT NULL, theme TEXT NOT NULL, published INTEGER NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (book, writer, theme, published)) WITHOUT ROWID;
