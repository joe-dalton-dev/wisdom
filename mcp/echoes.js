// Which older comments use a word related to a theme (src/related.js): the "related words" links of the map on the site's first page.
//   node mcp/echoes.js graph.sqlite > echoes.sql
// Run it again when comments or lists of words change, and load the result into the database wisdom (site/echoes.sql has the tables).
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";
import { ask, fold } from "./src/fold.js";
import { RELATED, question } from "./src/related.js";

const WORD = /[\p{L}\p{N}\p{M}\p{Co}]+/gu;

/** A list of related words as [{words, open}]; `open` when the last word may go on (begin*). */
const terms = (match) => [...match.matchAll(/"([^"]+)"(\*?)/g)].map(([, words, star]) => ({ words: words.split(" "), open: star === "*" }));

/** Every word of a text as the index has it, with its place in the text. */
export const tokens = (text) => [...text.matchAll(WORD)].flatMap((m) => (fold(m[0]).match(WORD) ?? []).map((word) => ({ word, start: m.index, end: m.index + m[0].length })));

export function finder(ids = Object.keys(RELATED)) {
  const exact = new Map(), open = new Map(); // first word (or its first three letters) -> the terms that begin with it
  const add = (map, key, x) => map.set(key, [...(map.get(key) ?? []), x]);
  for (const id of ids) for (const t of terms(ask(question(id, ["en", "grc", "la"])))) {
    if (t.words.length === 1 && t.open) add(open, t.words[0].slice(0, 3), { id, ...t }); else add(exact, t.words[0], { id, ...t });
  }
  /** Map of theme -> {start, length} of the first related word in the text. */
  return (text) => {
    const found = new Map(), ws = tokens(text);
    ws.forEach(({ word, start }, i) => {
      for (const t of [...(exact.get(word) ?? []), ...(open.get(word.slice(0, 3)) ?? [])]) {
        if (found.has(t.id)) continue;
        const last = t.words.length - 1;
        if (t.words.every((w, j) => { const x = ws[i + j]?.word; return x !== undefined && (j === last && t.open ? x.startsWith(w) : x === w); })) found.set(t.id, { start, length: ws[i + last].end - start });
      }
    });
    return found;
  };
}

const quote = (x) => (typeof x === "number" ? x : `'${String(x).replaceAll("'", "''")}'`);

function main(path) {
  const db = new DatabaseSync(path, { readOnly: true }), find = finder(), known = new Set(db.prepare("SELECT id FROM labels").all().map((l) => l.id)), rows = [];
  for (const n of db.prepare("SELECT id, title, text, original FROM notes ORDER BY id").all()) {
    // The title counts too, as in the index, but only the text or the original can show the word.
    const [title, english, first] = [n.title, n.text, n.original].map(find);
    for (const id of new Set([...english.keys(), ...first.keys(), ...title.keys()])) {
      if (!known.has(id)) continue; // love is a list of its own and no theme
      const at = english.get(id) ?? first.get(id);
      rows.push([id, n.id, english.has(id) ? "text" : first.has(id) ? "original" : "title", at?.start ?? 0, at?.length ?? 0]);
    }
  }
  console.log(readFileSync(new URL("../site/echoes.sql", import.meta.url), "utf8"));
  for (let i = 0; i < rows.length; i += 200) console.log(`INSERT INTO echoes VALUES ${rows.slice(i, i + 200).map((r) => `(${r.map(quote)})`).join(",")};`);
  // Counted as the ties are (count_ties in pipeline/site.py): a quotation whose full text is on the same verse is not counted there again.
  console.log(`INSERT INTO echo_ties SELECT p.book, CASE n.voice WHEN '' THEN s.author ELSE n.voice END, e.theme, s.published, COUNT(DISTINCT n.id)
  FROM echoes e JOIN notes n ON n.id = e.note JOIN sources s ON s.id = n.source JOIN note_passages np ON np.note = n.id JOIN passages p ON p.id = np.passage
  WHERE NOT EXISTS (SELECT 1 FROM note_links l JOIN note_passages wp ON wp.note = l.whole WHERE l.note = n.id AND wp.passage = np.passage) GROUP BY 1, 2, 3, 4;`);
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main(process.argv[2]);
