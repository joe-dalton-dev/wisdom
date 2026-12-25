-- The map of ideas on the first page (private site only): every text with its place on the map and how far each theme's words stand out in it.
-- One JSON text in parts, made by pipeline/atlas.py and mcp/atlas/layout.js, apart from the rest of the graph. Without it the page shows the smaller map.
DROP TABLE IF EXISTS atlas;
CREATE TABLE atlas (part INTEGER PRIMARY KEY, body TEXT NOT NULL);
