import { MARK } from "./europe.js";
import style from "./style.css";
import { css, html } from "./html.js";
import { player } from "./listen.js";
import { icons } from "./logo.js";
import { MATCHED, account, own, recordings, spoken, visible } from "./pages.js";
import { CSS, SCRIPT_AT } from "./reader-client.js";
import { chapterOf, credit, letters, name } from "./texts.js";

// The reader: a book read through, one chapter after the other, on one page. It works for every labelled book and every text
// without labels, and fills itself from the database. The settings are plain form fields that the stylesheet reads, so they work
// without the script. The script (reader-client.js) adds the next chapter, turns pages and remembers the reader's place.
const FONTS = css(style.match(/@font-face\{[^}]*\}|^\.blocked.*$|^:is\(:lang.*$/gm).join(""));
const LISTED = 400; // more chapters than this are listed on the text's own page only
const SHORT = 75; // letters: passages shorter than this on average are lines of verse
const OURS = { ai: "Our own translation, made with AI and not yet checked", checked: "Our own translation, checked" };
const all = async (s, sql, ...args) => (await s.db.prepare(sql).bind(...args).all()).results;
const LANGUAGE = { grc: "Greek", la: "Latin", he: "Hebrew", ar: "Arabic", ta: "Tamil", akk: "Akkadian" };

/** One of several choices. The script stores the choice under its name. */
const choice = (group, title, options, chosen) => html`<fieldset><legend>${title}</legend>${options.map(([id, label]) => html`<label><input type="radio" name="${group}" id="${group}-${id}" value="${id}"${id === chosen && css(" checked")}><span>${label}</span></label>`)}</fieldset>`;
const tick = (id, label, on) => html`<label class="tick"><input type="checkbox" id="${id}"${on && css(" checked")}><span>${label}</span></label>`;

/** The page around one stretch of a book. `kinds` are the versions in it: [key, name, line about it], the original first. */
async function frame(s, { title, back, unit, chapters, more, kinds, chosen, extra }) {
  const others = kinds.filter(([k]) => k !== "or");
  // Which version shows is decided by the field that is ticked. A browser that can't do that shows the first choice.
  const pick = kinds.length === 1 ? `.k-${chosen}` : kinds.map(([k]) => `html:has(#v-${k}:checked) .k-${k}`).join();
  const both = others.length > 0 && `html:has(#both:checked):has(#v-or:checked) .k-${others[0][0]}{display:block}`;
  const two = kinds.length > 1 && others.length > 0;
  return html`<!doctype html><html lang="en" class="reader"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${title}, ${unit.title} | First Scrolls</title>${icons}<link rel="canonical" href="${unit.at}"><style>${FONTS}${css(CSS)}${css(pick)}{display:var(--as,inline)}${css(both || "")}@supports not selector(:has(*)){.k-${css(chosen)}{display:inline}}</style></head><body>
<a class="skip" href="#text">Skip to the text</a>
<header class="bar"><a class="back" href="${back}" aria-label="Back to ${title}">‹</a><p class="where"><b>${title}</b> <span id="now">${unit.title}</span></p>
<details class="pop" name="pop"><summary>Contents</summary><div class="sheet">${chapters && html`<nav aria-label="Contents"><ol class="${chapters.every((c) => c.short) && "grid"}">${chapters.map((c) => html`<li><a href="${c.to}"${c.n === unit.n && css(' aria-current="true"')}${c.short && html` aria-label="${c.title}"`}>${c.short || c.title}</a></li>`)}</ol></nav>`}<ul class="ways">${more && html`<li><a href="${back}">All parts of this text</a></li>`}<li><a href="/wisdom/read">All books</a></li><li><a href="/wisdom">First Scrolls, home</a></li></ul>${await account(s)}</div></details>
<details class="pop" name="pop"><summary aria-label="Text and page settings">Aa</summary><form class="sheet" id="set">
${kinds.length > 1 && choice("v", "Read", [...others, ...kinds.filter(([k]) => k === "or")], chosen)}${two && tick("both", "Original and English together", false)}
${choice("size", "Text size", [["1", "A"], ["2", "A"], ["3", "A"], ["4", "A"], ["5", "A"]], "2")}${choice("mode", "Move by", [["scroll", "Scrolling"], ["pages", "Turning pages"]], "scroll")}
${choice("colour", "Page", [["white", "White"], ["paper", "Parchment"], ["night", "Night"]], "white")}${choice("gap", "Line spacing", [["1", "Tight"], ["2", "Normal"], ["3", "Wide"]], "2")}${choice("face", "Letters", [["serif", "Book"], ["sans", "Plain"]], "serif")}
${tick("nums", "Verse and line numbers", true)}${extra}</form></details></header>
<script src="${SCRIPT_AT}"></script>
<main id="text"><div class="flow">${article(unit, kinds)}</div></main>
<footer class="foot"><button type="button" id="prev" aria-label="Page back">‹</button><p><span id="count" data-of="${unit.of}">${unit.n} of ${unit.of}</span><i><i id="done"></i></i></p><button type="button" id="next" aria-label="Next page">›</button></footer>
<dialog id="verse" aria-label="One passage in every version"><form method="dialog"><button aria-label="Close">×</button></form><div></div></dialog></body></html>`;
}

/** "Chapter 3" is set as a small word over a large number, any other title as it is. */
function heading(title) {
  const [, word, n] = /^(\p{L}+) (\d+)$/u.exec(title) || [];
  return word ? html`<small>${word}</small> ${n}` : title;
}

/** One stretch: a chapter, or a piece of a very long one. The script adds the next stretch below it. */
function article(u, kinds) {
  const row = (r) => html`<div class="row"${r.id && html` id="${r.id}"`}>${r.ref && (r.to ? html`<a class="n" href="${r.to}">${r.ref}</a>` : html`<span class="n">${r.ref}</span>`)}${kinds.map(([k]) => r[k] && r[k].length !== 0 && html`<div class="c k-${k}" lang="${u.lang[k][0]}" dir="${u.lang[k][1]}">${r[k]}</div>`)} </div>`;
  return html`<article class="unit" data-n="${u.n}" data-title="${u.title}" aria-label="${u.title}">${u.previous && html`<p class="before"><a rel="prev" href="${u.previous}">Go back a ${u.word}</a></p>`}
${!u.goesOn && html`<h1>${heading(u.title)}</h1>`}
<div class="by">${kinds.map(([k, , line]) => line && html`<p class="c k-${k}">${line}</p>`)}${u.sound}</div>
<div class="body${u.lines && " lines"}">${u.blocks.map((b) => (b.head ? html`<h2 lang="${b.lang}" dir="${b.dir}">${b.head}</h2>` : html`<section class="para ${b.kind}">${b.rows.map(row)}</section>`))}</div>
<div class="end">${u.credit}</div>${u.next ? html`<p class="after"><a class="btn" rel="next" href="${u.next}">${u.nextName}</a></p>` : html`<p class="after">The end.</p>`}</article>`;
}

const listen = (rows, what, version, note) => rows.length > 0 && html`<details class="hear"><summary>Listen</summary>${player(rows, what, version, note)}</details>`;

/** A labelled book. Without a chapter it opens at the first one. */
export async function readBook(s, book, chapter) {
  const [[b], chapters] = await Promise.all([all(s, `SELECT * FROM books b WHERE b.id = ? AND ${visible(s)}`, book), all(s, "SELECT DISTINCT chapter n FROM passages WHERE book = ? ORDER BY 1", book)]);
  const at = chapter === undefined ? 0 : chapters.findIndex((c) => c.n === +chapter);
  if (!b || !chapters[at]) return null;
  const { n } = chapters[at];
  const [verses, words, whole, breaks, sound] = await Promise.all([
    all(s, "SELECT id, chapter, verse, ref, text FROM passages WHERE book = ? AND chapter = ? ORDER BY position", book, n),
    all(s, "SELECT t.passage, t.text, r.id, r.name, r.status FROM passages p JOIN translations t ON t.passage = p.id JOIN translators r ON r.id = t.translator WHERE p.book = ? AND p.chapter = ? ORDER BY r.position", book, n),
    all(s, "SELECT c.text, r.id, r.name, r.status FROM chapter_texts c JOIN translators r ON r.id = c.translator WHERE c.book = ? AND c.chapter = ? ORDER BY r.position", book, n),
    all(s, "SELECT x.passage, x.kind FROM breaks x JOIN passages p ON p.id = x.passage WHERE p.book = ? AND p.chapter = ?", book, n),
    recordings(s, book, n),
  ]);
  // Every version in the chapter gets a key that stays the same from book to book, so that a reader's choice carries over.
  const versions = [...new Map([...words, ...whole].map((t) => [t.id, t])).values()].sort((x, y) => own(y) - own(x));
  const keys = new Map(), used = {};
  for (const t of versions) {
    const k = own(t) ? "ours" : "pub";
    used[k] = (used[k] ?? 0) + 1;
    keys.set(t.id, used[k] > 1 ? k + used[k] : k);
  }
  const cut = new Set(words.map((t) => t.id)); // the versions cut into the same passages as the original
  const kinds = [["or", LANGUAGE[b.language] ?? "Original", html`${b.edition}`], ...versions.map((t) => [keys.get(t.id), t.name, html`${own(t) ? OURS[t.status] : t.name}. ${cut.has(t.id) && whole.some((w) => w.id === t.id) && MATCHED}`])];
  const by = Map.groupBy(words, (t) => t.passage), starts = new Map(breaks.map((x) => [x.passage, x.kind]));
  const blocks = [];
  const once = new Set(); // a version that is blocked in Europe says so once a chapter, not at every verse
  for (const v of verses) {
    if (!blocks.length || starts.has(v.id)) blocks.push({ kind: starts.get(v.id) ?? "prose", rows: [] });
    const r = { id: `p${v.chapter}.${v.verse}`, ref: b.unit === "verse" ? v.verse : v.ref, to: `/wisdom/${book}/${v.chapter}/${v.verse}`, or: v.text || html`<i lang="en" dir="ltr">${b.missing_note}</i>` };
    for (const t of by.get(v.id) ?? []) r[keys.get(t.id)] = t.text;
    for (const k of ["or", ...keys.values()]) if (r[k] === MARK) once.has(k) ? delete r[k] : once.add(k);
    blocks.at(-1).rows.push(r);
  }
  // A translation its publisher did not divide further follows as one piece.
  for (const t of whole.filter((w) => !cut.has(w.id))) for (const x of t.text.split("\n").filter(Boolean)) blocks.push({ kind: "prose", rows: [{ [keys.get(t.id)]: x }] });
  const lang = Object.fromEntries(kinds.map(([k]) => [k, k === "or" ? [b.language, b.direction] : ["en", "ltr"]]));
  const to = (c) => c && `/wisdom/read/${book}/${c.n}`;
  const heard = [...Map.groupBy(sound, (r) => r.translator).values()].map((r) => listen(r, `${b.short} ${n}`, spoken(r[0].name)));
  return frame(s, {
    title: b.short, back: `/wisdom/${book}/${n}`, kinds, chosen: kinds[1]?.[0] ?? "or",
    chapters: chapters.map((c) => ({ n: chapters.indexOf(c) + 1, to: to(c), title: `Chapter ${c.n}`, short: String(c.n) })),
    unit: { at: to(chapters[at]), n: at + 1, of: chapters.length, title: `Chapter ${n}`, word: "chapter", lang, blocks, sound: heard, previous: to(chapters[at - 1]), next: to(chapters[at + 1]), nextName: `Chapter ${chapters[at + 1]?.n}` },
  });
}

/** Lone quotation marks stand as passages of their own in some sources. They go to the line they belong to. */
export function tidy(passages) {
  const out = [];
  let open = "";
  for (const p of passages) {
    if (/^[“‘«„]+$/.test(p.body)) open += p.body;
    else if (/^[”’»"']+$/.test(p.body) && out.length) out[out.length - 1] = { ...out.at(-1), body: out.at(-1).body + p.body };
    else { out.push(open ? { ...p, body: open + p.body } : p); open = ""; }
  }
  return out;
}
/** Numbers for reading: of lines every fifth, of numbered stanzas the first line's, and nothing longer than a margin holds. */
function numbered(ref, before, lines) {
  if (!ref || ref === before) return "";
  const [, stanza, line] = ref.match(/^(\d+)[:.](\d+)$/) ?? [];
  if (lines && stanza) return before?.startsWith(`${stanza}${ref[stanza.length]}`) ? "" : stanza;
  if (lines && /^\d+$/.test(ref) && ref % 5) return "";
  return line || ref.length < 7 ? ref : "";
}

/** A text of the collection, from the second database. Its translation or original comes with it where the two carry the same numbers. */
export async function readText(s, slug, n) {
  const got = await chapterOf(s, slug, n, tidy);
  if (!got?.c) return null;
  const { t, c, at, last, ours, others, pick, rows, sounds, read } = got;
  const list = t.chapters <= LISTED ? (await s.texts.prepare("SELECT n, key, title FROM chapters WHERE text = ? ORDER BY n").bind(t.id).all()).results : [];
  const side = (x) => (x.translation === 1 ? "pub" : "or");
  const mine = side(t), other = rows && pick && side(pick) !== mine ? pick : null;
  const theirs = other && side(other);
  const pair = other ? rows : ours.map((p) => ({ ref: p.ref, ours: [p], theirs: [] }));
  const plain = ours.filter((p) => p.kind === "");
  const lines = plain.length > 3 && plain.reduce((sum, p) => sum + p.body.length, 0) / plain.length < SHORT;
  const title = name(c);
  const lined = { [mine]: "", [theirs]: "" }; // the last number shown, in each version
  const words = (ps, side) => ps.filter((p) => p.kind !== "h" || p.body !== title).map((p) => {
    const no = lines && !p.kind && numbered(p.ref, lined[side], true);
    if (p.ref) lined[side] = p.ref;
    return html`<span class="${{ h: "h", s: "s", n: "f" }[p.kind] ?? (p.body.length > 2 * SHORT ? "l long" : "l")}"${no && html` data-n="${no}"`}>${p.body.split("\n").map((x, i) => html`${i > 0 && html`<br>`}${x}`)} </span>`;
  });
  const blocks = [];
  let before = "";
  pair.forEach((r, i) => {
    const alone = r.ours.length === 1 && !r.theirs.length && r.ours[0].kind === "h";
    if (alone && r.ours[0].body === title) return; // the title already stands above
    if (alone) return void blocks.push({ head: r.ours[0].body, lang: t.lang, dir: t.direction });
    const ref = numbered(r.ref, before, lines);
    if (!lines || !blocks.at(-1)?.rows || (ref && /[:.]/.test(r.ref))) blocks.push({ kind: "prose", rows: [] });
    if (r.ref) before = r.ref;
    blocks.at(-1).rows.push({ id: `p${c.n}.${(at - 1) * 200 + i + 1}`, ref: lines ? "" : ref, [mine]: words(r.ours, mine), ...(other && { [theirs]: words(r.theirs, theirs) }) });
  });
  const here = (k, page = 1) => `/wisdom/texts/${slug}/${k}/read${page > 1 || s.query.get("book") ? `?${[s.query.get("book") && pick && `book=${pick.slug}`, page > 1 && `page=${page}`].filter(Boolean).join("&")}` : ""}`;
  const about = (x) => html`${x.author || x.title}${letters(x) && html`. ${letters(x)}`}`;
  const kinds = [[mine, t.translation === 1 ? "English" : t.language, about(t)], ...(other ? [[theirs, other.translation === 1 ? other.language : other.language, about(other)]] : [])].sort((x) => (x[0] === "or" ? -1 : 1));
  const next = at < last ? here(c.n, at + 1) : c.n < t.chapters && here(c.n + 1);
  return frame(s, {
    title: t.title, back: `/wisdom/texts/${slug}`, kinds, chosen: mine, more: list.length === 0,
    chapters: t.chapters > 1 && list.map((x) => ({ n: x.n, to: here(x.n), title: name(x) })),
    extra: others.length > 1 && html`<fieldset><legend>Beside it</legend><ul>${others.map((x) => html`<li><a href="?book=${x.slug}"${x === pick && css(' aria-current="true"')}>${x.author || x.title}</a></li>`)}</ul></fieldset>`,
    unit: { at: here(c.n, at), n: c.n, of: t.chapters, title, word: "part", goesOn: at > 1, lines, blocks, lang: { [mine]: [t.lang, t.direction], ...(other && { [theirs]: [other.lang, other.direction] }) },
      sound: at === 1 && read && listen(sounds.filter((r) => r.text === read.id), title, read.translation ? read.title : `original ${read.language}`),
      credit: html`${credit(t)}${other && credit(other)}`, previous: at > 1 ? here(c.n, at - 1) : c.n > 1 && here(c.n - 1), next, nextName: at < last ? "Read on" : "Next part" },
  });
}
