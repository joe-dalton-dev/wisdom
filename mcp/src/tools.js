// What agents can do with the graph: look, search and read. Every query here is a SELECT, and every answer names its source and rights.
import { z } from "zod";
import { BLOCKED, MARK } from "../../site/src/europe.js";
import { ask } from "./fold.js";
import { TEXT } from "./indexer.js";
import { keyOf, languagesOf, question, RELATED } from "./related.js";

const SITE = "https://firstscrolls.com";
const COMMON = 550_000; // passages with the words of a question ("god" is in 503,000); sorting more than that keeps the index busy for seconds, and it answers one question at a time
const CHAPTER = 1e5; // passages.id = text * TEXT + chapter * CHAPTER + place
const LONG = 24_000; // letters of text in one answer
const RIGHTS = {
  free: "Public domain or an open licence. Give the credit line; share-alike licences also ask that changed copies keep the licence.",
  noncommercial: "Non-commercial use only, with the credit line.",
  check: "Rights not settled. For private reading by testers only: do not republish or quote at length.",
  no: "May not be shown.",
};
const NOTICE = "Themes, rules and other findings were made by AI models. Confidence measures how far the models agree, not scholarly truth.";
const AI = "made by AI, not yet checked by a scholar";

/** A mistake the caller can put right; its words are the answer. */
class Mistake extends Error {}
const rows = async (db, sql, ...args) => (await db.prepare(sql).bind(...args).all()).results;
const list = (xs) => JSON.stringify(xs);
const cut = (s, n) => (s.length > n ? `${s.slice(0, n).trimEnd()} …` : s);
const some = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== "" && !(Array.isArray(v) && v.length === 0)));
const like = (s) => { // D1 takes patterns of up to 50 bytes
  let p = "";
  for (const c of s) { const next = p + (/[\\%_]/.test(c) ? `\\${c}` : c); if (new TextEncoder().encode(next).length > 48) break; p = next; }
  return `%${p}%`;
};

/** Who is asking decides what is open. Testers see everything that is not withheld. A reader sees the books and kinds of rights that the site names for them
 *  (BOOKS, RIGHTS), and nothing without them. In Europe (COUNTRY) the databases themselves leave blocked words out: readers.js. */
const tester = (env) => env.AUDIENCE === "tester";
const quoted = (xs) => (xs ?? []).filter((x) => /^[a-z0-9_]+$/.test(x)).map((x) => `'${x}'`).join(", ");
const openTexts = (env, t = "") => `${t}withheld = '' AND ${t}rights IN (${tester(env) ? "'free', 'noncommercial', 'check'" : quoted(env.RIGHTS?.filter((x) => x === "free" || x === "noncommercial"))})`;
const openBooks = (env, column = "b.id") => (tester(env) ? "1 = 1" : `${column} IN (${quoted(env.BOOKS)})`);

async function book(env, id) {
  const [b] = await rows(env.DB, `SELECT * FROM books b WHERE (id = ?1 OR title = ?1 COLLATE NOCASE OR short = ?1 COLLATE NOCASE) AND ${openBooks(env)}`, id);
  if (!b) throw new Mistake(`No labelled book "${id}". about_the_collection lists the ids. Texts without labels are found with find_texts.`);
  return b;
}
async function theme(env, name) {
  const found = await rows(env.DB, "SELECT * FROM labels WHERE id = ?1 COLLATE NOCASE OR name = ?1 COLLATE NOCASE", name);
  const near = found.length ? found : await rows(env.DB, "SELECT * FROM labels WHERE name LIKE ? ESCAPE '\\' ORDER BY kind, name", like(name));
  if (near.length === 1) return near[0];
  throw new Mistake(near.length ? `"${name}" fits several themes: ${near.map((l) => `${l.name} (${l.id})`).join(", ")}.` : `No theme "${name}". list_themes shows them all.`);
}
const credits = async (env, books) => (await rows(env.DB, "SELECT book, about, text, licence, url FROM credits WHERE book IN (SELECT value FROM json_each(?)) ORDER BY position", list(books)));

/** Labelled passages by id, in the order given: the original, its translations and its themes. */
async function passages(env, ids) {
  const [ps, ts, fs] = await Promise.all([
    rows(env.DB, `SELECT p.*, b.title, b.language, b.licence FROM passages p JOIN books b ON b.id = p.book WHERE p.id IN (SELECT value FROM json_each(?)) AND ${openBooks(env)}`, list(ids)),
    rows(env.DB, "SELECT t.passage, t.text, r.name, r.status, r.licence FROM translations t JOIN translators r ON r.id = t.translator WHERE t.passage IN (SELECT value FROM json_each(?)) ORDER BY r.position", list(ids)),
    rows(env.DB, "SELECT passage, name, confidence, in_passing FROM findings WHERE kind = 'theme' AND passage IN (SELECT value FROM json_each(?)) ORDER BY weight DESC", list(ids)),
  ]);
  const at = new Map(ps.map((p) => [p.id, p]));
  return ids.filter((id) => at.has(id)).map((id) => {
    const p = at.get(id);
    return some({
      id, book: p.book, reference: `${p.title} ${p.ref}`, language: p.language, original: p.text || "(this edition leaves the verse out)",
      translations: ts.filter((t) => t.passage === id).map((t) => ({ by: t.status === "ai" ? `${t.name}, ${AI}` : t.name, text: t.text, licence: t.licence })),
      themes: fs.filter((f) => f.passage === id && !f.in_passing).map((f) => `${f.name} (${f.confidence})`),
      licence_of_original: p.licence, page: `${SITE}/${p.book}/${p.chapter}/${p.verse}`,
    });
  });
}

const describe = (t) => some({
  text: t.slug, title: t.title, author: t.author, language: t.language, is_translation: t.translation === 1, words: t.words, parts: t.chapters,
  known_problem: t.problem, rights: t.rights, page: `${SITE}/texts/${t.slug}`,
});

const q = z.string().trim().min(1).max(300).describe('Words to look for; all must occur in one passage. "a phrase" in quotes, OR between alternatives, -word to leave out, begin* for beginnings of three letters or more. Accents and vowel points do not matter. Search in the language of the text.');
const limit = (most, usual) => z.number().int().min(1).max(most).default(usual).describe(`How many results, up to ${most}`);

export const TOOLS = {
  about_the_collection: {
    title: "About the collection",
    description: "What First Scrolls holds: the labelled books with their ids, how many texts without labels there are in each language, how the labels were made, and the rights that apply.",
    input: {},
    async run(env) {
      const [books, languages, [all], [updated]] = await Promise.all([
        rows(env.DB, `SELECT b.id, b.title, b.language, b.shelf, b.licence, b.unit, COUNT(p.id) passages, MAX(p.chapter) chapters FROM books b JOIN passages p ON p.book = b.id WHERE ${openBooks(env)} GROUP BY b.id ORDER BY b.position`),
        rows(env.TEXTS, `SELECT language, COUNT(*) texts FROM texts WHERE ${openTexts(env)} GROUP BY language ORDER BY texts DESC LIMIT 200`),
        rows(env.TEXTS, `SELECT COUNT(*) texts, SUM(passages) passages FROM texts WHERE ${openTexts(env)}`),
        rows(env.DB, "SELECT value FROM meta WHERE key = 'updated'"),
      ]);
      return {
        what: "First Scrolls is a knowledge graph of religious and philosophical texts. Labelled books carry themes, rules, people and commentary for every passage. The other texts are there as plain words.",
        labelled_books: books, texts_without_labels: { ...all, by_language: languages },
        how_labels_were_made: NOTICE, blocked_in_europe: env.COUNTRY ? "This connection was made from Europe. Texts that are not cleared there are left out or marked." : undefined, rights: tester(env) ? RIGHTS : { free: RIGHTS.free, noncommercial: RIGHTS.noncommercial }, updated: updated?.value, site: SITE,
      };
    },
  },
  list_themes: {
    title: "List themes",
    description: "The themes and topics that passages of the labelled books are marked with: id, name, group, definition, and how many passages carry each one, in all books or in one.",
    input: { book: z.string().max(60).optional().describe("Id of a labelled book, such as john") },
    async run(env, a) {
      const b = a.book && (await book(env, a.book));
      const themes = await rows(env.DB, `SELECT l.id, l.kind, l.name, l.grouping "group", l.definition, COUNT(DISTINCT p.id) passages FROM labels l LEFT JOIN findings f ON f.label = l.id AND f.in_passing = 0
        LEFT JOIN passages p ON p.id = f.passage AND p.book IN (SELECT id FROM books b WHERE ${openBooks(env)} AND (?1 = '' OR b.id = ?1)) GROUP BY l.id ORDER BY l.kind, l.grouping, l.name`, b ? b.id : "");
      const missed = b ? await skipped(env, [b.id]) : new Map();
      return some({ book: b?.title, themes, not_looked_for_in_this_book: b && missed.get(b.id), note: "A theme added after a book was labelled was not looked for in it, so a count of 0 there does not mean that the theme is absent." });
    },
  },
  search_labelled_books: {
    title: "Search the labelled books",
    description: "Full-text search in the labelled books (the New Testament and Stoic works): in the originals, the translations and the older commentary linked to them. Returns the passages with original, translations, themes and page.",
    input: {
      query: q, book: z.string().max(60).optional().describe("Id of a labelled book, to search only there"),
      in: z.enum(["texts", "commentary"]).default("texts").describe("The books themselves, or what older writers said about them"), limit: limit(30, 10),
    },
    async run(env, a) {
      const b = a.book && (await book(env, a.book)), match = wanted(a.query);
      const comments = a.in === "commentary", hits = await inGraph(env, match, b, comments, a.limit);
      if (comments) return { results: await notes(env, hits, a.query, 900), note: hits.length ? "Commentary gives the writer's own view, not findings of ours." : "Nothing found." };
      const results = await passages(env, hits);
      return { results, credits: await credits(env, [...new Set(results.map((r) => r.book))]), note: results.length ? NOTICE : "Nothing found. Try fewer words, or search_texts for the rest of the collection." };
    },
  },
  passages_on_theme: {
    title: "Passages on a theme",
    description: "Passages of the labelled books marked with one theme or topic, strongest first, and how many each book has. Useful to compare what different works say about the same idea.",
    input: {
      theme: z.string().trim().min(1).max(80).describe("Id or name from list_themes, such as T0301 or Gratitude"), book: z.string().max(60).optional().describe("Id of a labelled book, to see only that one"),
      confidence: z.enum(["any", "medium", "high"]).default("any").describe("The least agreement between the models"), limit: limit(40, 15), offset: z.number().int().min(0).max(5000).default(0).describe("Skip this many, to see more"),
    },
    async run(env, a) {
      const l = await theme(env, a.theme), b = a.book && (await book(env, a.book));
      const sure = { any: "1 = 1", medium: "f.confidence IN ('medium', 'high')", high: "f.confidence = 'high'" }[a.confidence];
      const from = `FROM findings f JOIN passages p ON p.id = f.passage JOIN books b ON b.id = p.book WHERE f.label = ?1 AND f.in_passing = 0 AND ${sure} AND ${openBooks(env)} AND (?2 = '' OR p.book = ?2)`;
      const [counts, hits, books] = await Promise.all([
        rows(env.DB, `SELECT b.id book, COUNT(DISTINCT p.id) passages, (SELECT COUNT(*) FROM passages x WHERE x.book = b.id AND x.text <> '') of ${from} GROUP BY b.id ORDER BY b.position`, l.id, b ? b.id : ""),
        rows(env.DB, `SELECT p.id, MAX(f.weight) w ${from} GROUP BY p.id ORDER BY w DESC, CASE MAX(CASE f.confidence WHEN 'high' THEN 3 WHEN 'medium' THEN 2 ELSE 1 END) WHEN 3 THEN 0 WHEN 2 THEN 1 ELSE 2 END, b.position, p.position LIMIT ?3 OFFSET ?4`, l.id, b ? b.id : "", a.limit, a.offset),
        rows(env.DB, `SELECT id FROM books b WHERE ${openBooks(env)}`),
      ]);
      const missed = await skipped(env, books.map((x) => x.id)), total = counts.reduce((n, c) => n + c.passages, 0);
      const results = await passages(env, hits.map((h) => h.id));
      return some({
        theme: { id: l.id, name: l.name, definition: l.definition }, by_book: counts, not_looked_for_in: [...missed].filter(([, names]) => names.includes(l.name)).map(([id]) => id),
        total, next_offset: a.offset + a.limit < total ? a.offset + a.limit : undefined, results, credits: await credits(env, [...new Set(results.map((r) => r.book))]),
        related_words: RELATED[l.id] ? "search_related_words finds passages that use words related to this theme, also in the texts without labels." : undefined, note: NOTICE,
      });
    },
  },
  read_labelled_passage: {
    title: "Read a labelled passage",
    description: "Everything the graph holds on one passage of a labelled book, or the plain text of a few passages in a row: original, translations, word meanings, notes on doubtful wording, themes, rules, people, and older commentary.",
    input: {
      book: z.string().max(60).describe("Id of a labelled book, such as john"), chapter: z.number().int().min(1).max(999), verse: z.number().int().min(0).max(999).describe("Verse or passage number in the chapter"),
      to_verse: z.number().int().min(0).max(999).optional().describe("Last verse, to read up to 40 in a row, without the details"), commentary: z.number().int().min(0).max(20).default(5).describe("How many older comments to include"),
    },
    async run(env, a) {
      const b = await book(env, a.book);
      const last = a.to_verse ?? a.verse;
      if (last < a.verse) throw new Mistake("to_verse must not be smaller than verse.");
      const ps = await rows(env.DB, "SELECT * FROM passages WHERE book = ? AND chapter = ? AND verse BETWEEN ? AND ? ORDER BY position LIMIT 40", b.id, a.chapter, a.verse, last);
      if (!ps.length) {
        const [c] = await rows(env.DB, "SELECT MAX(chapter) chapters, (SELECT MAX(verse) FROM passages WHERE book = ?1 AND chapter = ?2) verses FROM passages WHERE book = ?1", b.id, a.chapter);
        throw new Mistake(c.verses === null ? `${b.title} has ${c.chapters} chapters.` : `Chapter ${a.chapter} of ${b.title} goes up to ${c.verses}.`);
      }
      const results = await passages(env, ps.map((p) => p.id)), credit = await credits(env, [b.id]);
      if (last > a.verse) return some({ passages: results, next_verse: ps.length === 40 && ps.at(-1).verse < last ? ps.at(-1).verse + 1 : undefined, credits: credit, note: NOTICE });
      const p = ps[0];
      const [found, reading, words, doubts, tn, linked] = await Promise.all([
        rows(env.DB, "SELECT kind, name, detail, confidence, in_passing, words FROM findings WHERE passage = ? ORDER BY kind, weight DESC", p.id),
        rows(env.DB, "SELECT label FROM readings WHERE passage = ?", p.id),
        rows(env.DB, "SELECT original, gloss FROM reading_words WHERE passage = ? ORDER BY position", p.id),
        rows(env.DB, "SELECT title, text FROM reading_notes WHERE passage = ? ORDER BY position", p.id),
        rows(env.DB, "SELECT r.name, n.note FROM translation_notes n JOIN translators r ON r.id = n.translator WHERE n.passage = ?", p.id),
        rows(env.DB, `SELECT n.id FROM note_passages x JOIN notes n ON n.id = x.note JOIN sources s ON s.id = n.source WHERE x.passage = ? AND ${openBooks(env, "s.book")} ORDER BY s.position, n.position`, p.id),
      ]);
      const kind = (k) => found.filter((f) => f.kind === k).map((f) => some({ name: f.name, detail: f.detail, confidence: f.confidence === "none" ? "" : f.confidence, only_in_passing: f.in_passing ? true : undefined, words: f.words }));
      return some({
        ...results[0], themes: kind("theme"), topics: kind("topic"), rules: kind("rule"), social: kind("social"), people_and_things: kind("mention"),
        speaker: p.speaker, addressee: p.addressee, marked_for_review: p.review === 1 ? p.note || true : undefined, how_translations_compare: reading[0]?.label,
        word_by_word: words.map((w) => `${w.original}: ${w.gloss}`), notes_on_wording: doubts, translation_notes: tn,
        commentary_total: linked.length || undefined, commentary: await notes(env, linked.slice(0, a.commentary).map((n) => n.id), "", 1200), credits: credit, note: NOTICE,
      });
    },
  },
  find_texts: {
    title: "Find texts by title or author",
    description: "The texts without labels (scripture, philosophy and commentary of many traditions) by title, author or language. Returns the name to use with read_text, size, rights, and originals or translations that belong together.",
    input: {
      title_or_author: z.string().trim().max(40).default("").describe("Part of the title or the author's name; empty for all"), language: z.string().trim().max(40).optional().describe("Such as Greek, Pali or Classical Chinese"),
      limit: limit(50, 20), offset: z.number().int().min(0).max(10000).default(0).describe("Skip this many, to see more"),
    },
    async run(env, a) {
      const where = `WHERE ${openTexts(env)} AND (title LIKE ?1 ESCAPE '\\' OR author LIKE ?1 ESCAPE '\\') AND (?2 = '' OR language = ?2 COLLATE NOCASE)`, args = [like(a.title_or_author), a.language ?? ""];
      const [[{ n }], found] = await Promise.all([
        rows(env.TEXTS, `SELECT COUNT(*) n FROM texts ${where}`, ...args),
        rows(env.TEXTS, `SELECT * FROM texts ${where} ORDER BY title COLLATE NOCASE, id LIMIT ?3 OFFSET ?4`, ...args, a.limit, a.offset),
      ]);
      const pairs = await rows(env.TEXTS, `SELECT l.original, l.translation, o.slug o, t.slug t FROM links l JOIN texts o ON o.id = l.original JOIN texts t ON t.id = l.translation
        WHERE (l.original IN (SELECT value FROM json_each(?1)) OR l.translation IN (SELECT value FROM json_each(?1))) AND ${openTexts(env, "o.")} AND ${openTexts(env, "t.")}`, list(found.map((t) => t.id)));
      return some({
        total: n, next_offset: a.offset + a.limit < n ? a.offset + a.limit : undefined,
        texts: found.map((t) => some({ ...describe(t), originals: pairs.filter((p) => p.translation === t.id).map((p) => p.o), translations: pairs.filter((p) => p.original === t.id).map((p) => p.t).slice(0, 12) })),
        note: n ? undefined : "Nothing found. The labelled books are in about_the_collection.",
      });
    },
  },
  search_texts: {
    title: "Search the words of all texts",
    description: "Full-text search in the texts without labels: thousands of works of religion and philosophy in about 60 languages. Returns the matching passages with title, author, part, credit and rights. Results can be limited to a language, an author or title, or one text.",
    input: {
      query: q, language: z.string().trim().max(40).optional().describe("Such as English, Greek or Sanskrit"), title_or_author: z.string().trim().max(40).optional().describe("Only texts with this in the title or author"),
      text: z.string().max(200).optional().describe("Only this text, by its name from find_texts"), limit: limit(30, 10),
    },
    async run(env, a) {
      const match = wanted(a.query);
      const results = await inTexts(env, match, a);
      return { results, rights: rightsOf(results), note: results.length ? "read_text with text, part and from_passage shows a result in its context." : "Nothing found. Try fewer words, another language, or search_labelled_books for the New Testament and the Stoics." };
    },
  },
  search_related_words: {
    title: "Search a theme by related words",
    description: "Passages that use words related to a theme, such as brave or fortitude for Courage. It reaches the thousands of texts that carry no theme labels, and passages of the labelled books that the labels may have missed. A match only means that the word is there, not that the passage is about the theme: for that use passages_on_theme.",
    input: {
      theme: z.string().trim().min(1).max(80).describe("Id or name from list_themes, such as T0101 or Courage; also love"),
      in: z.enum(["all_texts", "labelled_books"]).default("all_texts").describe("The texts without labels, or the labelled books"),
      language: z.string().trim().max(40).default("English").describe("For all_texts: English, Greek or Latin; for some themes also Hebrew, Arabic, Persian, Sanskrit, Pali, Classical Chinese, German or French"),
      title_or_author: z.string().trim().max(40).optional().describe("For all_texts: only texts with this in the title or author"),
      book: z.string().max(60).optional().describe("For labelled_books: id of the only book to search"), limit: limit(30, 10),
    },
    async run(env, a) {
      const l = /^love$/i.test(a.theme) ? { id: "love", name: "Love" } : await theme(env, a.theme);
      if (!RELATED[l.id]) throw new Mistake(`There is no list of related words for "${l.name}". Use search_texts with words of your own.`);
      const labelled = a.in === "labelled_books", key = keyOf(a.language);
      if (!labelled && !RELATED[l.id][key]) throw new Mistake(`No related words for "${l.name}" in ${a.language}. There are some in ${languagesOf(l.id).join(", ")}.`);
      const keys = labelled ? ["en", "grc", "la"] : [key], match = ask(question(l.id, keys)); // the labelled books are in Greek and Latin, with English beside them
      const about = { theme: some({ id: l.id === "love" ? "" : l.id, name: l.name, definition: l.definition }), matched_by: "a related word, not a theme label", related_words: keys.map((k) => RELATED[l.id][k]).filter(Boolean).join(", ") };
      const note = `The list of words was made by AI and is not checked by a scholar. * stands for any ending. ${l.id === "love" ? "" : "passages_on_theme gives the passages labelled with the theme."}`.trim();
      if (!labelled) {
        const results = await inTexts(env, match, a);
        return { ...about, results, rights: rightsOf(results), note };
      }
      const b = a.book && (await book(env, a.book)), hits = await inGraph(env, match, b, false, a.limit);
      const has = new Set((await rows(env.DB, "SELECT passage FROM findings WHERE label = ? AND in_passing = 0 AND passage IN (SELECT value FROM json_each(?))", l.id, list(hits))).map((f) => f.passage));
      const results = (await passages(env, hits)).map((p) => (l.id === "love" ? p : { ...p, also_labelled_with_this_theme: has.has(p.id) }));
      return { ...about, results, credits: await credits(env, [...new Set(results.map((r) => r.book))]), note: `${note} ${NOTICE}` };
    },
  },
  read_text: {
    title: "Read a text",
    description: "Reads one of the texts without labels. Without a part it lists the parts of the text and its originals or translations; with a part it returns the words, up to about 24,000 letters at a time.",
    input: {
      text: z.string().max(200).describe("Its name from find_texts or search_texts"), part: z.number().int().min(1).max(99999).optional().describe("Number of the part (chapter)"),
      from_passage: z.number().int().min(0).max(99999).default(0).describe("Start at this passage of the part"),
    },
    async run(env, a) {
      const [t] = await rows(env.TEXTS, "SELECT * FROM texts WHERE slug = ?", a.text);
      if (!t) throw new Mistake(`No text "${a.text}". find_texts gives the names.`);
      const [open] = await rows(env.TEXTS, `SELECT id FROM texts WHERE id = ? AND ${openTexts(env)}`, t.id);
      if (!open) throw new Mistake(`"${t.title}" is in the collection, but ${t.withheld === BLOCKED ? "it is blocked in Europe until we get clarity on this text." : "its rights do not allow showing its words."}`);
      const head = { ...describe(t), credit: t.credit, source: t.url, what_the_rights_mean: RIGHTS[t.rights] };
      if (a.part === undefined) {
        const [parts, others] = await Promise.all([
          rows(env.TEXTS, "SELECT n part, COALESCE(NULLIF(title, ''), key) title, passages FROM chapters WHERE text = ? ORDER BY n LIMIT 400", t.id),
          rows(env.TEXTS, `SELECT x.slug text, x.title, x.author, x.language, CASE WHEN l.original = x.id THEN 'original' ELSE 'translation' END is_the FROM links l JOIN texts x ON x.id = CASE l.original WHEN ?1 THEN l.translation ELSE l.original END WHERE (l.original = ?1 OR l.translation = ?1) AND ${openTexts(env, "x.")}`, t.id),
        ]);
        return some({ ...head, list_of_parts: parts, parts_not_listed: t.chapters > parts.length ? t.chapters - parts.length : undefined, originals_and_translations: others });
      }
      const start = t.id * TEXT + a.part * CHAPTER;
      const [[c], ps] = await Promise.all([
        rows(env.TEXTS, "SELECT * FROM chapters WHERE text = ? AND n = ?", t.id, a.part),
        rows(env.TEXTS, "SELECT * FROM passages WHERE id >= ? AND id < ? ORDER BY id LIMIT 400", start + a.from_passage, start + CHAPTER),
      ]);
      if (!c) throw new Mistake(`"${t.title}" has ${t.chapters} parts.`);
      if (!ps.length) throw new Mistake(`Part ${a.part} has no passage ${a.from_passage} or later.`);
      const kinds = { h: "heading", s: "speaker", n: "footnote" }, out = [];
      let size = 0;
      for (const p of ps) {
        if (out.length && size + p.body.length > LONG) break;
        size += p.body.length;
        out.push(some({ passage: p.id % CHAPTER, reference: p.ref, kind: kinds[p.kind], words: p.body }));
      }
      const [more] = await rows(env.TEXTS, "SELECT id FROM passages WHERE id > ? AND id < ? ORDER BY id LIMIT 1", start + out.at(-1).passage, start + CHAPTER);
      return some({ ...head, part: a.part, part_title: c.title || c.key, passages: out, next: more ? { part: a.part, from_passage: more.id % CHAPTER } : a.part < t.chapters ? { part: a.part + 1 } : undefined, page: `${SITE}/texts/${t.slug}/${a.part}` });
    },
  },
};

const part = (id) => Math.floor((id % TEXT) / CHAPTER);
function wanted(question) {
  const match = ask(question);
  if (!match) throw new Mistake("The query holds no word to look for.");
  return match;
}

/** Labelled passages, or notes, with these words, best first: their ids. */
async function inGraph(env, match, b, comments, most) {
  const units = comments
    ? await rows(env.DB, `SELECT 'source:' || s.id id FROM sources s JOIN books b ON b.id = s.book WHERE (?1 = '' OR s.book = ?1) AND ${openBooks(env)}`, b ? b.id : "")
    : (b ? [b] : await rows(env.DB, `SELECT id FROM books b WHERE ${openBooks(env)}`)).map((x) => ({ id: `book:${x.id}` }));
  const within = await stretches(env, units.map((u) => u.id));
  // The best entries are picked before `entries` is read, or a common word reads the whole table. A passage has a few entries: the original and each translation.
  const hits = within && await rows(env.SEARCH, `SELECT e.item, MIN(g.rank) best FROM (SELECT rowid, rank FROM graph WHERE graph MATCH ?1 AND (${within}) ORDER BY rank LIMIT ?2) g JOIN entries e ON e.id = g.rowid
    WHERE ${await cleared(env)} GROUP BY e.item ORDER BY best LIMIT ?3`, match, most * (env.COUNTRY ? 24 : 8), most) || [];
  return hits.map((h) => h.item);
}

/** Passages of the texts without labels with these words, best first. */
async function inTexts(env, match, a) {
  // Who may be read is asked here, every time, never taken from the index.
  const open = await rows(env.TEXTS, `SELECT id FROM texts WHERE ${openTexts(env)} AND (?1 = '' OR language = ?1 COLLATE NOCASE) AND (?2 = '%%' OR title LIKE ?2 ESCAPE '\\' OR author LIKE ?2 ESCAPE '\\') AND (?3 = '' OR slug = ?3)`, a.language ?? "", like(a.title_or_author ?? ""), a.text ?? "");
  if (!open.length) throw new Mistake("No text fits that language, title or name. find_texts shows what there is.");
  const one = open.length === 1, id = open[0].id;
  if ((await rows(env.SEARCH, "SELECT COUNT(*) n FROM (SELECT 1 FROM words WHERE words MATCH ? LIMIT ?)", match, env.COMMON ?? COMMON))[0].n >= (env.COMMON ?? COMMON)) throw new Mistake("These words are in too many passages to sort. Add a rarer word.");
  const hits = one // ranked after the text is picked out: ORDER BY rank would sort the whole index first
    ? await rows(env.SEARCH, "SELECT id FROM (SELECT rowid id, bm25(words) best FROM words WHERE words MATCH ? AND rowid BETWEEN ? AND ? LIMIT 100000) ORDER BY best LIMIT ?", match, id * TEXT, (id + 1) * TEXT - 1, a.limit)
    : await rows(env.SEARCH, `SELECT rowid id FROM words WHERE words MATCH ? AND rowid / ${TEXT} IN (SELECT value FROM json_each(?)) ORDER BY rank LIMIT 200`, match, list(open.map((t) => t.id)));
  const of = (h) => Math.floor(h.id / TEXT), seen = new Map(), chosen = [];
  for (const h of hits) { // at most three from one text, so that one long work doesn't fill the list
    const n = (seen.get(of(h)) ?? 0) + 1;
    seen.set(of(h), n);
    if ((one || n <= 3) && chosen.length < a.limit) chosen.push(h);
  }
  const [ps, ts, cs] = await Promise.all([
    rows(env.TEXTS, "SELECT * FROM passages WHERE id IN (SELECT value FROM json_each(?))", list(chosen.map((h) => h.id))),
    rows(env.TEXTS, `SELECT * FROM texts WHERE id IN (SELECT value FROM json_each(?)) AND ${openTexts(env)}`, list([...new Set(chosen.map(of))])),
    rows(env.TEXTS, "SELECT c.* FROM json_each(?) j JOIN chapters c ON c.text = j.value ->> 0 AND c.n = j.value ->> 1", list([...new Set(chosen.map((h) => `${of(h)},${part(h.id)}`))].map((x) => x.split(",").map(Number)))),
  ]);
  return chosen.flatMap((h) => {
    const p = ps.find((x) => x.id === h.id), t = ts.find((x) => x.id === of(h)), c = cs.find((x) => x.text === of(h) && x.n === part(h.id));
    return p && t ? [some({ text: t.slug, title: t.title, author: t.author, language: t.language, part: part(h.id), part_title: c && (c.title || c.key), reference: p.ref, passage: h.id % CHAPTER, words: cut(p.body, 900), credit: t.credit, rights: t.rights, known_problem: t.problem, page: `${SITE}/texts/${t.slug}/${part(h.id)}` })] : [];
  });
}
const rightsOf = (results) => Object.fromEntries([...new Set(results.map((r) => r.rights))].map((r) => [r, RIGHTS[r]]));

/** The rows of `graph` that belong to these units, as a condition. The indexer numbers the entries of a unit in one go, so each unit is one stretch. */
async function stretches(env, units) {
  const found = await rows(env.SEARCH, "SELECT (SELECT MIN(id) FROM entries WHERE unit = value) a, (SELECT MAX(id) FROM entries WHERE unit = value) b FROM json_each(?)", list(units));
  const joined = [];
  for (const { a, b } of found.filter((x) => x.a !== null).sort((x, y) => x.a - y.a)) {
    if (joined.length && joined.at(-1).b + 1 === a) joined.at(-1).b = b;
    else joined.push({ a, b });
  }
  return joined.map(({ a, b }) => `rowid BETWEEN ${Number(a)} AND ${Number(b)}`).join(" OR ");
}

/** In Europe a blocked text must not be found by its words either. EU stands for a place in Europe we don't know. */
async function cleared(env) {
  if (!env.COUNTRY) return "1 = 1";
  const ok = await rows(env.DB, "SELECT kind, id FROM europe WHERE not_in = '' OR (?1 <> 'EU' AND instr(not_in, ?1) = 0)", env.COUNTRY);
  const of = (kind, before = "") => ok.filter((x) => x.kind === kind && /^[\w.-]+$/.test(x.id)).map((x) => `'${before}${x.id}'`).join(", ");
  return `CASE e.kind WHEN 'original' THEN e.unit IN (${of("book", "book:")}) WHEN 'translation' THEN e.translator IN (${of("translation")}) ELSE e.unit IN (${of("source", "source:")}) END`;
}

/** For each book, the names of the themes nobody looked for in it. */
async function skipped(env, books) {
  const [found, labels] = await Promise.all([
    rows(env.DB, "SELECT SUBSTR(key, 16) book, value FROM meta WHERE key IN (SELECT 'not_looked_for:' || value FROM json_each(?))", list(books)),
    rows(env.DB, "SELECT id, name FROM labels"),
  ]);
  const name = new Map(labels.map((l) => [l.id, l.name]));
  return new Map(found.map((m) => [m.book, m.value.split(",").map((id) => name.get(id)).filter(Boolean)]));
}

/** Older commentary by id, in the order given. Long comments are cut around the first word asked for. */
async function notes(env, ids, question, length) {
  if (!ids.length) return [];
  const [found, about] = await Promise.all([
    rows(env.DB, `SELECT n.*, s.author, s.work, s.licence, s.credit, s.url, s.placed FROM notes n JOIN sources s ON s.id = n.source JOIN books b ON b.id = s.book WHERE n.id IN (SELECT value FROM json_each(?)) AND ${openBooks(env)}`, list(ids)),
    rows(env.DB, "SELECT x.note, b.title || ' ' || p.ref ref FROM note_passages x JOIN passages p ON p.id = x.passage JOIN books b ON b.id = p.book WHERE x.note IN (SELECT value FROM json_each(?)) ORDER BY p.position", list(ids)),
  ]);
  const word = question.match(/[\p{L}\p{N}]{3,}/u)?.[0].toLowerCase();
  return ids.flatMap((id) => {
    const n = found.find((x) => x.id === id);
    if (!n) return [];
    const body = n.text || n.original, at = word ? body.toLowerCase().indexOf(word) : -1, from = at > length / 2 ? at - Math.floor(length / 3) : 0;
    return [some({ writer: n.voice || n.author, quoted_in: n.voice ? `${n.author}, ${n.work}` : "", work: n.work, title: n.title, on: about.filter((x) => x.note === id).map((x) => x.ref).slice(0, 8), words: (from ? "… " : "") + cut(body.slice(from), length), licence: n.licence, credit: n.credit, source: n.url, page: `${SITE}/notes/${id}` })];
  });
}

/** Runs a tool, unless `refused` gives a reason not to. A mistake of the caller comes back as an explanation; anything else is logged and told in plain words. */
export async function call(name, env, args, refused = async () => null) {
  try {
    const reason = await refused();
    if (reason) throw new Mistake(reason);
    return { content: [{ type: "text", text: JSON.stringify(await TOOLS[name].run(env, args)).replaceAll(MARK, `[${BLOCKED}]`) }] };
  } catch (e) {
    if (!(e instanceof Mistake)) console.error(JSON.stringify({ message: "tool failed", tool: name, error: String(e), stack: e?.stack }));
    const text = e instanceof Mistake ? e.message : /time|limit|overload|reset/i.test(String(e)) ? "The search took too long. Use rarer words, or limit it to a language, an author or one text." : "The database did not answer. Please try again in a minute.";
    return { content: [{ type: "text", text }], isError: true };
  }
}
