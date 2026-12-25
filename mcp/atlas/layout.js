// Places every text on the map of ideas and writes it as SQL for the table `atlas` (site/atlas.sql).
//   node mcp/atlas/layout.js SCORES.json GRAPH.sqlite > atlas.sql     SCORES.json is what pipeline/atlas.py wrote
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { hierarchy, pack, packEnclose, packSiblings } from "d3-hierarchy";
import { finder } from "../echoes.js";

const [scores, graph] = process.argv.slice(2), D = JSON.parse(readFileSync(scores, "utf8")), db = new DatabaseSync(graph, { readOnly: true });
const short = (v) => Math.round(v * 100) / 100;

// A labelled book stands on the map apart from the plain texts, in the subgenre it has in the list of the collection.
const find = finder(), words = Map.groupBy(db.prepare("SELECT passage, text FROM translations").all(), (x) => x.passage);
const labels = Map.groupBy(db.prepare("SELECT DISTINCT passage, label FROM findings WHERE kind = 'theme' AND in_passing = 0").all(), (x) => x.passage);
const books = db.prepare("SELECT b.id, b.title, c.tradition, g.name genre FROM books b LEFT JOIN corpus c ON c.book = b.id LEFT JOIN subgenres g ON g.tradition = c.tradition AND g.id = c.genre GROUP BY b.id ORDER BY b.position").all().map((b) => {
  if (!b.tradition) throw new Error(`${b.id} is not in the list of the collection`);
  const said = D.themes.map(() => 0), both = D.themes.map(() => 0), passages = db.prepare("SELECT id, text FROM passages WHERE book = ?").all(b.id);
  for (const p of passages) {
    const here = new Set([p.text, ...(words.get(p.id) ?? []).map((x) => x.text)].flatMap((t) => [...find(t).keys()])), carries = new Set((labels.get(p.id) ?? []).map((x) => x.label));
    D.themes.forEach((t, i) => { if (here.has(t.id)) { said[i]++; if (carries.has(t.id)) both[i]++; } });
  }
  return { id: b.id, title: b.title, genre: b.genre, tradition: D.traditions.findIndex((t) => t.id === b.tradition), size: passages.length, said, both };
});

const area = (n) => n ** 0.42 / 8; // long texts are bigger, but short ones must stay in sight
const tree = { children: D.traditions.map((_, d) => {
  const at = Map.groupBy([...D.texts.map((t, i) => ({ t, i, value: Math.max(2, area(t.words)) })), ...books.map((t, b) => ({ t, b, value: Math.max(26, 3.6 * area(t.size * 22)) }))].filter((x) => x.t.tradition === d), (x) => x.t.genre);
  return { d, children: [...at].map(([genre, children]) => ({ genre, children })) };
}) };
const root = hierarchy(tree).sum((x) => x.value ?? 0).sort((a, b) => b.value - a.value);
pack().size([1000, 1000]).padding((n) => [9, 2.2][n.depth] ?? 0.35)(root);

const genres = [];
for (const t of root.children) {
  Object.assign(D.traditions[t.data.d], { x: short(t.x), y: short(t.y), r: short(t.r) });
  for (const g of t.children ?? []) {
    genres.push({ name: g.data.genre, d: t.data.d, x: short(g.x), y: short(g.y), r: short(g.r), n: g.children.length });
    for (const c of g.children) Object.assign(c.data.t, { g: genres.length - 1, at: [c.x, c.y, c.r].map(short) });
  }
}
// The pages for one shelf draw only its traditions, moved together: where each goes, and the circle around them all.
const shelves = Object.fromEntries([...new Set(D.traditions.map((t) => t.shelf))].map((shelf) => {
  const own = D.traditions.map((t, d) => ({ d, r: t.r + 4.5, shelf: t.shelf })).filter((t) => t.shelf === shelf && t.r > 4.5).sort((a, b) => b.r - a.r), round = packEnclose(packSiblings(own));
  return [shelf, { r: short(round.r), at: Object.fromEntries(own.map((t) => [t.d, [short(t.x - round.x), short(t.y - round.y)]])) }];
}));

const body = JSON.stringify({ ...D, genres, shelves, texts: D.texts.map((t) => [t.title, t.by, t.g, t.words, t.language, t.slug, t.levels, ...t.at]), books: books.map(({ id, title, g, at, said, both }) => ({ id, title, g, at, said, both })) });
console.log(readFileSync(new URL("../../site/atlas.sql", import.meta.url), "utf8").replace(/^\s*--.*\n/gm, ""));
for (let i = 0, from = 0; from < body.length; i++) {
  let to = from + 30000;
  if (/[\ud800-\udbff]/.test(body[to - 1] ?? "")) to--; // never cut a sign in half
  console.log(`INSERT INTO atlas VALUES (${i},'${body.slice(from, to).replaceAll("'", "''")}');`);
  from = to;
}
