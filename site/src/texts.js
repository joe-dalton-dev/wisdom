import { html, licence } from "./html.js";
import { BLOCKED, MARK } from "./europe.js";
import { from, player } from "./listen.js";

// The words of the texts nobody has labelled yet. They live in a database of their own (site/texts.sql, binding TEXTS), about
// a hundred times the size of the graph. The private site shows them all. Readers who signed
// up see those whose rights are cleared: many are still in copyright or not checked.
const TEXT = 1e10, CHAPTER = 1e5; // passages.id = text * TEXT + chapter * CHAPTER + place
const ROWS = 200; // passages on one page
const LIST = 60; // texts on one page of the list
const all = async (s, sql, ...args) => (await s.texts.prepare(sql).bind(...args).all()).results;
const number = (n) => Number(n).toLocaleString("en");
const plural = (n, word) => `${number(n)} ${word}${n === 1 ? "" : "s"}`;
const shown = (s) => Boolean(s.texts) && (!s.open || s.rights?.length > 0);
// Readers who signed up see only texts whose rights are cleared (`s.rights`, people.js). An unknown word in the column never matches.
export const cleared = (s, t = "") => (s.open ? `(${t}withheld IN ('', '${BLOCKED}') AND ${t}rights IN (${(s.rights ?? []).filter((x) => /^[a-z]+$/.test(x)).map((x) => `'${x}'`)}))` : "1 = 1");
const page = (s, last) => Math.min(Math.max(1, Number.parseInt(s.query.get("page") ?? "1", 10) || 1), Math.max(1, last));
export const name = (c) => c.title || (c.key ? `Part ${c.key.replace(/~/g, ", ")}` : `Part ${c.n}`);
const NOT_LABELLED = "This is the text itself. It has not been labelled, so there are no findings on this page.";

// Said under the author where a reader would otherwise wonder what the letters are, by texts.lang.
const LETTERS = {
  "egy-Latn": "These are Egyptian words spelled out in the letters scholars use for their sounds: ꜣ and ꜥ are consonants, and the vowels are mostly unknown. Brackets mark damaged, restored or corrected words, and [...] stands for a gap.",
};
export const letters = (t) => LETTERS[t.lang] ?? "";

const find = async (s, slug) => (await all(s, `SELECT * FROM texts WHERE slug = ? AND ${cleared(s)}`, slug))[0];
const about = (t) => html`${t.author && html`<p class="lead">${t.author}</p>`}${letters(t) && html`<p class="src">${letters(t)}</p>`}<p class="src">${t.language}. ${plural(t.words, "word")}, ${plural(t.passages, "passage")}.${t.problem && ` Known problem with this copy: ${t.problem.toLowerCase()}.`}</p>`;
export const credit = (t) => html`<p class="src">${licence(t.credit)}${/^https?:\/\//.test(t.url) && html` <a href="${t.url}">Source</a>`}</p>`;
const steps = (label, at, last, to) => last > 1 && html`<nav class="step" aria-label="${label}">${at > 1 && html`<a class="btn" href="${to(at - 1)}">Page ${at - 1}</a>`}<span class="src">Page ${at} of ${last}</span>${at < last && html`<a class="btn" href="${to(at + 1)}">Page ${at + 1}</a>`}</nav>`;

/** Where a text of the collection can be read: {slug, first, last}, or null. */
export async function place(s, tradition, key) {
  return shown(s) ? ((await all(s, `SELECT t.slug, t.withheld, p.first, p.last FROM places p JOIN texts t ON t.id = p.text WHERE p.tradition = ? AND p.key = ? AND ${cleared(s, "t.")}`, tradition, key))[0] ?? null) : null;
}

/** Every text, to search by title or author. */
export async function texts(s, layout) {
  if (!shown(s)) return null;
  const asked = (s.query.get("name") ?? "").trim().slice(0, 80);
  const like = `%${asked.replace(/[\\%_]/g, "\\$&")}%`;
  const where = `WHERE ${cleared(s)} AND (?1 = '%%' OR title LIKE ?1 ESCAPE '\\' OR author LIKE ?1 ESCAPE '\\')`;
  const [[sum], [whole]] = await Promise.all([all(s, `SELECT COUNT(*) n FROM texts ${where}`, like), all(s, `SELECT COUNT(*) n, SUM(passages) passages FROM texts WHERE ${cleared(s)}`)]);
  const last = Math.ceil(sum.n / LIST), at = page(s, last);
  const rows = await all(s, `SELECT slug, title, author, language, translation, words, withheld FROM texts ${where} ORDER BY title COLLATE NOCASE, id LIMIT ${LIST} OFFSET ${(at - 1) * LIST}`, like);
  const to = (n) => `/wisdom/texts?${asked && `name=${encodeURIComponent(asked)}&`}page=${n}`;
  return layout(s, "All texts", "Read", html`<div class="wrap"><h1>All texts</h1><p class="lead">${number(whole.n)} texts in ${number(whole.passages ?? 0)} passages, waiting to be labelled.</p>
<form action="/wisdom/texts" class="find"><label for="name">Title or author</label> <input id="name" name="name" type="search" value="${asked}"> <button class="btn main">Search</button></form>
<p class="src">${plural(sum.n, "text")}${asked && html` with “${asked}” in the title or author. <a href="/wisdom/texts">Show all</a>`}</p>
<ul class="plain">${rows.map((t) => html`<li><a href="/wisdom/texts/${t.slug}">${t.title}</a> <span class="src">${[t.author, t.language, t.translation === 1 && "translation", plural(t.words, "word"), t.withheld && t.withheld !== BLOCKED && "not shown"].filter(Boolean).join(", ")}${t.withheld === BLOCKED && ` ${MARK}`}</span></li>`)}</ul>${steps("Pages", at, last, to)}</div>`);
}

/** One text: where it comes from, its chapters, and the originals or translations that belong to it. */
export async function text(s, layout, slug) {
  const t = shown(s) && (await find(s, slug));
  if (!t) return null;
  const [chapters, others, inside] = await Promise.all([
    all(s, "SELECT n, key, title, passages FROM chapters WHERE text = ? ORDER BY n", t.id),
    all(s, `SELECT x.slug, x.title, x.author, x.language, l.partly, 1 original FROM links l JOIN texts x ON x.id = l.original WHERE l.translation = ?1 AND ${cleared(s, "x.")}
      UNION ALL SELECT x.slug, x.title, x.author, x.language, l.partly, 0 FROM links l JOIN texts x ON x.id = l.translation WHERE l.original = ?1 AND ${cleared(s, "x.")}`, t.id),
    all(s, `SELECT x.slug, x.title book, x.author, c.n, c.key, c.title FROM within w JOIN texts x ON x.id = w.book JOIN chapters c ON c.text = x.id AND c.n = w.n WHERE w.original = ? AND x.withheld = '' AND ${cleared(s, "x.")} ORDER BY x.id, c.n`, t.id),
  ]);
  const list = (rows, head) => rows.length > 0 && html`<h2>${head}</h2><ul class="plain">${rows.map((x) => html`<li><a href="/wisdom/texts/${x.slug}">${x.title}</a> <span class="src">${[x.author, x.language, x.partly === 1 && "only part of it"].filter(Boolean).join(", ")}</span></li>`)}</ul>`;
  return layout(s, t.title, "Read", html`<div class="wrap texts"><p><a href="/wisdom/texts">All texts</a></p><h1 class="long">${t.title}</h1>${about(t)}${credit(t)}
${t.withheld ? html`<p class="note">${t.withheld}</p>` : html`<p class="src">${NOT_LABELLED}</p><p><a class="btn main" href="/wisdom/texts/${t.slug}/1/read">Start reading</a></p>`}
${list(others.filter((x) => x.original === 1), "The original")}${list(others.filter((x) => x.original === 0), "Translations")}
${inside.length > 0 && html`<h2>Older English translations of this work</h2><p class="src">Each is a chapter of a larger book, and may follow another copy than this one.</p><ul class="plain">${inside.map((x) => html`<li><a href="/wisdom/texts/${x.slug}/${x.n}">${name(x)}</a> <span class="src">${x.book}${x.author && `, ${x.author}`}</span></li>`)}</ul>`}
${!t.withheld && html`<h2>${plural(chapters.length, "part")}</h2><ol class="plain parts">${chapters.map((c) => html`<li><a href="/wisdom/texts/${t.slug}/${c.n}">${name(c)}</a> <span class="src">${plural(c.passages, "passage")}</span></li>`)}</ol>`}</div>`);
}

const passage = (p, t) => (p.kind === "h" ? html`<h3 lang="${t.lang}" dir="${t.direction}">${p.body}</h3>` : ["s", "n"].includes(p.kind) ? html`<p class="src${p.kind === "n" && " remark"}" lang="${t.lang}" dir="${t.direction}">${p.body}</p>` : html`<p class="${t.translation === 1 || t.lang === "en" ? "tr" : "or small"}" lang="${t.lang}" dir="${t.direction}">${p.body.split("\n").map((x, i) => html`${i > 0 && html`<br>`}${x}`)}</p>`);

/** Rows of the page: passages with the same number stand side by side. A translation numbered more coarsely, such as prose beside
    lines of verse, stands beside the first line it covers. Rows without a number follow the one before. */
export function beside(ours, theirs) {
  const place = new Map(), rows = [];
  let block = null;
  const known = new Set(theirs.map((p) => p.ref).filter(Boolean));
  const same = ours.some((p) => p.ref && known.has(p.ref));
  for (const p of ours) {
    if (!block || !same || (p.ref && known.has(p.ref) && !place.has(p.ref))) {
      block = { ref: p.ref, ours: [], theirs: [] };
      rows.push(block);
      if (p.ref) place.set(p.ref, block);
    }
    block.ours.push(p);
  }
  if (!same) return null;
  let at = rows[0];
  for (const p of theirs) {
    at = (p.ref && place.get(p.ref)) || at;
    at.theirs.push(p);
  }
  return rows;
}

const OTHER_EDITION = "The reader may follow another edition than the one shown here, and we have not compared the two.";

/** One chapter from the database: the text and its passages, the texts it can stand beside, and the rows where the two are matched. Null if this reader may
    not see it; only `t` if its words are withheld. `tidy` may change each list of passages before they are matched. */
export async function chapterOf(s, slug, n, tidy = (ps) => ps) {
  const t = shown(s) && (await find(s, slug));
  if (!t || t.withheld) return t ? { t } : null;
  const [c] = await all(s, "SELECT * FROM chapters WHERE text = ? AND n = ?", t.id, +n);
  if (!c) return null;
  const start = (id, k) => id * TEXT + k * CHAPTER;
  const [[size], others] = await Promise.all([
    all(s, "SELECT COUNT(*) n FROM passages WHERE id BETWEEN ? AND ?", start(t.id, c.n), start(t.id, c.n + 1) - 1),
    c.key || t.chapters === 1 ? all(s, `SELECT x.*, c.n chapter FROM links l JOIN texts x ON x.id = CASE l.original WHEN ?1 THEN l.translation ELSE l.original END JOIN chapters c ON c.text = x.id AND c.key = ?2 AND (c.key <> '' OR x.chapters = 1)
      WHERE (l.original = ?1 OR l.translation = ?1) AND x.withheld = '' AND ${cleared(s, "x.")} ORDER BY x.id LIMIT 8`, t.id, c.key) : [],
  ]);
  // This text read aloud, or else a translation of the same chapter.
  const near = [{ ...t, chapter: c.n }, ...others];
  const sounds = from(s, await all(s, `SELECT * FROM recordings WHERE ${near.map(() => "(text = ? AND n = ?)").join(" OR ")} ORDER BY place`, ...near.flatMap((x) => [x.id, x.chapter])));
  const read = near.find((x) => sounds.some((r) => r.text === x.id));
  const last = Math.ceil(size.n / ROWS), at = page(s, last);
  const ours = tidy(await all(s, `SELECT id, kind, ref, body FROM passages WHERE id BETWEEN ? AND ? ORDER BY id LIMIT ${ROWS} OFFSET ${(at - 1) * ROWS}`, start(t.id, c.n), start(t.id, c.n + 1) - 1));
  const pick = others.find((x) => x.slug === s.query.get("book")) ?? others[0];
  let rows = null;
  if (pick) {
    const theirs = tidy(await all(s, "SELECT id, kind, ref, body FROM passages WHERE id BETWEEN ? AND ? ORDER BY id LIMIT 4000", start(pick.id, pick.chapter), start(pick.id, pick.chapter + 1) - 1));
    const known = new Set(ours.map((p) => p.ref).filter(Boolean));
    // Only what belongs to this page: from the first number both have to just before the first number of the next page.
    const from = at === 1 ? 0 : theirs.findIndex((p) => known.has(p.ref));
    let to = theirs.length;
    if (at < last) for (to = theirs.length; to > 0 && !known.has(theirs[to - 1].ref); to--);
    if (from >= 0) rows = beside(ours, theirs.slice(from, to));
  }
  return { t, c, at, last, ours, others, pick, rows, sounds, read };
}

/** One chapter. The original with a translation beside it, matched by the numbers both carry; without numbers, only this text. */
export async function part(s, layout, slug, n) {
  const got = await chapterOf(s, slug, n);
  if (!got) return null;
  if (!got.c) return text(s, layout, slug);
  const { t, c, at, last, ours, others, pick, rows, sounds, read } = got;
  const original = pick && t.translation === 1 && pick.translation === 0;
  const left = original ? pick : t, right = original ? t : pick;
  const to = (k) => `/wisdom/texts/${slug}/${c.n}?${pick && s.query.get("book") ? `book=${pick.slug}&` : ""}page=${k}`;
  const line = (ref, body) => html`<article class="verse"><span class="num">${ref}</span><div>${body}</div></article>`;
  return layout(s, `${t.title}, ${name(c)}`, "Read", html`<div class="wrap texts"><p><a href="/wisdom/texts/${slug}">${t.title}</a></p><h1 class="long">${name(c)}</h1><p class="src">${NOT_LABELLED} ${letters(t)}</p><p><a class="btn" href="/wisdom/texts/${slug}/${c.n}/read">Read it through</a></p>
${read && player(sounds.filter((r) => r.text === read.id), name(c), read.translation ? read.title : `original ${read.language}`, !read.translation && OTHER_EDITION)}${rows && html`<p class="src">${left.language}: ${(left.author || left.title).replace(/\.$/, "")}. ${right.language}: ${(right.author || right.title).replace(/\.$/, "")}. ${/^First Scrolls\b/.test(pick.author) || /^First Scrolls\b/.test(t.author) ? "The English was made for these passages." : "The two are matched by the numbers in their editions."}</p>`}
${others.length > 1 && html`<p class="src">Beside it: ${others.map((x, i) => html`${i > 0 && ", "}${x === pick ? html`<b>${x.author || x.title}</b>` : html`<a href="?book=${x.slug}">${x.author || x.title}</a>`}`)}</p>`}
${rows ? rows.map((r) => line(r.ref, html`<div class="cols"><div>${(original ? r.theirs : r.ours).map((p) => passage(p, left))}</div><div>${(original ? r.ours : r.theirs).map((p) => passage(p, right))}</div></div>`)) : ours.map((p, i) => line(p.ref !== ours[i - 1]?.ref ? p.ref : "", passage(p, t)))}
${steps("Pages", at, last, to)}<nav class="step" aria-label="Parts">${c.n > 1 && html`<a class="btn" href="/wisdom/texts/${slug}/${c.n - 1}">Previous part</a>`}${c.n < t.chapters && html`<a class="btn" href="/wisdom/texts/${slug}/${c.n + 1}">Next part</a>`}</nav>${credit(t)}${rows && credit(pick)}</div>`);
}
