// Fills and refreshes the full-text index (search.sql) on a schedule. It only reads from the graph (DB) and the texts (TEXTS), and
// writes to SEARCH alone. It has no address on the web. Texts whose words may not be shown are never indexed.
import { fold } from "./fold.js";

export const TEXT = 1e10; // passages.id = text * TEXT + chapter * 100000 + place
const READ = 2500; // passages read at once
const SIZE = 900_000; // letters written at once; D1 takes at most 2 MB in one value
const LEASE = 16 * 60; // seconds; a run lasts at most 15 minutes
const now = () => Math.floor(Date.now() / 1000);
const rows = async (db, sql, ...args) => (await db.prepare(sql).bind(...args).all()).results;

/** [[id, words], ...] cut into values small enough to send. */
function* parcels(pairs) {
  let part = [], size = 0;
  for (const p of pairs) {
    if (size > 0 && size + p[1].length > SIZE) { yield part; part = []; size = 0; }
    part.push(p);
    size += p[1].length;
  }
  if (part.length) yield part;
}
const add = (db, table, part) => db.prepare(`INSERT INTO ${table}(rowid, body) SELECT value ->> 0, value ->> 1 FROM json_each(?)`).bind(JSON.stringify(part));

/** The books and commentary of the graph. A book is replaced as a whole when its number of passages or letters changed. */
async function graph(env) {
  const [books, sources, old] = await Promise.all([
    rows(env.DB, `SELECT 'book:' || p.book id, COUNT(*) || ':' || SUM(LENGTH(p.text)) || ':' || COALESCE((SELECT COUNT(*) || ':' || SUM(LENGTH(t.text)) FROM passages q JOIN translations t ON t.passage = q.id WHERE q.book = p.book), '') stamp FROM passages p GROUP BY p.book`),
    rows(env.DB, "SELECT 'source:' || source id, COUNT(*) || ':' || SUM(LENGTH(text) + LENGTH(original) + LENGTH(title)) stamp FROM notes GROUP BY source"),
    rows(env.SEARCH, "SELECT id, stamp FROM units"),
  ]);
  const live = [...books, ...sources], had = new Map(old.map((u) => [u.id, u.stamp]));
  const s = env.SEARCH;
  const clear = (id) => [s.prepare("DELETE FROM graph WHERE rowid IN (SELECT id FROM entries WHERE unit = ?)").bind(id), s.prepare("DELETE FROM entries WHERE unit = ?").bind(id), s.prepare("DELETE FROM units WHERE id = ?").bind(id)];
  let changed = 0;
  for (const { id } of old) if (!live.some((u) => u.id === id)) { await s.batch(clear(id)); changed++; }
  for (const { id, stamp } of live) {
    if (had.get(id) === stamp) continue;
    const key = id.slice(id.indexOf(":") + 1);
    const items = id.startsWith("book:")
      ? await rows(env.DB, `SELECT 'original' kind, id item, '' translator, text body FROM passages WHERE book = ?1 AND text <> ''
          UNION ALL SELECT 'translation', t.passage, t.translator, t.text FROM translations t JOIN passages p ON p.id = t.passage WHERE p.book = ?1`, key)
      : await rows(env.DB, "SELECT 'commentary' kind, id item, '' translator, title || char(10) || text || char(10) || original body FROM notes WHERE source = ?", key);
    let next = (await s.prepare("SELECT COALESCE(MAX(id), 0) n FROM entries").first()).n;
    const kept = items.map((x) => [++next, x.kind, x.item, x.translator]);
    await s.batch([...clear(id),
      s.prepare("INSERT INTO entries SELECT value ->> 0, ?2, value ->> 1, value ->> 2, value ->> 3 FROM json_each(?1)").bind(JSON.stringify(kept), id),
      ...[...parcels(items.map((x, i) => [kept[i][0], fold(x.body)]))].map((p) => add(s, "graph", p)),
      s.prepare("INSERT INTO units VALUES (?, ?)").bind(id, stamp)]);
    changed++;
  }
  return changed;
}

/** The texts without labels, one after the other until the time is up. Each step stores how far it came together with its words. */
async function texts(env, until) {
  const s = env.SEARCH, last = Number(env.LAST_TEXT ?? Infinity); // LAST_TEXT stops early, to try the index on a part
  const [live, had] = await Promise.all([
    rows(env.TEXTS, "SELECT id, passages || ':' || words || ':' || chapters stamp FROM texts WHERE withheld = '' AND rights <> 'no' ORDER BY id"),
    rows(s, "SELECT * FROM texts"),
  ]);
  const old = new Map(had.map((t) => [t.id, t])), wanted = new Set(live.map((t) => t.id));
  // By single rowids: given a range, FTS5 goes through all eight million entries. words_docsize is its own list of what it holds.
  const clear = (id) => s.prepare("DELETE FROM words WHERE rowid IN (SELECT id FROM words_docsize WHERE id BETWEEN ? AND ?)").bind(id * TEXT, (id + 1) * TEXT - 1);
  for (const { id } of had) if (!wanted.has(id)) await s.batch([clear(id), s.prepare("DELETE FROM texts WHERE id = ?").bind(id)]);
  let written = 0;
  for (const { id, stamp } of live) {
    if (id > last) break;
    let t = old.get(id);
    if (t?.done && t.stamp === stamp) continue;
    if (t?.stamp !== stamp) {
      t = { upto: id * TEXT };
      await s.batch([...(old.has(id) ? [clear(id)] : []), s.prepare("INSERT OR REPLACE INTO texts VALUES (?, ?, ?, 0)").bind(id, stamp, t.upto)]);
    }
    for (let upto = t.upto, more = true; more;) {
      if (now() > until) return { written, finished: false };
      const got = await rows(env.TEXTS, `SELECT id, body FROM passages WHERE id > ? AND id < ? ORDER BY id LIMIT ${READ}`, upto, (id + 1) * TEXT);
      more = got.length === READ;
      if (got.length) upto = got.at(-1).id;
      const pairs = got.map((p) => [p.id, fold(p.body)]);
      const result = await s.batch([...[...parcels(pairs)].map((p) => add(s, "words", p)), s.prepare("UPDATE texts SET upto = ?, done = ? WHERE id = ?").bind(upto, more ? 0 : 1, id)]);
      written += result.reduce((n, r) => n + (r.meta.rows_written ?? 0), 0);
    }
  }
  return { written, finished: true };
}

export async function refresh(env, seconds = 13 * 60) {
  const start = now();
  const mine = await env.SEARCH.prepare("UPDATE run SET until = ? WHERE id = 1 AND until < ? RETURNING id").bind(start + LEASE, start).first();
  if (!mine) return null; // another run is at work
  let note;
  await env.SEARCH.prepare("DELETE FROM calls WHERE day < ?").bind(Math.floor(start / 86_400)).run(); // yesterday's counts have no use (limit.js)
  try {
    note = { graph: await graph(env), ...(await texts(env, start + seconds)) };
  } catch (e) {
    note = { error: String(e) };
    throw e;
  } finally {
    await env.SEARCH.prepare("UPDATE run SET until = 0, note = ? WHERE id = 1").bind(JSON.stringify({ at: new Date().toISOString(), seconds: now() - start, ...note })).run();
  }
  return note;
}

export default {
  async scheduled(event, env) {
    console.log(JSON.stringify({ message: "index", ...(await refresh(env)) }));
  },
};
