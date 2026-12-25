import style from "./style.css";
import { css, greekIn, html, marked, markedAll, licence } from "./html.js";
import { subgenres } from "./collection.js";
import { fund as fundPage, funding as fundingPage, costs, RULE } from "./funding.js";
import { part, text, texts as allTexts } from "./texts.js";
import { from, player } from "./listen.js";
import { LANGUAGE } from "./language.js";
import { icons, logo } from "./logo.js";
import { SCRIPT_AT } from "./reader-client.js";
import { WRITER, chapterMap, echoes, load, once, ties, verseMap, web, whole } from "./map.js";

const PER_PAGE = 50;
const SHOWN = 3; // notes of one source shown on a verse before "Show more"
const EVERY = { name: "All texts", title: "What do the great books really share?" }; // the first tab, over all shelves
const SHELVES = {
  religious: { name: "Religious texts", title: "What do the sacred books really share?" },
  philosophical: { name: "Philosophical texts", title: "What do the philosophers really share?" },
};
const BUTTONS = 4; // up to this many books each have a button on the first page; after that only the ones worked through there
const MANY = 6; // more books than this fold away behind the sum of their collection
const COMPARED = 16; // themes in the comparison between books
const STRONGEST = 8; // and on the first page
const CUT = 280; // letters of a note shown there
const STATUS = { published: "Published translation", ai: "AI translation, not yet checked", checked: "AI translation, checked" };
const KIND = { theme: "Theme", topic: "Topic", rule: "Rule", social: "Social group", mention: "Mentioned" };
const CONFIDENCE = html`<p class="src">High: two AI readers, working apart, both gave this label. Medium: one did, and a third AI kept it. Low: two readings seemed about equally good. This measures agreement between AI models, not scholarly truth.</p>`;
const WAVES = html`<svg viewBox="0 0 1200 400" preserveAspectRatio="none" aria-hidden="true"><path fill="#a9bdcf" d="M0 250C90 190 130 210 210 150S330 200 420 170 560 60 640 90 760 190 850 160 1010 60 1080 110 1160 170 1200 150V400H0z"/><path fill="#c5d3df" d="M0 330C120 250 200 290 300 230S470 290 560 260 760 130 850 170 980 280 1060 250 1160 230 1200 250V400H0z"/><path fill="#E6EDF3" d="M0 390C180 320 320 370 500 330S860 270 960 320 1120 350 1200 330V400H0z"/></svg>`;
const LABELS = { "": "Not labelled yet", partly: "Partly labelled", draft: "Draft labels", final: "Final labels" };

// Every query that touches a book goes through this. With sign-up, `s.books` lists what this reader may see (people.js).
// Without it, the public site leaves out books that are not published.
const among = (column, ids) => `${column} IN (${ids.filter((x) => /^[a-z0-9_]+$/.test(x)).map((x) => `'${x}'`)})`;
export const visible = (s) => (s.books ? among("b.id", s.books) : s.open ? "b.published = 1" : "1 = 1");
const visibleSource = (s) => (s.books ? among("s.book", s.books) : s.open ? "s.published = 1" : "1 = 1");
const all = async (s, sql, ...args) => (await s.db.prepare(sql).bind(...args).all()).results;
const first = (s, sql, ...args) => s.db.prepare(sql).bind(...args).first();
const number = (n) => Number(n).toLocaleString("en");
const pct = (n, of) => (of ? Math.round((100 * n) / of) : 0);
const level = (c) => (c && c !== "none" ? `${c} confidence` : "");
const at = (p) => `/wisdom/${p.book}/${p.chapter}/${p.verse}`;

/** The last entry of the main menu, for anyone who is signed in. It opens without a script. On the private site it also switches between
 *  the full site and what a visitor sees, and leads the owner to the People page. */
export async function account(s, here) {
  const act = (to, name, value) => html`<form method="post" action="${to}"><button${value && css(` name="as" value="${value}"`)}>${name}</button></form>`;
  const preview = !s.open || s.closed;
  const entries = [
    s.people && s.person && html`<a href="/wisdom/me">Your account</a>`,
    s.people && !s.open && (await s.isOwner()) && html`<a href="/wisdom/people">People</a>`,
    s.people && preview && s.open && act("/wisdom/view", "Back to the full site", "tester"),
    s.people && preview && s.preview !== "visitor" && act("/wisdom/view", "See it as a visitor", "visitor"),
    s.people && preview && s.preview !== "europe" && act("/wisdom/view", "See it as a visitor in Europe", "europe"),
    s.people && s.open && s.person && act("/wisdom/me/out", "Sign out"),
    s.people && !s.open && act("/wisdom/out", "Sign out"),
  ].filter(Boolean);
  if (!entries.length) return null;
  return html`<details class="account"><summary${["Your account", "People"].includes(here) && css(' aria-current="page"')}>${preview && s.open ? "Visitor view" : "Account"}</summary><div>${preview && html`<p>${s.europe ? "You are seeing the site as a visitor in Europe would." : s.open ? "You are seeing the site as a visitor would." : "Private preview. Only people you let sign in can see this."}</p>`}${entries}</div></details>`;
}

/** `credits` takes the place of the link to the credits on the one page that stands alone, which has no menu either. */
export async function layout(s, title, here, body, credits) {
  const nav = [["/wisdom", "Home"], ["/wisdom/read", "Read"], ["/wisdom/ideas", "Ideas"], ["/wisdom/sources", "Sources"], ["/wisdom/progress", "Progress"], ["/wisdom/get-involved", "Get involved"], ["/wisdom/about", "About"]];
  if (s.people && s.open && !s.person) nav.push(["/wisdom/join", "Sign up free"]);
  return html`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} | First Scrolls</title>${icons}<style>${css(style)}</style></head><body>
<a class="skip" href="#main">Skip to content</a>
<header class="top">${credits ? html`<span class="brand">${logo}</span>` : html`<a class="brand" href="/wisdom">${logo}</a>`}${!credits && html`<nav aria-label="Main">${nav.map(([to, name]) => html`<a href="${to}"${name === here && css(' aria-current="page"')}>${name}</a>`)}${await account(s, here)}</nav>`}${credits && (await account(s, here))}</header>
<main id="main">${body}</main>
<footer><div class="wrap"><h2>Sources and credits</h2>
${credits ?? html`<p><a href="/wisdom/credits">See who made the texts and data we use, and their licences</a>. The findings and any translation marked as ours are our own additions, made with AI. None of these publishers endorses this site.</p>`}
${!credits && html`<p><a href="/wisdom/agents">Working with agents</a>: use First Scrolls from Claude, ChatGPT and other AI services.</p>`}
<p>We study texts, not people. No judgment of anyone’s faith.</p>
<p>First Scrolls is a project by <a href="https://joedalton.us/">Joe Dalton</a>.${!credits && html` <a href="/wisdom/about">Who’s behind it</a>`}</p>
<p><a href="${s.imprint?.name ? "/wisdom/impressum" : "https://joedalton.us/impressum"}">Impressum</a> <a href="${s.imprint?.name ? "/wisdom/privacy" : "https://joedalton.us/privacy"}">Privacy</a></p></div></footer></body></html>`;
}

/** Who is responsible for the site. The details are set on the deployed Worker (IMPRINT_*), so that they stay out of this repository. */
export async function impressum(s) {
  const { name, email, address } = s.imprint ?? {};
  if (!name) return null;
  return layout(s, "Impressum", null, html`<div class="wrap"><h1>Impressum</h1><p class="lead">Responsible for this site</p><p>${name}${address && address.split("\n").map((line) => html`<br>${line}`)}</p>${email && html`<p>Email: <a href="mailto:${email}">${email}</a></p>`}</div>`, s.alone ? html`` : undefined);
}

const original = (p, f, tag = "or") =>
  html`<p class="${tag}" lang="${p.language}" dir="${p.direction}">${p.text ? marked(p.text, f?.start, f?.length) : html`<span class="gap" lang="en" dir="ltr">${p.missing_note}</span>`}</p>`;

const badge = (t) => html`<span class="badge${t.status === "ai" ? " warn" : ""}">${STATUS[t.status]}${t.status === "checked" && ` by ${t.checked_by}, ${t.checked_on}`}</span>`;

const link = (id, name) => (id ? html`<a href="/wisdom/${id.replace(/^(.*)\.0*(\d+)\.0*(\d+)$/, "$1/$2/$3")}">${name}</a>` : name);
const plural = (n, one, many = `${one}s`) => `${number(n)} ${n === 1 ? one : many}`;
const list = (xs) => xs.map((x, i) => html`${i > 0 && ", "}${x}`);
const paragraphs = (t, attrs = "") => t.split("\n").map((x) => html`<p${css(attrs)}>${x}</p>`);
function opening(t) {
  const flat = t.replace(/\n/g, " ");
  return flat.length <= CUT ? flat : `${flat.slice(0, CUT).replace(/\s+\S*$/, "")} …`;
}

const mapped = (s, book, chapter, only = "") => load(s.db, { visible: visible(s) + only, visibleSource: visibleSource(s), book, chapter });

/** The map on a verse page, with the words of the writer picked in the address, or else of the one with most to say. */
async function verseMapped(s, p) {
  const [data, verses] = await Promise.all([mapped(s, p.book, p.chapter), all(s, "SELECT id, verse, ref FROM passages WHERE book = ? AND chapter = ? ORDER BY position", p.book, p.chapter)]);
  const here = data.notes.filter((n) => n.passage === p.id);
  if (!here.length) return verseMap(data, p, verses, null, []);
  const by = [...Map.groupBy(here, (n) => n.writer)].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
  const [pick] = by.find(([w]) => w === s.query.get("writer")) ?? by[0];
  const quotes = await all(s, `SELECT n.id, substr(n.text, 1, ${CUT + 60}) text, substr(n.original, 1, ${CUT + 60}) original, s.language FROM note_passages np JOIN notes n ON n.id = np.note JOIN sources s ON s.id = n.source
    WHERE np.passage = ? AND ${WRITER} = ? AND ${visibleSource(s)} AND ${once(visibleSource(s))} ORDER BY n.text = '', n.how = 'follows a section on the verse', s.position, n.position LIMIT 2`, p.id, pick);
  return verseMap(data, p, verses, pick, quotes.map((q) => ({ id: q.id, text: opening(q.text || q.original), lang: q.text ? "" : q.language })));
}

/** A verse we translated ourselves: the original, our close translation and the common ones side by side, then word by word and notes. */
async function closeReading(s, p) {
  const r = await first(s, "SELECT * FROM readings WHERE passage = ?", p.id);
  if (!r) return null;
  const [marks, words, notes] = await Promise.all([
    all(s, "SELECT * FROM reading_marks WHERE passage = ?", p.id),
    all(s, "SELECT * FROM reading_words WHERE passage = ? ORDER BY position", p.id),
    all(s, "SELECT * FROM reading_notes WHERE passage = ? ORDER BY position", p.id),
  ]);
  return { ...r, words, notes, on: (translator) => marks.filter((m) => m.translator === translator) };
}
/** What reference works say about one passage: {textual, crossrefs, index, glosses}, each a list of {source, author, work, entries}. */
async function reference(s, p) {
  const rows = await all(s, `SELECT s.kind, s.id source, s.author, s.work, a.n, a.body FROM sources s JOIN apparatus a ON a.source = s.id AND a.passage = ?1 WHERE s.book = ?2 AND ${visibleSource(s)} ORDER BY s.position`, p.id, p.book);
  return Object.fromEntries(["textual", "crossrefs", "index", "glosses"].map((k) => [k, rows.filter((r) => r.kind === k).map((r) => ({ ...r, entries: JSON.parse(r.body) }))]));
}
/** The published English of each word, strung together in the order of the original, with its punctuation. */
const strung = (words) => words.map(([w, gloss]) => `${gloss && ` ${gloss}`}${{ "·": ";", ";": "?", ",": ",", ".": "." }[w.at(-1)] ?? ""}`).join("").trim();

export const own = (t) => t.status !== "published";
const oursFirst = (trs) => [...trs].sort((a, b) => own(b) - own(a));

/** The standard page for every book: the original, our translation and the published ones side by side, then word by word and notes. What a passage lacks is left out. */
function texts(p, r, trs, whole, pick, glossed) {
  const words = glossed && !r?.words.length && glossed;
  const parts = r && r.status !== "agrees";
  const text = (t) => html`<div><p class="tr">${pick || !r ? t.text : markedAll(t.text, r.on(t.id))}</p>${t.note && html`<p class="note">${t.note}</p>`}<p class="src">${t.name}${t.ref && `, ${t.ref}`}</p>${t.id === whole?.id && html`<p class="src">${MATCHED}</p>`}${own(t) && badge(t)}</div>`;
  const chapter = !trs.some((t) => !own(t)) && whole && html`<div><h2>Chapter ${p.chapter} in English</h2><p class="src">This translation is not divided into passages, so here is the whole chapter.</p><details${whole.whole.length < 900 && css(" open")}><summary>${whole.name}</summary>${paragraphs(whole.whole)}</details></div>`;
  const tongue = LANGUAGE[p.language] ?? "original";
  const added = trs.some((t) => own(t) && t.text.includes("[")) ? ` [Square brackets] mark words the ${tongue} does not have.` : "";
  const lights = [
    pick?.start != null && html`The highlight shows the words behind “${pick.name}”.${r && html` <a href="?">${parts ? "Show where the versions part instead" : "Clear the highlight"}</a>`}`,
    !pick && parts && `Highlights show where the versions part, or where the ${tongue} is uncertain.${added}`,
    !pick && r && !parts && added.trim(),
  ].find(Boolean);
  return html`${r && r.label && html`<p><span class="tag ${r.status.replace(" ", "-")}">${r.label}</span></p>`}<div class="panel trio"><div>${pick || !r ? original(p, pick) : html`<p class="or" lang="${p.language}" dir="${p.direction}">${markedAll(p.text, r.on(""))}</p>`}<p class="src">${p.edition}</p></div>${words && !trs.some(own) && html`<div><p class="tr">${strung(words.entries)}</p><p class="src">Word for word, in the order of the original. From <a href="/wisdom/sources/${words.source}">published word lists</a>; our own close translation of this ${p.unit} is not made yet.</p></div>`}${oursFirst(trs).map(text)}${chapter}</div>
${lights && html`<p class="src">${lights}</p>`}
${r?.words.length > 0 && html`<h2>Word by word</h2><ul class="words">${r.words.map((w) => html`<li><span lang="${p.language}" dir="${p.direction}">${w.original}</span><small>${w.gloss}</small></li>`)}</ul>${p.language === "akk" && html`<p class="src">Under each word stands its dictionary form, from the electronic Babylonian Library. The number tells apart entries that are spelled alike.</p>`}`}${words && html`<h2>Word by word</h2><ul class="words">${words.entries.map(([w, gloss]) => html`<li><span lang="${p.language}" dir="${p.direction}">${w.replace(/[,.;·]$/, "")}</span><small>${gloss || "–"}</small></li>`)}</ul><p class="src">From <a href="/wisdom/sources/${words.source}">${words.author}, ${words.work}</a>. A dash marks a word that English leaves out.</p>`}
${r?.notes.length > 0 && html`<div class="notes">${r.notes.map((n) => html`<div><h3>${n.title}</h3><p>${greekIn(n.text)}</p></div>`)}</div><p class="src">These notes were made by AI, like our translation, and no scholar has checked them.</p>`}`;
}

/** "World English Bible", but "translation by T. W. Higginson, 1890". */
export const spoken = (name) => (/, \d{4}$/.test(name) ? `translation by ${name}` : name);
export const recordings = async (s, book, n) => from(s, await all(s, "SELECT a.*, r.name FROM recordings a JOIN translators r ON r.id = a.translator WHERE a.book = ? AND a.chapter = ? ORDER BY r.position, a.place", book, n));
const chapterText = (s, book, n) => first(s, "SELECT c.text whole, r.* FROM chapter_texts c JOIN translators r ON r.id = c.translator WHERE c.book = ? AND c.chapter = ? ORDER BY r.position", book, n);

export const MATCHED = "We cut this English into passages. AI matched each piece to the original by meaning, and no person has checked the matches.";

/** Everything older sources say about one verse. */
async function around(s, p, { textual: differ, crossrefs: cross, index: heads }) {
  const notes = await all(s, `SELECT n.id, n.title, n.voice, n.voice_lived, substr(n.text, 1, ${CUT + 60}) text, substr(n.original, 1, ${CUT + 60}) original, n.original <> '' both, n.how, s.id source, s.author, s.lived, s.work, s.language
      FROM note_passages np JOIN notes n ON n.id = np.note JOIN sources s ON s.id = n.source WHERE np.passage = ? AND ${visibleSource(s)} ORDER BY s.position, n.how = 'follows a section on the verse', n.position`, p.id);
  const card = (n) => html`<li><a href="/wisdom/notes/${n.id}"><b>${n.voice || n.title}</b>${n.voice && html` <small>${n.voice_lived}</small>`}
<span${!n.text && css(` lang="${n.language}"`)}>${opening(n.text || n.original)}</span><small>${[n.both && n.text && "original beside it", !n.text && "not translated yet", n.how].filter(Boolean).join(", ")}</small></a></li>`;
  const count = (rows) => rows.reduce((n, r) => n + r.n, 0);
  const jump = [[notes.length, "commentary", "older comment"], [count(differ), "editions", "Greek footnote"], [count(cross), "linked", "linked passage"], [count(heads), "topics", "index topic"]].filter(([n]) => n);
  if (!jump.length) return { jump: null, body: null };
  return {
    jump: html`<h2>Around this ${p.unit}</h2><ul class="plain">${jump.map(([n, to, name]) => html`<li><a href="#${to}">${plural(n, name)}</a></li>`)}</ul>`,
    body: html`<section class="white around"><div class="wrap">
${notes.length > 0 && html`<h2 id="commentary">What older readers wrote</h2><p class="src">Commentary on this ${p.unit}, oldest writer first. These are the writers’ own views, not findings of ours.</p>
${[...Map.groupBy(notes, (n) => n.source).values()].map((ns) => html`<section class="writer"><h3><a href="/wisdom/sources/${ns[0].source}">${ns[0].author}, ${ns[0].work}</a></h3><p class="src">${ns[0].lived}. ${plural(ns.length, "note")}</p>
<ul class="cards">${ns.slice(0, SHOWN).map(card)}</ul>${ns.length > SHOWN && html`<details><summary>Show ${number(ns.length - SHOWN)} more</summary><ul class="cards">${ns.slice(SHOWN).map(card)}</ul></details>`}</section>`)}`}
${differ.length > 0 && html`<h2 id="editions">Where Greek editions differ</h2><ul class="plain">${differ.flatMap((d) => d.entries).map(([words, editions, others]) => html`<li><b lang="grc">${words}</b> <span class="with">in ${editions}</span><br>Others ${others}</li>`)}</ul><p class="src">From the <a href="/wisdom/sources/${differ[0].source}">edition’s own footnotes</a>.</p>`}
${cross.length > 0 && html`<h2 id="linked">Passages linked to this ${p.unit}</h2><dl class="refs">${cross.flatMap((x) => x.entries).map(([phrase, to]) => html`<dt>${phrase}</dt><dd>${list(to.map(([ref, target]) => link(target, ref)))}</dd>`)}</dl><p class="src">From the <a href="/wisdom/sources/${cross[0].source}">Treasury of Scripture Knowledge</a>. Underlined ones open here.</p>`}
${heads.length > 0 && html`<h2 id="topics">Where older indexes file this ${p.unit}</h2>${heads.map((h) => html`<p><a href="/wisdom/sources/${h.source}">${h.author}</a>: ${h.entries.join("; ")}</p>`)}`}</div></section>`,
  };
}

/** Where we stand on the beliefs in these texts. In full on the first page and the page before the opening; the footer has it in one line. */
const RESPECT = html`<section id="respect"><div class="wrap"><h2>Respect for every tradition</h2><div class="mission"><p>First Scrolls studies texts, not people. We don’t judge anyone’s beliefs or criticize anyone’s faith. Where we are critical, it is about a specific work: its wording, its history or its translation.</p>
<p>We do this to help people understand one another and see what they share. Traditions differ, and some practices conflict. Unless a practice is illegal, we ask everyone here to treat it with respect.</p></div></div></section>`;

/** What the project is for, at the top of the first page and of the page before the opening. The wording is agreed; the number of books comes from the list of texts. */
async function mission(s) {
  const n = await first(s, "SELECT COALESCE(SUM(status = 'done'), 0) done, COUNT(*) texts FROM corpus");
  return html`<h1>Read what was actually written</h1><div class="mission"><p>For thousands of years, people have written down how to live, what to believe and how to face death. Most of us only ever meet those words in someone else’s translation.</p>
<p>First Scrolls goes back to the originals. We put the original text beside plain English, show where the meaning is in doubt, and trace the ideas that run from one tradition to another. AI does the first reading, and we show how sure it is.</p>
<p><b>Our goal is to bring humanity’s wisdom together in one free library, where anyone can read it, search it and follow every idea back to its source.</b></p>
${n.done > 0 && html`<p>${plural(n.done, "book")} ${n.done === 1 ? "is" : "are"} analysed so far. ${n.texts - n.done >= 2000 && "Thousands more are waiting."}</p>`}</div>`;
}

export async function home(s) {
  const meta = Object.fromEntries((await all(s, "SELECT key, value FROM meta")).map((r) => [r.key, r.value]));
  const shelf = Object.hasOwn(SHELVES, s.query.get("texts") ?? "") ? s.query.get("texts") : "";
  const on = shelf ? `b.shelf = '${shelf}'` : "1"; // one of our own keys, never what the visitor typed
  const { title } = SHELVES[shelf] ?? EVERY;
  const p = await first(s, `SELECT p.*, x.label, b.short, b.language, b.direction, b.missing_note FROM featured x JOIN passages p ON p.id = x.passage JOIN books b ON b.id = p.book WHERE ${on} AND ${visible(s)} ORDER BY b.position LIMIT 1`);
  const [t] = p ? oursFirst(await all(s, "SELECT t.text, r.* FROM translations t JOIN translators r ON r.id = t.translator WHERE t.passage = ? ORDER BY r.position", p.id)) : [];
  const f = p && (await first(s, "SELECT * FROM findings WHERE passage = ? AND label = ? AND in_passing = 0", p.id, p.label));
  // The private site draws the whole graph, with the links from related words beside those from the labels.
  const which = { visible: visible(s), visibleSource: visibleSource(s), on };
  const [tied, words] = await Promise.all([ties(s.db, which), s.open ? null : echoes(s.db, which)]);
  const map = (words && whole(tied, words)) || web(tied);
  const themes = await strongest(s, STRONGEST, on);
  const labelled = await all(s, `SELECT b.id, b.short, b.shelf, MIN(p.chapter) chapter FROM books b JOIN passages p ON p.book = b.id WHERE p.labels IN ('draft', 'final') AND ${visible(s)} GROUP BY b.id ORDER BY b.position`);
  const books = labelled.filter((b) => !shelf || b.shelf === shelf);
  const shown = new Set((await all(s, "SELECT p.book FROM featured x JOIN passages p ON p.id = x.passage")).map((x) => x.book));
  const lead = books.length > BUTTONS && books.some((b) => shown.has(b.id)) ? books.filter((b) => shown.has(b.id)) : books.slice(0, BUTTONS);
  return layout(s, title, "Home", html`
${new Set(labelled.map((b) => b.shelf)).size > 1 && html`<nav class="tabs" aria-label="Kinds of text">${[["", EVERY], ...Object.entries(SHELVES)].map(([k, x]) => html`<a href="/wisdom${k && `?texts=${k}`}"${k === shelf && css(' aria-current="page"')}>${x.name}</a>`)}</nav>`}<div class="hero">${WAVES}
<div class="wrap two"><div>${await mission(s)}
<p>${lead.map((b) => html`<a class="btn main" href="/wisdom/${b.id}/${b.chapter}">Read ${b.short}</a>`)}${books.length > lead.length && html`<a class="btn" href="/wisdom/read">See all ${books.length} books</a>`}</p><p>${labelled.length > 1 && html`<a class="btn" href="/wisdom/ideas">Compare the books</a>`}<a class="btn" href="#funding">See what needs funding</a></p></div>
${p && html`<div class="panel">${original(p, f)}${t && html`<p class="tr">${t.text}</p><p class="src">${t.name} ${own(t) && badge(t)}</p>`}<p class="src"><a href="${at(p)}">${p.short} ${p.ref}</a>${f && html`. Finding: ${f.name}`}</p></div>`}</div></div>
${RESPECT}
<section class="white" id="map"><div class="wrap">${map || html`<h2>How early writers connect to the ideas</h2><p class="note">There is nothing to draw here yet. None of these books has older commentary linked to it.</p>`}</div></section>
<section id="themes"><div class="wrap"><h2>${themes?.books > 1 ? "The strongest ideas in each" : "The strongest ideas"}</h2>${themes?.chart ?? html`<p class="note">There is nothing to draw here yet. None of these books is labelled.</p>`}</div></section>
<section class="dark" id="collection"><div class="wrap"><h2>What is in the collection</h2>${(await subgenres(s, shelf)) ?? html`<p class="note">There is nothing to draw here yet.</p>`}</div></section>
<section id="funding"><div class="wrap"><h2>What is done, and what still needs funding</h2>
${(await costs(s, shelf)) ?? html`<p class="note">There is no list of costs here yet.</p>`}
${meta.support_url && html`<p><a class="btn main" href="${meta.support_url}">Support the next book</a></p>`}</div></section>
<section class="wrap three"><div><h3>What your money pays for</h3><p>The cost of having AI read the next book, twice over, and settle the differences.</p></div>
<div><h3>What it can’t buy</h3><p>${RULE} That matters most with sacred texts, and every tradition gets the same method.</p></div>
<div><h3>How far to trust it</h3><p>AI makes the labels, and they can be wrong. Confidence shows how far the AI readers agreed, not whether scholars would. Every finding shows the words it rests on, so you can judge for yourself.</p></div></section>`);
}

/** The page before the opening: what the site is, and every part it will have. It leads to no other page. */
export async function soon(s) {
  const p = await first(s, `SELECT p.*, x.label, b.short, b.title, b.unit, b.language, b.direction, b.missing_note FROM featured x JOIN passages p ON p.id = x.passage JOIN books b ON b.id = p.book WHERE ${visible(s)} ORDER BY b.position LIMIT 1`);
  if (!p) return null;
  const OPEN = `(SELECT x.book FROM featured f JOIN passages x ON x.id = f.passage JOIN books b ON b.id = x.book WHERE ${visible(s)})`; // the books that open first are those worked through on the first page
  const [f, trs, books, notes, writers, themes, others, next, corpus, credit] = await Promise.all([
    first(s, "SELECT * FROM findings WHERE passage = ? AND label = ? AND in_passing = 0", p.id, p.label),
    all(s, "SELECT t.text, r.* FROM translations t JOIN translators r ON r.id = t.translator WHERE t.passage = ? ORDER BY r.position", p.id),
    all(s, `SELECT b.id, b.title, b.short, b.unit, COUNT(*) n, COUNT(DISTINCT p.chapter) chapters, COUNT(r.passage) ours FROM books b JOIN passages p ON p.book = b.id AND p.text <> '' LEFT JOIN readings r ON r.passage = p.id
      WHERE b.id IN ${OPEN} AND ${visible(s)} GROUP BY b.id ORDER BY b.position`),
    first(s, `SELECT COUNT(DISTINCT n.id) n FROM notes n JOIN sources s ON s.id = n.source WHERE s.book IN ${OPEN} AND ${visibleSource(s)}`),
    all(s, `SELECT ${WRITER} name, COUNT(*) n FROM notes n JOIN sources s ON s.id = n.source WHERE s.book IN ${OPEN} AND ${visibleSource(s)} GROUP BY 1 ORDER BY n DESC LIMIT 4`),
    strongest(s, STRONGEST, `b.id IN ${OPEN}`, false),
    all(s, `SELECT title, collection FROM corpus WHERE status = 'done' AND COALESCE(book, '') NOT IN ${OPEN} ORDER BY collection, title`),
    all(s, "SELECT g.name FROM goals g JOIN corpus c ON c.goal = g.id GROUP BY g.id HAVING SUM(c.status = 'done') < COUNT(*) ORDER BY g.id"),
    first(s, "SELECT COUNT(*) n FROM corpus"),
    all(s, `SELECT DISTINCT text, licence, licence_url FROM credits WHERE book IN ${OPEN} ORDER BY position`),
  ]);
  const [t] = trs.filter((x) => !own(x));
  const bare = (x) => x.replace(/^The /, "");
  const both = (xs) => xs.join(", ").replace(/, ([^,]*)$/, " and $1");
  const part = (name, body) => html`<div><h3>${name}</h3><p>${body}</p></div>`;
  const shelves = [...Map.groupBy(others, (o) => o.collection)].map(([name, of]) => (of.length > 3 ? `${of.length} more books of the ${name}` : of.map((o) => o.title).join(", ")));
  return layout(s, "Coming soon", null, html`<div class="hero">${WAVES}
<div class="wrap two"><div><p><span class="tag smoothed">Coming soon</span></p>${await mission(s)}<p>The ${both(books.map((b) => bare(b.title)))} ${books.length > 1 ? "open" : "opens"} first.</p></div>
<div class="panel">${original(p, f)}${t && html`<p class="tr">${t.text}</p><p class="src">${t.name}</p>`}<p class="src">${p.short} ${p.ref}${f && `. The highlight shows the words behind one finding: ${f.name}`}</p></div></div></div>
${RESPECT}
<section class="white"><div class="wrap"><h2>What you will find here</h2><div class="three">
${books.map((b) => part(`The whole ${bare(b.title)}`, `All ${number(b.n)} ${b.unit}s in ${b.chapters} chapters, the original beside a published translation.${b.ours > 0 ? ` ${b.ours === b.n ? "Beside them stands" : `For ${number(b.ours)} of them there is also`} our own close translation, with notes on what is uncertain. It is made with AI and not yet checked by a scholar.` : ""}`))}
${part("Ideas you can follow", "Pick an idea and see every passage that carries it, with the words it rests on.")}
${notes.n > 0 && part("What early writers said", `${number(notes.n)} comments beside the text, most of them by ${both(writers.map((w) => w.name))}, and a map that ties the writers to the ideas.`)}
${part("How sure we are", "Two AI readers work apart and a third settles where they differ. Every finding says how far they agreed.")}
${corpus.n > 0 && part("What each book costs", `A list of ${number(corpus.n)} texts we could read next, each with an open estimate of what it would cost.`)}
${part("Where it all comes from", "Every text, translation and data set with its maker, its licence and a link.")}</div></div></section>
${themes && html`<section><div class="wrap"><h2>The strongest ideas in ${both(books.map((b) => (b.unit === "verse" ? b.short : `the ${b.short}`)))}</h2>${themes.chart}</div></section>`}
<section class="white"><div class="wrap three"><div><h3>Labelled, not open yet</h3><p>${shelves.length ? `${shelves.join(", ")}.` : "Nothing yet."}</p></div><div><h3>What we would like to read next</h3><p>${next.map((g) => g.name).join("; ")}.</p></div>
<div><h3>How far to trust it</h3><p>AI makes the labels, and they can be wrong. That is why every finding shows the words it rests on, so you can judge for yourself.</p></div></div></section>`,
    html`<p>${credit.map((c, i) => html`${i > 0 && ". "}${c.text} (${c.licence_url ? html`<a href="${c.licence_url}">${c.licence}</a>` : c.licence})`)}. The findings are our own additions, made with AI. None of these publishers endorses this site.</p>`);
}

/** What `meta` says about the books: the collection each belongs to, and as "book|theme" the themes its readers never looked for
    (0% would be wrong) and those they were not asked about but sometimes named (the share is a minimum). */
async function aboutBooks(s) {
  const rows = (await all(s, "SELECT key, value FROM meta WHERE key LIKE 'not_looked_for:%' OR key LIKE 'at_least:%' OR key LIKE 'part_of:%'")).map((m) => [...m.key.split(":"), m.value]);
  const pairs = (key) => new Set(rows.filter(([k]) => k === key).flatMap(([, id, v]) => v.split(",").map((l) => `${id}|${l}`)));
  return { unread: pairs("not_looked_for"), atLeast: pairs("at_least"), partOf: new Map(rows.filter(([k]) => k === "part_of").map(([, id, v]) => [id, v])) };
}

/** Collections of books, each a bar in the charts. A book in no collection, or alone in it, stands under its own name. */
const collected = (books, partOf) => [...Map.groupBy(books, (b) => partOf.get(b.id) ?? b.id)].map(([name, of]) => ({ name: of.length > 1 ? name : of[0].short, books: of }));

/** How much of some books carries a theme, counting only the books whose readers looked for it. `n` maps book id to passages. */
function share(books, label, n, about) {
  const read = books.filter((b) => !about.unread.has(`${b.id}|${label}`));
  const labelled = read.reduce((sum, b) => sum + b.labelled, 0);
  return labelled ? { of: read.reduce((sum, b) => sum + (n.get(b.id) ?? 0), 0) / labelled, atLeast: read.some((b) => about.atLeast.has(`${b.id}|${label}`)) } : null;
}
const percent = (x) => `${x.of > 0 && x.of < 0.005 ? "<1" : pct(x.of, 1)}%${x.atLeast ? "+" : ""}`;
const PLUS = "A plus sign marks an idea that joined our list late. Some books were not searched for it again, so the true share may be higher.";

/** The themes that fill the largest share of the books: a chart with a bar for each collection, and a table of single books when there are many. */
async function strongest(s, limit, on = "1", linked = true) {
  const [found, books, about] = await Promise.all([
    all(s, `SELECT p.book, f.label, l.name, COUNT(DISTINCT p.id) n FROM findings f JOIN labels l ON l.id = f.label AND l.kind = 'theme' JOIN passages p ON p.id = f.passage JOIN books b ON b.id = p.book
      WHERE f.in_passing = 0 AND p.labels IN ('draft', 'final') AND ${on} AND ${visible(s)} GROUP BY p.book, f.label`),
    all(s, `SELECT b.id, b.short, b.unit, COUNT(*) labelled FROM books b JOIN passages p ON p.book = b.id WHERE p.labels IN ('draft', 'final') AND ${on} AND ${visible(s)} GROUP BY b.id ORDER BY b.position`),
    aboutBooks(s),
  ]);
  if (!found.length) return null;
  const groups = collected(books, about.partOf);
  const themes = [...Map.groupBy(found, (x) => x.label)].map(([label, xs]) => {
    const n = new Map(xs.map((x) => [x.book, x.n]));
    return { label, name: xs[0].name, n, by: groups.map((g) => share(g.books, label, n, about)), rank: Infinity };
  });
  // Every collection's strongest theme first, then every collection's second, so that one cannot fill the chart.
  groups.forEach((g, i) => themes.filter((t) => t.by[i]?.of).sort((a, b) => b.by[i].of - a.by[i].of).forEach((t, rank) => (t.rank = Math.min(t.rank, rank))));
  const most = (t) => Math.max(...t.by.map((x) => x?.of ?? 0));
  const top = themes.sort((a, b) => a.rank - b.rank || most(b) - most(a)).slice(0, limit);
  const widest = Math.max(...top.map(most));
  const bar = (g, x, i) => (x ? html`<li><span>${g.name}</span><i><span class="b${i % 2}" style="width:${pct(x.of, widest)}%"></span></i><b>${percent(x)}</b></li>` : html`<li><span>${g.name}</span><em>not looked for yet</em></li>`);
  const many = groups.length > 1;
  const unit = books[0].unit;
  const each = books.length > groups.length && books.map((b) => ({ ...b, top: themes.map((t) => ({ ...t, x: share([b], t.label, t.n, about) })).filter((t) => t.x?.of).sort((p, q) => q.x.of - p.x.of).slice(0, 3) }));
  return {
    books: groups.length,
    chart: html`<p class="src">${many ? "The strongest themes of each in turn" : `The ${top.length} strongest themes`}, as a share of ${many ? "the labelled verses or passages. These differ in length from book to book, so look at which ideas lead, not at small differences." : `the labelled ${unit}s of ${groups[0].name}.`}${top.some((t) => t.by.some((x) => x?.atLeast)) && ` ${PLUS}`}</p>
<div class="compare">${top.map((t) => html`<div>${linked ? html`<a href="/wisdom/ideas/${t.label}">${t.name}</a>` : html`<b>${t.name}</b>`}<ul>${groups.map((g, i) => bar(g, t.by[i], i))}</ul></div>`)}</div>`,
    each: each && html`<table class="each"><thead><tr><th>Book</th><th>Its three strongest ideas</th></tr></thead><tbody>${each.map((b) => html`<tr><td><a href="/wisdom/${b.id}/1">${b.short}</a></td><td>${list(b.top.map((t) => html`<a href="/wisdom/ideas/${t.label}?book=${b.id}">${t.name}</a> <span class="src">${percent(t.x)}</span>`))}</td></tr>`)}</tbody></table>`,
  };
}

export async function read(s) {
  const rows = await all(s, `SELECT b.id, b.title, b.edition, b.unit, b.shelf, p.chapter, SUM(p.text <> '') n, SUM(p.labels IN ('draft', 'final')) done
    FROM books b JOIN passages p ON p.book = b.id WHERE ${visible(s)} GROUP BY b.id, p.chapter ORDER BY b.position, p.chapter`);
  const books = Map.groupBy(rows, (r) => r.id);
  const more = s.locked?.length ? await all(s, `SELECT b.title FROM books b WHERE ${among("b.id", s.locked)} ORDER BY b.position`) : [];
  return layout(s, "Read", "Read", html`<div class="wrap"><h1>Read</h1><div id="carry-on" hidden><h2>Carry on reading</h2><ul class="plain"></ul></div>${s.texts && (!s.open || s.rights?.length > 0) && html`<p class="read">These books are labelled. <a href="/wisdom/texts">See all other texts</a>, which are not labelled yet.</p>`}${books.size === 0 && html`<p>No book is open to read yet.</p>`}${more.length > 0 && html`<div class="note"><p><b>${plural(more.length, "more book")} open when you sign up.</b> It is free.</p><p>${more.map((b) => b.title).join(", ")}${s.lockedTexts && ", and thousands of other texts that are not labelled yet"}.</p><p><a class="btn main" href="/wisdom/join">Sign up free</a></p></div>`}
${Object.entries(SHELVES).map(([k, x]) => [x.name, [...books.values()].filter((cs) => cs[0].shelf === k)]).filter(([, of]) => of.length).map(([name, of]) => html`<section class="shelf"><h2>${name}</h2>${of.map((cs) => html`${of.length > MANY ? html`<details><summary>${cs[0].title} <span class="src">${plural(cs.length, "chapter")}</span></summary>` : html`<h3>${cs[0].title}</h3>`}<p><a class="btn main" href="/wisdom/read/${cs[0].id}">Read it through</a></p><p class="src">${cs[0].edition}. Darker chapters are labelled.</p>
<div class="chapters">${cs.map((c) => html`<a class="${c.done === c.n ? "full" : c.done ? "part" : ""}" href="/wisdom/${c.id}/${c.chapter}" aria-label="Chapter ${c.chapter}, ${c.done} of ${c.n} ${c.unit}s labelled">${c.chapter}</a>`)}</div>${of.length > MANY && html`</details>`}`)}</section>`)}</div><script src="${SCRIPT_AT}" defer></script>`);
}

export async function chapter(s, book, n) {
  const b = await first(s, `SELECT * FROM books b WHERE b.id = ? AND ${visible(s)}`, book);
  if (!b) return null;
  const [verses, found, last, trs, noted, data, parted, whole, translated, glossed, sound] = await Promise.all([
    all(s, `SELECT p.* FROM passages p WHERE p.book = ? AND p.chapter = ? ORDER BY p.position`, book, +n),
    all(s, `SELECT f.id, f.passage, f.name FROM findings f JOIN passages p ON p.id = f.passage
      WHERE p.book = ? AND p.chapter = ? AND f.kind IN ('theme', 'rule') AND f.in_passing = 0 ORDER BY f.weight DESC, f.id`, book, +n),
    first(s, "SELECT MAX(chapter) n FROM passages WHERE book = ?", book),
    all(s, "SELECT DISTINCT r.* FROM translators r JOIN translations t ON t.translator = r.id JOIN passages p ON p.id = t.passage WHERE p.book = ? AND p.chapter = ? ORDER BY r.position", book, +n),
    all(s, `SELECT np.passage, COUNT(*) n FROM note_passages np JOIN passages p ON p.id = np.passage JOIN notes n ON n.id = np.note JOIN sources s ON s.id = n.source
      WHERE p.book = ? AND p.chapter = ? AND ${visibleSource(s)} GROUP BY np.passage`, book, +n),
    mapped(s, book, +n),
    all(s, "SELECT r.passage, r.label FROM readings r JOIN passages p ON p.id = r.passage WHERE p.book = ? AND p.chapter = ? AND r.status <> 'agrees'", book, +n),
    chapterText(s, book, +n),
    all(s, `SELECT t.passage, t.text, tn.note, r.id, r.name, r.status FROM passages p JOIN translations t ON t.passage = p.id JOIN translators r ON r.id = t.translator
      LEFT JOIN translation_notes tn ON tn.passage = t.passage AND tn.translator = t.translator WHERE p.book = ? AND p.chapter = ? ORDER BY r.position`, book, +n),
    all(s, `SELECT a.passage, a.body FROM sources s JOIN passages p ON p.book = s.book JOIN apparatus a ON a.source = s.id AND a.passage = p.id WHERE s.kind = 'glosses' AND p.book = ? AND p.chapter = ? AND ${visibleSource(s)}`, book, +n),
    recordings(s, book, +n),
  ]);
  const wordFor = new Map(glossed.map((g) => [g.passage, strung(JSON.parse(g.body))]));
  const english = Map.groupBy(oursFirst(translated), (t) => t.passage);
  const parts = new Map(parted.map((x) => [x.passage, x.label]));
  const notes = new Map(noted.map((x) => [x.passage, x.n]));
  if (!verses.length) return null;
  const by = Map.groupBy(found, (f) => f.passage);
  const split = whole && trs.some((t) => t.id === whole.id);
  const step = html`<nav class="step" aria-label="Chapters">${+n > 1 && html`<a class="btn" href="/wisdom/${book}/${+n - 1}">Chapter ${+n - 1}</a>`}${+n < last.n && html`<a class="btn" href="/wisdom/${book}/${+n + 1}">Chapter ${+n + 1}</a>`}</nav>`;
  return layout(s, `${b.short} ${+n}`, "Read", html`<div class="wrap"><h1>${b.short} ${+n}</h1>
<p><a class="btn main" href="/wisdom/read/${book}/${+n}">Read it through</a></p><p class="src">${b.edition}.</p>${trs.length > 0 && html`<p class="src">English: ${oursFirst(trs).map((t) => html`${t.name} ${badge(t)} `)}</p>`}${[...Map.groupBy(sound, (r) => r.translator).values()].map((r) => player(r, `${b.short} ${+n}`, spoken(r[0].name), trs.some(own) && "It is not our own translation, so its words differ from ours."))}
${whole && !split && html`<section class="panel whole"><h2>In English</h2>${paragraphs(whole.whole)}<p class="src">${whole.name}</p>${badge(whole)}</section><h2>The original, passage by passage</h2>`}${split && html`<p class="src">${whole.name}: ${MATCHED}</p><details class="whole"><summary>The whole chapter as printed</summary>${paragraphs(whole.whole)}</details>`}${chapterMap(data, b, +n, verses)}<div id="verses"></div>
${verses.map((v) => html`<article class="verse"><a class="num" href="${at(v)}" aria-label="${b.short} ${v.ref}">${b.unit === "verse" ? v.verse : v.ref}</a><div><div class="cols"><div>${original({ ...v, ...b }, null, "or small")}</div>${!(english.get(v.id) ?? []).some(own) && wordFor.has(v.id) && html`<div><p class="tr">${wordFor.get(v.id)}</p><p class="src">Word for word</p></div>`}${(english.get(v.id) ?? []).map((t) => html`<div><p class="tr">${t.text}</p>${(trs.length > 1 || wordFor.size > 0) && html`<p class="src">${t.name}</p>`}${t.note && html`<p class="src">${t.note}</p>`}</div>`)}</div>${parts.has(v.id) && html`<p class="src"><a href="${at(v)}">${parts.get(v.id)}</a></p>`}
${by.has(v.id) && html`<p class="chips">${by.get(v.id).map((f) => html`<a href="${at(v)}?finding=${f.id}">${f.name}</a>`)}</p>`}${notes.has(v.id) && html`<p class="src"><a href="${at(v)}#commentary">${plural(notes.get(v.id), "older comment")}</a></p>`}</div></article>`)}${step}</div>`);
}

export async function passage(s, book, c, v) {
  const p = await first(s, `SELECT p.*, b.short, b.unit, b.language, b.direction, b.edition, b.missing_note FROM passages p JOIN books b ON b.id = p.book
    WHERE p.book = ? AND p.chapter = ? AND p.verse = ? AND ${visible(s)}`, book, +c, +v);
  if (!p) return null;
  const beside = await reference(s, p);
  const [trs, found, near, more, map, reading, whole, checks, sound] = await Promise.all([
    all(s, "SELECT t.text, t.ref, tn.note, r.* FROM translations t JOIN translators r ON r.id = t.translator LEFT JOIN translation_notes tn ON tn.passage = t.passage AND tn.translator = t.translator WHERE t.passage = ? ORDER BY r.position", p.id),
    all(s, "SELECT * FROM findings WHERE passage = ? ORDER BY in_passing, CASE kind WHEN 'theme' THEN 0 WHEN 'rule' THEN 1 WHEN 'topic' THEN 2 ELSE 3 END, weight DESC, id", p.id),
    all(s, "SELECT book, chapter, verse, ref, position FROM passages WHERE book = ? AND position IN (?, ?) ORDER BY position", book, p.position - 1, p.position + 1),
    around(s, p, beside),
    verseMapped(s, p),
    closeReading(s, p),
    chapterText(s, book, +c),
    all(s, "SELECT * FROM to_review WHERE passage = ? ORDER BY how = 'new' DESC, name", p.id),
    recordings(s, book, +c),
  ]);
  const pick = found.find((f) => String(f.id) === s.query.get("finding")) ?? (reading ? undefined : found.find((f) => f.start != null));
  const card = (f) => html`<li><a href="?finding=${f.id}"${f === pick && css(' aria-current="true"')}><b>${f.name}</b><small>${[KIND[f.kind], ["mention", "rule", "social"].includes(f.kind) ? f.detail : "", level(f.confidence)].filter(Boolean).join(", ")}</small></a></li>`;
  const main = found.filter((f) => !f.in_passing);
  const passing = found.filter((f) => f.in_passing);
  return layout(s, `${p.short} ${p.ref}`, "Read", html`<div class="wrap"><div class="ends"><a href="/wisdom/${book}/${p.chapter}">${p.short} ${p.chapter}</a><nav aria-label="Before and after">${near.map((x) => html`<a class="btn" href="${at(x)}" rel="${x.position < p.position ? "prev" : "next"}">${x.position < p.position && html`<span aria-hidden="true">←</span>`}${p.short} ${x.ref}${x.position > p.position && html`<span aria-hidden="true">→</span>`}</a>`)}</nav></div><h1>${p.short} ${p.ref}</h1>${sound.length > 0 && html`<p class="src"><a href="/wisdom/${book}/${p.chapter}#listen">Listen to ${p.short} ${p.chapter} in English</a></p>`}${texts(p, reading, trs, whole, pick, beside.glosses[0])}
<div class="two wide"><div>${p.speaker && html`<p>Speaker: ${p.speaker}${level(p.speaker_confidence) && `, ${level(p.speaker_confidence)}`}${p.addressee && `. Speaking to: ${p.addressee}`}</p>`}
${p.note && html`<p class="note">${p.note}</p>`}
${more.jump}</div>
<div><h2>Findings</h2>${p.text && html`<p class="src">${LABELS[p.labels]}${p.review ? ", marked for review" : ""}</p>`}${!p.text && html`<p class="src">None, because the ${p.unit} is not in this edition.</p>`}
${pick && pick.start == null && pick.words && html`<p class="note">The words for this finding could not be placed in the text: ${pick.words}</p>`}
<ul class="finds">${main.map(card)}</ul>${pick?.label && html`<p><a href="/wisdom/ideas/${pick.label}">Follow “${pick.name}” through the books</a></p>`}
${passing.length > 0 && html`<h3>Said in passing</h3><ul class="finds">${passing.map(card)}</ul>`}
${checks.length > 0 && html`<h3>Needs another look for</h3><ul class="plain">${checks.map((x) => html`<li>${x.name} <span class="src">${WHY[x.how]} ${x.version}</span></li>`)}</ul><p class="src">Our <a href="/wisdom/progress/tags">list of themes has changed</a> since this ${p.unit} was labelled.</p>`}${p.labels === "final" && html`<h3>What confidence means</h3>${CONFIDENCE}`}</div></div></div>${map}${more.body}`);
}

export async function ideas(s) {
  const rows = await all(s, `SELECT l.id, l.kind, l.name, l.grouping, COUNT(DISTINCT f.passage) n FROM labels l JOIN findings f ON f.label = l.id AND f.in_passing = 0
    JOIN passages p ON p.id = f.passage JOIN books b ON b.id = p.book WHERE ${visible(s)} GROUP BY l.id ORDER BY l.kind DESC, l.grouping, n DESC, l.name`);
  const themes = await strongest(s, COMPARED);
  const compare = html`${themes?.books > 1 && html`<h2>How the books compare</h2>${themes.chart}`}${themes?.each && html`<h2>What leads in each book</h2>${themes.each}`}`;
  const block = (kind) => [...Map.groupBy(rows.filter((r) => r.kind === kind), (r) => r.grouping)].map(([g, ls]) => html`<div><h3>${g}</h3><ul class="plain">${ls.map((l) => html`<li><a href="/wisdom/ideas/${l.id}">${l.name}</a> <span class="src">${number(l.n)}</span></li>`)}</ul></div>`);
  return layout(s, "Follow an idea", "Ideas", html`<div class="wrap"><h1>Follow an idea</h1><p class="lead">Pick one to see every passage that carries it. The number is how many passages do.</p>
${rows.length === 0 && html`<p>No labels to show yet.</p>`}${compare}<h2>Themes</h2><div class="three">${block("theme")}</div><h2>Topics</h2><div class="three">${block("topic")}</div></div>`);
}

export async function idea(s, id) {
  const l = await first(s, "SELECT * FROM labels WHERE id = ?", id);
  const count = (inPassing) => all(s, `SELECT b.id, b.title, b.short, SUM(p.labels IN ('draft', 'final')) labelled, COALESCE(x.n, 0) n FROM books b JOIN passages p ON p.book = b.id
    LEFT JOIN (SELECT p.book, COUNT(DISTINCT p.id) n FROM findings f JOIN passages p ON p.id = f.passage WHERE f.label = ? AND f.in_passing = ? GROUP BY p.book) x ON x.book = b.id
    WHERE ${visible(s)} GROUP BY b.id ORDER BY b.position`, id, inPassing);
  let passing = 0; // 1 for an idea that is only ever mentioned in passing: its page lists those mentions
  let books = l ? await count(0) : [];
  if (l && !books.some((b) => b.n)) books = await count((passing = 1));
  const shown = books.filter((b) => b.n);
  if (!shown.length) return null;
  const about = await aboutBooks(s);
  const counted = new Map(books.map((b) => [b.id, b.n]));
  const bars = collected(books.filter((b) => b.labelled), about.partOf).map((g) => ({ ...g, x: share(g.books, id, counted, about) }));
  const bar = (of, name, to) => {
    const x = share(of, id, counted, about);
    return x ? html`<div class="bar"><span>${to ? html`<a href="?book=${to}">${name}</a>` : name}</span><i><span style="width:${pct(x.of, 1)}%"></span></i><b>${percent(x)}</b></div>` : html`<p class="src">${name}: not looked for yet</p>`;
  };
  const book = shown.find((b) => b.id === s.query.get("book")) ?? null;
  const total = book ? book.n : shown.reduce((a, b) => a + b.n, 0);
  const pages = Math.ceil(total / PER_PAGE);
  const page = Math.min(pages, Math.max(1, Number.parseInt(s.query.get("page"), 10) || 1));
  const rows = await all(s, `SELECT f.id finding, f.start, f.length, f.confidence, p.*, b.short, b.language, b.direction, b.missing_note, b.unit,
      (SELECT t.text FROM translations t JOIN translators r ON r.id = t.translator WHERE t.passage = p.id ORDER BY r.position LIMIT 1) tr,
      (SELECT tn.note FROM translations t JOIN translators r ON r.id = t.translator LEFT JOIN translation_notes tn ON tn.passage = t.passage AND tn.translator = t.translator WHERE t.passage = p.id ORDER BY r.position LIMIT 1) tr_note
    FROM findings f JOIN passages p ON p.id = f.passage JOIN books b ON b.id = p.book
    WHERE f.label = ?1 AND f.in_passing = ?5 AND (?2 = '' OR b.id = ?2) AND ${visible(s)}
    GROUP BY p.id ORDER BY f.weight DESC, CASE f.confidence WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END, b.position, p.position LIMIT ?3 OFFSET ?4`,
    id, book?.id ?? "", PER_PAGE, (page - 1) * PER_PAGE, passing);
  const link = (n) => `?${book ? `book=${book.id}&` : ""}page=${n}`;
  return layout(s, l.name, "Ideas", html`<div class="wrap"><p><a href="/wisdom/ideas">All ideas</a></p><h1>${l.name}</h1><p class="lead">${l.definition}</p>
<div class="two narrow"><div><h2>How often it appears</h2><p class="src">${passing ? "Only mentioned in passing so far. " : ""}Share of each book’s labelled verses or passages</p>
${bars.map((g) => html`${bar(g.books, g.name, g.books.length === 1 && g.books[0].id)}${g.books.length > 1 && html`<details${(g.books.length <= MANY || (book && g.books.includes(book))) && css(" open")}><summary>Book by book</summary>${g.books.map((b) => bar([b], b.short, b.id))}</details>`}`)}
${bars.some((g) => g.x?.atLeast) && html`<p class="src">${PLUS}</p>`}
${book && shown.length > 1 && html`<p><a href="/wisdom/ideas/${id}">Show every book</a></p>`}</div>
<div><h2>${book ? `What ${book.short} says` : "What each book says"}</h2>${rows.map((r) => html`<article class="quote">${original(r, r, "or small")}${r.tr && html`<p class="tr">${r.tr}</p>`}${r.tr_note && html`<p class="src">${r.tr_note}</p>`}<p class="src"><a href="${at(r)}?finding=${r.finding}">${r.short} ${r.ref}</a>${!r.tr && html`, <a href="/wisdom/${r.book}/${r.chapter}">chapter ${r.chapter} in English</a>`}${level(r.confidence) && `, ${level(r.confidence)}`}${r.labels === "draft" && ", draft label"}</p></article>`)}
${pages > 1 && html`<nav class="step" aria-label="Pages">${page > 1 && html`<a class="btn" href="${link(page - 1)}">Previous</a>`}<span>Page ${page} of ${pages}</span>${page < pages && html`<a class="btn" href="${link(page + 1)}">Next</a>`}</nav>`}</div></div></div>`);
}

export async function progress(s) {
  const [books, domains, levels, history, meta, about] = await Promise.all([
    all(s, `SELECT b.id, b.title, b.short, b.unit, SUM(p.text <> '') n, SUM(p.labels IN ('draft', 'final')) labelled, SUM(p.labels = 'draft') draft, SUM(p.labels = 'final') final, SUM(p.review) review
      FROM books b JOIN passages p ON p.book = b.id WHERE ${visible(s)} GROUP BY b.id ORDER BY b.position`),
    all(s, `SELECT l.grouping name, COUNT(*) n FROM findings f JOIN labels l ON l.id = f.label AND l.kind = 'theme' JOIN passages p ON p.id = f.passage JOIN books b ON b.id = p.book
      WHERE f.in_passing = 0 AND ${visible(s)} GROUP BY l.grouping ORDER BY n DESC`),
    all(s, `SELECT f.confidence name, COUNT(*) n FROM findings f JOIN passages p ON p.id = f.passage JOIN books b ON b.id = p.book
      WHERE f.kind IN ('theme', 'topic', 'rule') AND f.in_passing = 0 AND ${visible(s)} GROUP BY f.confidence ORDER BY CASE f.confidence WHEN 'high' THEN 0 WHEN 'medium' THEN 1 WHEN 'low' THEN 2 ELSE 3 END`),
    all(s, `SELECT h.*, b.short FROM history h JOIN books b ON b.id = h.book WHERE ${visible(s)} ORDER BY h.day DESC, b.position`),
    first(s, "SELECT value FROM meta WHERE key = 'updated'"),
    aboutBooks(s),
  ]);
  const add = (rows, ...keys) => Object.fromEntries(keys.map((k) => [k, rows.reduce((sum, r) => sum + r[k], 0)]));
  const groups = collected(books, about.partOf).map((g) => ({ ...g.books[0], title: g.books.length > 1 ? g.name : g.books[0].title, books: g.books, ...add(g.books, "n", "draft", "final", "review") }));
  const named = new Map(groups.flatMap((g) => g.books.map((b) => [b.id, g.books.length > 1 ? g.title : b.short])));
  const days = [...Map.groupBy(history, (h) => `${h.day}|${named.get(h.book)}`).values()].map((hs) => ({ ...hs[0], name: hs.length > 1 ? named.get(hs[0].book) : hs[0].short, books: hs.length, ...add(hs, "labelled", "passages", "review") })).slice(0, 60);
  const most = Math.max(1, ...domains.map((d) => d.n));
  const sum = levels.reduce((a, x) => a + x.n, 0);
  return layout(s, "Progress", "Progress", html`<div class="wrap"><h1>Progress</h1><p class="src">Updated ${meta?.value}</p><p><a href="/wisdom/progress/tags">See which books need another look as our list of themes grows</a></p>
${groups.map((b) => html`<section class="book"><h2>${b.title}</h2><p class="big">${number(b.draft + b.final)} <span>of ${number(b.n)} ${b.unit}s labelled</span></p>
<div class="meter"><span class="final" style="width:${(100 * b.final) / b.n}%"></span><span class="draft" style="width:${(100 * b.draft) / b.n}%"></span></div>
<p>${number(b.final)} final, ${number(b.draft)} draft, ${number(b.review)} marked for review. <a href="/wisdom/read">See the chapters</a></p>${b.books.length > 1 && html`<details><summary>${plural(b.books.length, "book")}, one by one</summary><table><thead><tr><th>Book</th><th>Labelled</th><th>To review</th></tr></thead><tbody>${b.books.map((x) => html`<tr><td>${x.short}</td><td>${number(x.labelled)} of ${number(x.n)}</td><td>${number(x.review)}</td></tr>`)}</tbody></table></details>`}</section>`)}
<div class="two even"><section><h2>Which ideas come up</h2><p class="src">Number of theme findings</p>${domains.map((d) => html`<div class="bar long"><span>${d.name}</span><i><span style="width:${pct(d.n, most)}%"></span></i><b>${number(d.n)}</b></div>`)}</section>
<section><h2>How sure the labels are</h2><p class="src">Themes, topics and rules together</p>${levels.map((x) => html`<div class="bar long"><span>${level(x.name) || "not compared yet"}</span><i><span style="width:${pct(x.n, sum)}%"></span></i><b>${pct(x.n, sum)}%</b></div>`)}
${books.some((b) => b.final) && CONFIDENCE}<h2>History</h2><table><thead><tr><th>Day</th><th>Book</th><th>Labelled</th><th>To review</th></tr></thead><tbody>${days.map((h) => html`<tr><td>${h.day}</td><td>${h.name}${h.books > 1 && ` (${h.books} books)`}</td><td>${number(h.labelled)} of ${number(h.passages)}</td><td>${number(h.review)}</td></tr>`)}</tbody></table></section></div></div>`);
}

const WHY = { new: "theme added in version", wider: "rule changed in version", narrower: "rule changed in version" };

/** The versions of the theme list, and which books have not been read for the latest changes. */
export async function tags(s) {
  const [books, checks, versions, changes, ideas] = await Promise.all([
    all(s, `SELECT b.id, b.short, b.unit, v.version, v.method, SUM(p.labels IN ('draft', 'final')) labelled FROM book_versions v JOIN books b ON b.id = v.book JOIN passages p ON p.book = b.id
      WHERE ${visible(s)} GROUP BY b.id ORDER BY b.position`),
    all(s, `SELECT r.book, r.label, r.name, r.how, r.version, r.partly, COUNT(*) n FROM to_review r JOIN books b ON b.id = r.book WHERE ${visible(s)} GROUP BY r.book, r.version, r.label ORDER BY r.how = 'new' DESC, r.name`),
    all(s, "SELECT * FROM tag_versions ORDER BY position DESC"),
    all(s, "SELECT * FROM tag_changes ORDER BY how = 'new' DESC, name"),
    s.open ? [] : all(s, "SELECT * FROM tag_ideas ORDER BY position"),
  ]);
  const now = versions[0]?.version;
  const todo = Map.groupBy(checks, (c) => c.book);
  const old = books.filter((b) => todo.has(b.id));
  const name = (c) => html`${c.name}${c.how !== "new" ? " (rule changed)" : c.partly ? " (partly done)" : ""}`;
  return layout(s, "Theme list", "Progress", html`<div class="wrap"><p><a href="/wisdom/progress">Progress</a></p><h1>Which books need another look</h1>
<p class="lead">Our list of themes grows as we read. A book labelled with an older list was never read for the newer themes, so it is marked here until it is.</p>
<p class="big">${number(old.length)} <span>of ${plural(books.length, "labelled book")} need another look. The list is at version ${now}.</span></p>
<table class="each behind"><thead><tr><th>Book, and the list it was labelled with</th><th>Still to check for</th></tr></thead><tbody>${books.map((b) => html`<tr><td><a href="/wisdom/${b.id}/1">${b.short}</a><br><span class="src">version ${b.version}</span></td><td>${todo.has(b.id) ? html`${list(todo.get(b.id).map(name))} <span class="src">in up to ${number(Math.max(...todo.get(b.id).map((c) => c.n)))} of ${plural(b.labelled, b.unit)}</span>` : "Up to date"}</td></tr>`)}</tbody></table>
<p class="src">“Partly done” means the theme was added where the AI readers had suggested it themselves, but nobody looked for it in the rest of the book. “Rule changed” means a theme now covers more or less than it did.</p>
${ideas.length > 0 && html`<h2>Themes waiting for a decision</h2><ul class="plain">${ideas.map((x) => html`<li>${x.name} <span class="src">from the ${x.found_in}</span></li>`)}</ul>`}
<h2>Versions of the list</h2>${versions.map((v) => html`<section><h3>Version ${v.version}</h3><p class="src">${v.day}. ${v.note}</p>${changes.some((c) => c.version === v.version) && html`<ul class="plain">${changes.filter((c) => c.version === v.version).map((c) => html`<li>${c.how === "new" ? `New: ${c.name}` : `Changed: ${c.name}. ${c.what}`}</li>`)}</ul>`}</section>`)}
<h2>What labelled them</h2><ul class="plain">${[...Map.groupBy(books, (b) => b.method)].map(([m, bs]) => html`<li>${m} <span class="src">${bs.length > 3 ? plural(bs.length, "book") : bs.map((b) => b.short).join(", ")}</span></li>`)}</ul></div>`);
}

const KINDS = { commentary: "Commentary", glosses: "Word lists", textual: "Footnotes on the Greek", crossrefs: "Linked passages", index: "Topic indexes" };
const about = (x) => html`<p class="src">${x.edition}. ${licence(x.licence)}.${x.credit && html` Credit: ${x.url ? html`<a href="${x.url}">${x.credit}</a>` : x.credit}.`}</p>`;

export async function sources(s) {
  const [rows, voices, cites, heracleon, covered] = await Promise.all([
    all(s, `SELECT s.*, b.short, CASE s.kind WHEN 'commentary' THEN (SELECT COUNT(*) FROM notes WHERE source = s.id) ELSE (SELECT SUM(n) FROM apparatus WHERE source = s.id) END n FROM sources s JOIN books b ON b.id = s.book WHERE ${visible(s)} AND ${visibleSource(s)} ORDER BY b.position, s.position`),
    all(s, `SELECT n.voice, n.voice_lived, COUNT(*) n FROM notes n JOIN sources s ON s.id = n.source JOIN books b ON b.id = s.book WHERE n.voice <> '' AND ${visible(s)} AND ${visibleSource(s)}
      AND NOT EXISTS (SELECT 1 FROM sources o WHERE o.kind = 'commentary' AND o.author = n.voice) GROUP BY n.voice ORDER BY n DESC`),
    all(s, `SELECT r.bible_book, COUNT(*) n FROM note_refs r JOIN notes n ON n.id = r.note JOIN sources s ON s.id = n.source JOIN books b ON b.id = s.book WHERE NOT EXISTS (SELECT 1 FROM passages p WHERE p.id = r.passage AND p.book = s.book) AND ${visible(s)} AND ${visibleSource(s)} GROUP BY r.bible_book ORDER BY n DESC LIMIT 10`),
    all(s, `SELECT n.id, n.title FROM notes n JOIN sources s ON s.id = n.source JOIN books b ON b.id = s.book WHERE s.author = 'Origen' AND n.text LIKE '%Heracleon%' AND ${visible(s)} AND ${visibleSource(s)} ORDER BY n.position`),
    all(s, `SELECT b.short, MIN(p.chapter) a, MAX(p.chapter) z FROM note_passages np JOIN passages p ON p.id = np.passage JOIN books b ON b.id = p.book JOIN notes n ON n.id = np.note JOIN sources s ON s.id = n.source
      WHERE ${visible(s)} AND ${visibleSource(s)} GROUP BY b.id ORDER BY b.position`),
  ]);
  const most = Math.max(1, ...cites.map((c) => c.n));
  return layout(s, "Sources", "Sources", html`<div class="wrap"><h1>Sources</h1><p><a href="/wisdom/credits">Credits and licences for everything on this site</a></p><p class="lead">Older writers and reference works, tied to the passages they discuss. ${covered.length > 0 && `So far there is commentary on ${covered.map((c) => `${c.short} ${c.a}${c.z > c.a ? `–${c.z}` : ""}`).join(", ")}.`}</p>
${rows.length === 0 && html`<p>No source is open to read yet.</p>`}
${[...Map.groupBy(rows, (r) => r.kind)].map(([kind, rs]) => html`<h2>${KINDS[kind]}</h2>${[...Map.groupBy(rs, (r) => `${r.author}|${r.work}`).values()].map((of) => (of.length === 1
    ? html`<article class="quote"><h3><a href="/wisdom/sources/${of[0].id}">${of[0].author}, ${of[0].work}</a></h3><p class="src">${[`On ${of[0].short}`, of[0].lived, plural(of[0].n, "entry", "entries")].filter(Boolean).join(". ")}</p><p>${of[0].about}</p></article>`
    : html`<article class="quote"><h3>${of[0].author}, ${of[0].work}</h3><p class="src">${plural(of.reduce((n, r) => n + r.n, 0), "entry", "entries")} in ${of.length} books</p><p>${of[0].about}</p><details><summary>Open it for one book</summary><p>${list(of.map((r) => html`<a href="/wisdom/sources/${r.id}">${r.short}</a> (${number(r.n)})`))}</p></details></article>`))}`)}
${rows.length > 0 && html`<div class="two even"><section><h2>What could be linked next</h2><p>These writers appear only as short quotations in Aquinas’s collection. Their own works are not linked here yet.</p><ul class="plain">${voices.map((v) => html`<li>${v.voice} <span class="src">${v.voice_lived}, quoted ${v.n === 1 ? "once" : `${v.n} times`}</span></li>`)}</ul></section>
<section><h2>Books these writers point to</h2><p>Bible references that the commentators’ English texts give by chapter and verse, not counting the book they are writing about.</p>${cites.map((c) => html`<div class="bar"><span>${c.bible_book}</span><i><span style="width:${pct(c.n, most)}%"></span></i><b>${c.n}</b></div>`)}</section></div>
${heracleon.length > 0 && html`<h2>The lost book of Heracleon</h2><p>Heracleon wrote on John in the second century, before Origen. His book is lost, but Origen answers him in ${plural(heracleon.length, "chapter")} here.</p><ul class="plain">${heracleon.map((h) => html`<li><a href="/wisdom/notes/${h.id}">${h.title}</a></li>`)}</ul>`}
<p class="src">These writers speak for themselves and their own time. Some attack Jews, or Christians they disagreed with. We show their words unchanged.</p>`}</div>`);
}

/** Who made every text and data set on the site. One used for several books is listed once. */
export async function credits(s) {
  const [texts, versions, works, holdings, sound] = await Promise.all([
    all(s, `SELECT c.*, b.short FROM credits c JOIN books b ON b.id = c.book WHERE ${visible(s)} ORDER BY c.position`),
    all(s, `SELECT r.*, b.short FROM (SELECT t.translator, p.book FROM translations t JOIN passages p ON p.id = t.passage UNION SELECT translator, book FROM chapter_texts) u
      JOIN translators r ON r.id = u.translator JOIN books b ON b.id = u.book WHERE ${visible(s)} ORDER BY b.position, r.position`),
    all(s, `SELECT x.* FROM (SELECT s.*, b.short, b.position shelf_position FROM sources s JOIN books b ON b.id = s.book WHERE ${visible(s)} AND ${visibleSource(s)}) x ORDER BY x.shelf_position, x.position`),
    all(s, "SELECT * FROM holdings ORDER BY name = 'Other or unknown', texts DESC"),
    all(s, `SELECT DISTINCT a.reader, a.licence, a.licence_url, a.page, r.name, b.short, b.position FROM recordings a JOIN translators r ON r.id = a.translator JOIN books b ON b.id = a.book WHERE ${visible(s)} ORDER BY b.position`),
  ]);
  const terms = (x) => (x.licence_url ? html`<a href="${x.licence_url}">${x.licence}</a>` : licence(x.licence));
  const once = (rows, key, body) => [...Map.groupBy(rows, key).values()].map((of) => html`<article class="quote">${body(of[0])}<p class="src">Licence: ${terms(of[0])}. Used for ${[...new Set(of.map((x) => x.short))].join(", ")}.</p></article>`);
  return layout(s, "Credits", "Sources", html`<div class="wrap"><h1>Credits</h1><p class="lead">Who made the texts and data on this site, where we got them, and the terms they come with.</p>
${texts.length > 0 && html`<h2>Texts and data</h2>${once(texts, (c) => `${c.about}|${c.text}|${c.licence}`, (c) => html`<h3>${c.about}</h3><p><a href="${c.url}">${c.text}</a></p>`)}`}
${versions.length > 0 && html`<h2>English translations</h2>${once(versions, (r) => `${r.name}|${r.licence}`, (r) => html`<h3>${r.name} ${badge(r)}</h3>`)}`}
${sound.length > 0 && html`<h2>Recordings</h2>${once(sound, (r) => `${r.reader}|${r.name}`, (r) => html`<h3><a href="${r.page}">${r.reader}</a>, ${r.name}</h3>`)}`}
${works.length > 0 && html`<h2>Older writers and reference works</h2>${once(works, (x) => `${x.author}|${x.work}`, (x) => html`<h3><a href="/wisdom/sources">${x.author}, ${x.work}</a></h3><p>${x.edition}</p>${x.credit && html`<p>Credit: ${x.url ? html`<a href="${x.url}">${x.credit}</a>` : x.credit}</p>`}`)}`}
${holdings.length > 0 && html`<h2>The rest of the collection</h2><p class="read">We hold ${number(holdings.reduce((n, h) => n + h.texts, 0))} texts, counting translations and second copies. Most are not on this site, and we check the terms of each one before it is shown. The author, edition and rights of each text we would read are on its page under <a href="/wisdom/get-involved#funding">Get involved</a>.</p>
<table class="holdings"><thead><tr><th>Source</th><th>Texts</th><th>Terms</th></tr></thead><tbody>${holdings.map((h) => html`<tr><td>${h.url ? html`<a href="${h.url}">${h.name}</a>` : h.name}</td><td>${number(h.texts)}</td><td>${licence(h.terms)}</td></tr>`)}</tbody></table>`}
<h2>What we changed and added</h2><p class="read">We cut the texts into verses, chapters or passages. In Seneca and Marcus Aurelius we also corrected some misprints of the digital copies. Otherwise we left the words of the originals as they are. The themes and other findings are ours, made with AI, and so are the translations marked as ours.</p>
<h2 id="share-alike">Using our work</h2><p class="read">Some sources are shared under Creative Commons licences that say "share alike", such as ${licence("CC BY-SA 4.0")}. Where we translated from one of them, our translation is under the same licence. You may copy and change it if you name First Scrolls and the source, link to the licence, say what you changed and share the result on the same terms. The changes to those texts that are described above are under the same licence too.</p><p class="read">None of the people or publishers named here endorses this site.</p></div>`);
}

export async function source(s, id) {
  const x = await first(s, `SELECT s.*, b.short, b.unit FROM sources s JOIN books b ON b.id = s.book WHERE s.id = ? AND ${visible(s)} AND ${visibleSource(s)}`, id);
  if (!x) return null;
  const table = x.kind !== "commentary";
  const rows = table
    ? await all(s, `SELECT p.ref, p.book, p.chapter, p.verse, t.n FROM apparatus t JOIN passages p ON p.id = t.passage WHERE t.source = ? ORDER BY p.position`, id)
    : await all(s, `SELECT x.*, a.ref a, z.ref z FROM (SELECT n.id, n.title, n.voice, n.position, substr(n.text, 1, 120) text, p.book, MIN(p.position) first, MAX(p.position) last
        FROM notes n JOIN note_passages np ON np.note = n.id JOIN passages p ON p.id = np.passage WHERE n.source = ? GROUP BY n.id) x
        JOIN passages a ON a.book = x.book AND a.position = x.first JOIN passages z ON z.book = x.book AND z.position = x.last ORDER BY x.position`, id);
  const anchor = { textual: "editions", crossrefs: "linked", index: "topics" }[x.kind] ?? "";
  return layout(s, `${x.author}, ${x.work}`, "Sources", html`<div class="wrap"><p><a href="/wisdom/sources">All sources</a></p><h1>${x.author}</h1><p class="lead">${x.work}${table && `, for ${x.short}`}${x.lived && `. ${x.author} ${x.lived}`}</p>
<p class="read">${x.about}</p>${about(x)}<p class="src">Matched to the text: ${x.placed}.</p>
<table class="index"><thead><tr><th>${x.unit === "verse" ? "Verse" : "Passage"}</th><th>${table ? "Entries" : "Note"}</th></tr></thead><tbody>${rows.map((r) => (table
    ? html`<tr><td><a href="${at(r)}${anchor && `#${anchor}`}">${x.short} ${r.ref}</a></td><td>${r.n}</td></tr>`
    : html`<tr><td>${r.a}${r.z !== r.a && `–${r.z.replace(`${r.a.split(":")[0]}:`, "")}`}</td><td><a href="/wisdom/notes/${r.id}">${r.voice ? `${r.voice}: ${opening(r.text).slice(0, 70)}…` : r.title}</a></td></tr>`))}</tbody></table></div>`);
}

export async function note(s, id) {
  const n = await first(s, `SELECT n.*, s.author, s.lived, s.work, s.language, s.edition, s.licence, s.credit, s.url, s.placed FROM notes n JOIN sources s ON s.id = n.source JOIN books b ON b.id = s.book
    WHERE n.id = ? AND ${visible(s)} AND ${visibleSource(s)}`, id);
  if (!n) return null;
  const [verses, refs, whole, quoted, near] = await Promise.all([
    all(s, "SELECT p.*, b.short FROM note_passages np JOIN passages p ON p.id = np.passage JOIN books b ON b.id = p.book WHERE np.note = ? ORDER BY p.position", id),
    all(s, "SELECT * FROM note_refs WHERE note = ? ORDER BY position", id),
    all(s, `SELECT n.id, n.title, s.author, s.work FROM note_links l JOIN notes n ON n.id = l.whole JOIN sources s ON s.id = n.source WHERE l.note = ? AND ${visibleSource(s)}`, id),
    all(s, `SELECT n.id, n.voice, s.author, s.work, substr(n.text, 1, 100) text FROM note_links l JOIN notes n ON n.id = l.note JOIN sources s ON s.id = n.source WHERE l.whole = ? AND ${visibleSource(s)} ORDER BY n.position`, id),
    all(s, `SELECT id, position FROM (SELECT id, position FROM notes WHERE source = ?1 AND position < ?2 ORDER BY position DESC LIMIT 1) UNION ALL SELECT id, position FROM (SELECT id, position FROM notes WHERE source = ?1 AND position > ?2 ORDER BY position LIMIT 1)`, n.source, n.position),
  ]);
  const both = n.text && n.original;
  const original = n.original && html`<div lang="${n.language}">${paragraphs(n.original)}</div>`;
  return layout(s, `${n.voice || n.author} on ${verses[0].short} ${verses[0].ref}`, "Sources", html`<div class="wrap"><p><a href="/wisdom/sources/${n.source}">${n.author}, ${n.work}</a></p>
<h1 class="long">${n.voice || n.title}</h1><p class="lead">${n.voice ? n.voice_lived : `${n.author}, ${n.lived}`}. On ${list(verses.map((v) => html`<a href="${at(v)}">${v.short} ${v.ref}</a>`))}</p>
${n.voice && n.title && html`<p class="src">Aquinas gives the place as: ${n.title}</p>`}${n.how && html`<p class="src">Matched to the verse because it ${n.how}.</p>`}
${whole.map((w) => html`<p><a class="btn" href="/wisdom/notes/${w.id}">Read the full ${w.title.replace(/^[A-Z]/, (c) => c.toLowerCase())}</a></p>`)}
<div class="${both ? "two even reading" : "read reading"}">${n.text && html`<div>${both && html`<h2>English</h2>`}${paragraphs(n.text)}</div>`}
${n.original && html`<div>${both ? html`<h2>${n.language === "la" ? "Latin" : "Greek"}</h2>` : html`<p class="note">There is no English translation here yet.</p>`}${original}</div>`}</div>
${refs.length > 0 && html`<h2>Bible passages it names</h2><p>${list(refs.map((r) => link(r.passage, r.ref)))}</p>`}
${quoted.length > 0 && html`<h2>Quoted later</h2><p>Aquinas’s Catena Aurea draws on this text:</p><ul class="plain">${quoted.map((q) => html`<li><a href="/wisdom/notes/${q.id}">${opening(q.text).slice(0, 90)}…</a></li>`)}</ul>`}
<nav class="step" aria-label="Notes">${near.map((x) => html`<a class="btn" href="/wisdom/notes/${x.id}">${x.position < n.position ? "Previous note" : "Next note"}</a>`)}</nav>${about(n)}</div>`);
}

const A_PAGE = 60;
// The notes whose WRITER is ?1, found by index: from collections that quote them, and from their own works. The + keeps SQLite from reading every note without a voice.
const BY = "SELECT x.id FROM notes x WHERE x.voice = ?1 UNION ALL SELECT x.id FROM sources a JOIN notes x ON x.source = a.id WHERE a.author = ?1 AND +x.voice = ''";
/** Everything here by one writer, in their own works and in collections: ?name=, ?theme= for verses with that theme, or ?words= for comments
 *  that use a word related to it (private site only), and ?page=. */
export async function writer(s) {
  const name = s.query.get("name") ?? "", words = s.query.get("words") ?? "", theme = words || (s.query.get("theme") ?? ""), page = Math.max(1, parseInt(s.query.get("page"), 10) || 1);
  if (!name) return null; // an empty name would match every note without a voice
  if (words && (s.open || !(await first(s, "SELECT 1 FROM sqlite_master WHERE name = 'echoes'")))) return null;
  const tells = words ? "EXISTS (SELECT 1 FROM echoes e WHERE e.theme = ?2 AND e.note = n.id)" : "EXISTS (SELECT 1 FROM findings f WHERE f.passage = p.id AND f.label = ?2 AND f.kind = 'theme' AND f.in_passing = 0)";
  const [ids, label] = await Promise.all([
    all(s, `SELECT n.id FROM note_passages np JOIN notes n ON n.id = np.note JOIN sources s ON s.id = n.source JOIN passages p ON p.id = np.passage JOIN books b ON b.id = p.book
      WHERE n.id IN (${BY}) AND ${visible(s)} AND ${visibleSource(s)} AND ${once(visibleSource(s))}
        AND (?2 = '' OR ${tells})
      GROUP BY n.id ORDER BY MIN(b.position), MIN(p.position), MIN(s.position), MIN(n.position)`, name, theme),
    theme && first(s, "SELECT name FROM labels WHERE id = ?", theme),
  ]);
  const here = ids.slice((page - 1) * A_PAGE, page * A_PAGE).map((x) => x.id);
  if (!here.length) return null;
  const rows = await all(s, `SELECT n.id, n.voice, n.voice_lived, substr(n.text, 1, ${CUT + 60}) text, substr(n.original, 1, ${CUT + 60}) original, s.author, s.lived, s.work, s.language, p.id passage, p.ref, b.short
    FROM notes n JOIN note_passages np ON np.note = n.id JOIN sources s ON s.id = n.source JOIN passages p ON p.id = np.passage JOIN books b ON b.id = p.book
    WHERE n.id IN (SELECT value FROM json_each(?1)) AND ${once(visibleSource(s))} ORDER BY p.position`, JSON.stringify(here));
  const by = Map.groupBy(rows, (r) => r.id);
  // The words around the related one, so that it can be judged at a glance. "from" is where they start in the comment.
  const said = new Map(words && (await all(s, `SELECT e.note, e.field, e.start, e.length, MAX(0, e.start - 120) "from", substr(CASE e.field WHEN 'text' THEN n.text WHEN 'original' THEN n.original ELSE n.title END, MAX(0, e.start - 120) + 1, ${CUT}) part
    FROM echoes e JOIN notes n ON n.id = e.note WHERE e.theme = ?2 AND e.note IN (SELECT value FROM json_each(?1))`, JSON.stringify(here), words)).map((e) => [e.note, e]));
  const around = (e) => html`${e.from > 0 && "… "}${marked(e.part, e.start - e.from, e.length)}${e.part.length === CUT && " …"}`;
  const lived = rows.find((r) => r.voice_lived)?.voice_lived || rows.find((r) => !r.voice)?.lived;
  const to = (n) => `?name=${encodeURIComponent(name)}${theme && `&${words ? "words" : "theme"}=${encodeURIComponent(theme)}`}${n > 1 ? `&page=${n}` : ""}`;
  const last = Math.ceil(ids.length / A_PAGE);
  const card = (ns) => { const n = ns[0]; return html`<article class="quote"><h3>${list(ns.map((x) => link(x.passage, `${x.short} ${x.ref}`)))}</h3><p${(said.get(n.id)?.field === "original" || !n.text) && css(` lang="${n.language}"`)}>${said.has(n.id) ? around(said.get(n.id)) : opening(n.text || n.original)}</p><p class="src"><a href="/wisdom/notes/${n.id}">Read it in full</a>, from ${n.voice ? `${n.author}, ${n.work}` : n.work}${!n.text && ", not translated yet"}</p></article>`; };
  return layout(s, name, "Sources", html`<div class="wrap"><p><a href="/wisdom/sources">All sources</a></p><h1>${name}</h1><p class="lead">${lived && `${lived[0].toUpperCase()}${lived.slice(1)}. `}${plural(ids.length, "comment")}${label && html` ${words ? "using a word related to" : "on passages that carry"} <a href="/wisdom/ideas/${theme}">${label.name}</a>`}.</p>
${label && html`<p><a class="btn" href="?name=${encodeURIComponent(name)}">Show everything by ${name}</a></p><p class="src">${words ? "The marked word is related to the theme. The comment itself may be about something else." : "The theme was found in the passage. The comment itself may be about something else."}</p>`}
${last > 1 && html`<p class="src">Page ${page} of ${last}</p>`}${here.map((id) => card(by.get(id)))}
${last > 1 && html`<nav class="step" aria-label="Pages">${page > 1 && html`<a class="btn" href="${to(page - 1)}">Previous page</a>`}${page < last && html`<a class="btn" href="${to(page + 1)}">Next page</a>`}</nav>`}</div>`);
}

export const library = (s) => allTexts(s, layout);
export const libraryText = (s, ...at) => text(s, layout, ...at);
export const libraryPart = (s, ...at) => part(s, layout, ...at);
export const funding = (s) => fundingPage(s, layout);
export const fund = (s, ...at) => fundPage(s, layout, ...at);

export const notFound = (s) => layout(s, "Not found", "", html`<div class="wrap"><h1>This page doesn’t exist</h1><p><a class="btn" href="/wisdom">Back to Wisdom</a></p></div>`);
