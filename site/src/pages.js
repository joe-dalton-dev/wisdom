import style from "./style.css";
import { css, html, marked } from "./html.js";

const PER_PAGE = 50;
const STATUS = { published: "Published translation", ai: "AI translation, not yet checked", checked: "AI translation, checked" };
const KIND = { theme: "Theme", topic: "Topic", rule: "Rule", social: "Social group", mention: "Mentioned" };
const CONFIDENCE = html`<p class="src">High: two AI readers, working apart, both gave this label. Medium: one did, and a third AI kept it. Low: two readings seemed about equally good. This measures agreement between AI models, not scholarly truth.</p>`;
const LABELS = { "": "Not labelled yet", partly: "Partly labelled", draft: "Draft labels", final: "Final labels" };

// Every query that touches a book goes through this. On the public site it leaves out books that are not published.
const visible = (s) => (s.open ? "b.published = 1" : "1 = 1");
const all = async (s, sql, ...args) => (await s.db.prepare(sql).bind(...args).all()).results;
const first = (s, sql, ...args) => s.db.prepare(sql).bind(...args).first();
const number = (n) => Number(n).toLocaleString("en");
const pct = (n, of) => (of ? Math.round((100 * n) / of) : 0);
const level = (c) => (c && c !== "none" ? `${c} confidence` : "");
const at = (p) => `/wisdom/${p.book}/${p.chapter}/${p.verse}`;

async function layout(s, title, here, body) {
  const credits = await all(s, `SELECT c.* FROM credits c JOIN books b ON b.id = c.book WHERE ${visible(s)} ORDER BY c.position`);
  const nav = [["/wisdom", "Wisdom"], ["/wisdom/read", "Read"], ["/wisdom/ideas", "Ideas"], ["/wisdom/progress", "Progress"]];
  return html`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title><style>${css(style)}</style></head><body>
<a class="skip" href="#main">Skip to content</a>
${!s.open && html`<p class="private">Private preview. Only people you let sign in can see this.</p>`}
<header class="top"><a class="brand" href="/">Joe Dalton</a><nav aria-label="Main">${nav.map(([to, name]) => html`<a href="${to}"${name === here && css(' aria-current="page"')}>${name}</a>`)}</nav></header>
<main id="main">${body}</main>
<footer><div class="wrap"><h2>Sources and credits</h2>
${credits.map((c) => html`<p>${c.about}: <a href="${c.url}">${c.text}</a>, ${c.licence_url ? html`<a href="${c.licence_url}">${c.licence}</a>` : c.licence}.</p>`)}
<p>The findings are our own additions, made with AI. None of these publishers endorses this site.</p>
<p><a href="/impressum">Impressum</a> <a href="/privacy">Privacy</a></p></div></footer></body></html>`;
}

const original = (p, f, tag = "or") =>
  html`<p class="${tag}" lang="${p.language}" dir="${p.direction}">${p.text ? marked(p.text, f?.start, f?.length) : html`<span class="gap" lang="en" dir="ltr">${p.missing_note}</span>`}</p>`;

const badge = (t) => html`<span class="badge${t.status === "ai" ? " warn" : ""}">${STATUS[t.status]}${t.status === "checked" && ` by ${t.checked_by}, ${t.checked_on}`}</span>`;

export async function home(s) {
  const meta = Object.fromEntries((await all(s, "SELECT key, value FROM meta")).map((r) => [r.key, r.value]));
  const plan = await all(s, "SELECT * FROM plan ORDER BY position");
  const p = await first(s, `SELECT p.*, b.short, b.language, b.direction, b.missing_note FROM passages p JOIN books b ON b.id = p.book WHERE p.id = ? AND ${visible(s)}`, meta.featured_passage);
  const t = p && (await first(s, "SELECT t.text FROM translations t JOIN translators r ON r.id = t.translator WHERE t.passage = ? ORDER BY r.position LIMIT 1", p.id));
  const f = p && (await first(s, "SELECT * FROM findings WHERE passage = ? AND label = ? AND in_passing = 0", p.id, meta.featured_label));
  return layout(s, "What do the sacred books really share?", "Wisdom", html`
<div class="hero"><svg viewBox="0 0 1200 400" preserveAspectRatio="none" aria-hidden="true"><path fill="#a9bdcf" d="M0 250C90 190 130 210 210 150S330 200 420 170 560 60 640 90 760 190 850 160 1010 60 1080 110 1160 170 1200 150V400H0z"/><path fill="#c5d3df" d="M0 330C120 250 200 290 300 230S470 290 560 260 760 130 850 170 980 280 1060 250 1160 230 1200 250V400H0z"/><path fill="#E6EDF3" d="M0 390C180 320 320 370 500 330S860 270 960 320 1120 350 1200 330V400H0z"/></svg>
<div class="wrap two"><div><h1>What do the sacred books really share?</h1><p class="lead">We read them in their original languages, mark the ideas in them, and show you the exact words behind each finding.</p>
<p>${p && html`<a class="btn main" href="/wisdom/read">Read ${p.short}</a>`}<a class="btn" href="#funding">See what needs funding</a></p></div>
${p && html`<div class="panel">${original(p, f)}<p class="tr">${t?.text}</p><p class="src"><a href="${at(p)}">${p.short} ${p.ref}</a>${f && html`. Finding: ${f.name}`}</p></div>`}</div></div>
<section class="white" id="funding"><div class="wrap"><h2>What is done, and what still needs funding</h2>
${plan.map((x) => html`<div class="fund"><b>${x.title}</b><span class="status">${x.status}</span><span>${x.note}</span></div>`)}
${meta.support_url && html`<p><a class="btn main" href="${meta.support_url}">Support the next book</a></p>`}</div></section>
<section class="wrap three"><div><h3>What your money pays for</h3><p>The cost of having AI read the next book, twice over, and settle the differences.</p></div>
<div><h3>What it can’t buy</h3><p>Supporters don’t choose, change or preview the findings. Every tradition gets the same method.</p></div>
<div><h3>How far to trust it</h3><p>AI makes the labels, and they can be wrong. Confidence shows how far the AI readers agreed, not whether scholars would. Every finding shows the words it rests on, so you can judge for yourself.</p></div></section>`);
}

export async function read(s) {
  const rows = await all(s, `SELECT b.id, b.title, b.edition, p.chapter, SUM(p.text <> '') n, SUM(p.labels IN ('draft', 'final')) done
    FROM books b JOIN passages p ON p.book = b.id WHERE ${visible(s)} GROUP BY b.id, p.chapter ORDER BY b.position, p.chapter`);
  const books = Map.groupBy(rows, (r) => r.id);
  return layout(s, "Read", "Read", html`<div class="wrap"><h1>Read</h1>${books.size === 0 && html`<p>No book is open to read yet.</p>`}
${[...books.values()].map((cs) => html`<h2>${cs[0].title}</h2><p class="src">${cs[0].edition}. Darker chapters are labelled.</p>
<div class="chapters">${cs.map((c) => html`<a class="${c.done === c.n ? "full" : c.done ? "part" : ""}" href="/wisdom/${c.id}/${c.chapter}" aria-label="Chapter ${c.chapter}, ${c.done} of ${c.n} verses labelled">${c.chapter}</a>`)}</div>`)}</div>`);
}

export async function chapter(s, book, n) {
  const b = await first(s, `SELECT * FROM books b WHERE b.id = ? AND ${visible(s)}`, book);
  if (!b) return null;
  const [verses, found, last, trs] = await Promise.all([
    all(s, `SELECT p.*, t.text tr FROM passages p LEFT JOIN translations t ON t.passage = p.id
      AND t.translator = (SELECT id FROM translators WHERE id IN (SELECT translator FROM translations WHERE passage = p.id) ORDER BY position LIMIT 1)
      WHERE p.book = ? AND p.chapter = ? ORDER BY p.position`, book, +n),
    all(s, `SELECT f.id, f.passage, f.name FROM findings f JOIN passages p ON p.id = f.passage
      WHERE p.book = ? AND p.chapter = ? AND f.kind IN ('theme', 'rule') AND f.in_passing = 0 ORDER BY f.weight DESC, f.id`, book, +n),
    first(s, "SELECT MAX(chapter) n FROM passages WHERE book = ?", book),
    all(s, "SELECT DISTINCT r.* FROM translators r JOIN translations t ON t.translator = r.id JOIN passages p ON p.id = t.passage WHERE p.book = ? AND p.chapter = ? ORDER BY r.position LIMIT 1", book, +n),
  ]);
  if (!verses.length) return null;
  const by = Map.groupBy(found, (f) => f.passage);
  const step = html`<nav class="step" aria-label="Chapters">${+n > 1 && html`<a class="btn" href="/wisdom/${book}/${+n - 1}">Chapter ${+n - 1}</a>`}${+n < last.n && html`<a class="btn" href="/wisdom/${book}/${+n + 1}">Chapter ${+n + 1}</a>`}</nav>`;
  return layout(s, `${b.short} ${+n}`, "Read", html`<div class="wrap"><h1>${b.short} ${+n}</h1>
<p class="src">${b.edition}${trs.map((t) => html`, beside the ${t.name}. ${badge(t)}`)}</p>
${verses.map((v) => html`<article class="verse"><a class="num" href="${at(v)}" aria-label="${b.short} ${v.ref}">${v.verse}</a>${original({ ...v, ...b }, null, "or small")}<div><p class="tr">${v.tr}</p>
${by.has(v.id) && html`<p class="chips">${by.get(v.id).map((f) => html`<a href="${at(v)}?finding=${f.id}">${f.name}</a>`)}</p>`}</div></article>`)}${step}</div>`);
}

export async function passage(s, book, c, v) {
  const p = await first(s, `SELECT p.*, b.short, b.language, b.direction, b.edition, b.missing_note FROM passages p JOIN books b ON b.id = p.book
    WHERE p.book = ? AND p.chapter = ? AND p.verse = ? AND ${visible(s)}`, book, +c, +v);
  if (!p) return null;
  const [trs, found, near] = await Promise.all([
    all(s, "SELECT t.text, t.ref, r.* FROM translations t JOIN translators r ON r.id = t.translator WHERE t.passage = ? ORDER BY r.position", p.id),
    all(s, "SELECT * FROM findings WHERE passage = ? ORDER BY in_passing, CASE kind WHEN 'theme' THEN 0 WHEN 'rule' THEN 1 WHEN 'topic' THEN 2 ELSE 3 END, weight DESC, id", p.id),
    all(s, "SELECT book, chapter, verse, ref, position FROM passages WHERE book = ? AND position IN (?, ?) ORDER BY position", book, p.position - 1, p.position + 1),
  ]);
  const pick = found.find((f) => String(f.id) === s.query.get("finding")) ?? found.find((f) => f.start != null);
  const card = (f) => html`<li><a href="?finding=${f.id}"${f === pick && css(' aria-current="true"')}><b>${f.name}</b><small>${[KIND[f.kind], ["mention", "rule", "social"].includes(f.kind) ? f.detail : "", level(f.confidence)].filter(Boolean).join(", ")}</small></a></li>`;
  const main = found.filter((f) => !f.in_passing);
  const passing = found.filter((f) => f.in_passing);
  return layout(s, `${p.short} ${p.ref}`, "Read", html`<div class="wrap"><p><a href="/wisdom/${book}/${p.chapter}">${p.short} ${p.chapter}</a></p><h1>${p.short} ${p.ref}</h1>
<div class="two wide"><div><div class="panel pair"><div>${original(p, pick)}<p class="src">${p.edition}</p></div>
<div>${trs.map((t) => html`${badge(t)}<p class="tr">${t.text}</p><p class="src">${t.name}${t.ref && `, ${t.ref}`}</p>`)}</div></div>
${p.speaker && html`<p>Speaker: ${p.speaker}${level(p.speaker_confidence) && `, ${level(p.speaker_confidence)}`}${p.addressee && `. Speaking to: ${p.addressee}`}</p>`}
${p.note && html`<p class="note">${p.note}</p>`}
<nav class="step" aria-label="Verses">${near.map((x) => html`<a class="btn" href="${at(x)}">${p.short} ${x.ref}</a>`)}</nav></div>
<div><h2>Findings</h2>${p.text && html`<p class="src">${LABELS[p.labels]}${p.review ? ", marked for review" : ""}</p>`}${!p.text && html`<p class="src">None, because the verse is not in this edition.</p>`}
${pick && pick.start == null && pick.words && html`<p class="note">The words for this finding could not be placed in the text: ${pick.words}</p>`}
<ul class="finds">${main.map(card)}</ul>${pick?.label && html`<p><a href="/wisdom/ideas/${pick.label}">Follow “${pick.name}” through the books</a></p>`}
${passing.length > 0 && html`<h3>Said in passing</h3><ul class="finds">${passing.map(card)}</ul>`}${p.labels === "final" && html`<h3>What confidence means</h3>${CONFIDENCE}`}</div></div></div>`);
}

export async function ideas(s) {
  const rows = await all(s, `SELECT l.id, l.kind, l.name, l.grouping, COUNT(DISTINCT f.passage) n FROM labels l JOIN findings f ON f.label = l.id AND f.in_passing = 0
    JOIN passages p ON p.id = f.passage JOIN books b ON b.id = p.book WHERE ${visible(s)} GROUP BY l.id ORDER BY l.kind DESC, l.grouping, n DESC, l.name`);
  const block = (kind) => [...Map.groupBy(rows.filter((r) => r.kind === kind), (r) => r.grouping)].map(([g, ls]) => html`<div><h3>${g}</h3><ul class="plain">${ls.map((l) => html`<li><a href="/wisdom/ideas/${l.id}">${l.name}</a> <span class="src">${number(l.n)}</span></li>`)}</ul></div>`);
  return layout(s, "Follow an idea", "Ideas", html`<div class="wrap"><h1>Follow an idea</h1><p class="lead">Pick one to see every passage that carries it. The number is how many passages do.</p>
${rows.length === 0 && html`<p>No labels to show yet.</p>`}<h2>Themes</h2><div class="three">${block("theme")}</div><h2>Topics</h2><div class="three">${block("topic")}</div></div>`);
}

export async function idea(s, id) {
  const l = await first(s, "SELECT * FROM labels WHERE id = ?", id);
  const books = l ? await all(s, `SELECT b.id, b.title, b.short, SUM(p.labels IN ('draft', 'final')) labelled,
      SUM(EXISTS (SELECT 1 FROM findings f WHERE f.passage = p.id AND f.label = ? AND f.in_passing = 0)) n
    FROM books b JOIN passages p ON p.book = b.id WHERE ${visible(s)} GROUP BY b.id ORDER BY b.position`, id) : [];
  const shown = books.filter((b) => b.n);
  if (!shown.length) return null;
  const book = shown.find((b) => b.id === s.query.get("book")) ?? null;
  const total = book ? book.n : shown.reduce((a, b) => a + b.n, 0);
  const pages = Math.ceil(total / PER_PAGE);
  const page = Math.min(pages, Math.max(1, Number.parseInt(s.query.get("page"), 10) || 1));
  const rows = await all(s, `SELECT f.id finding, f.start, f.length, f.confidence, p.*, b.short, b.language, b.direction, b.missing_note,
      (SELECT t.text FROM translations t JOIN translators r ON r.id = t.translator WHERE t.passage = p.id ORDER BY r.position LIMIT 1) tr
    FROM findings f JOIN passages p ON p.id = f.passage JOIN books b ON b.id = p.book
    WHERE f.label = ?1 AND f.in_passing = 0 AND (?2 = '' OR b.id = ?2) AND ${visible(s)}
    GROUP BY p.id ORDER BY f.weight DESC, CASE f.confidence WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END, b.position, p.position LIMIT ?3 OFFSET ?4`,
    id, book?.id ?? "", PER_PAGE, (page - 1) * PER_PAGE);
  const link = (n) => `?${book ? `book=${book.id}&` : ""}page=${n}`;
  return layout(s, l.name, "Ideas", html`<div class="wrap"><p><a href="/wisdom/ideas">All ideas</a></p><h1>${l.name}</h1><p class="lead">${l.definition}</p>
<div class="two narrow"><div><h2>How often it appears</h2><p class="src">Share of each book’s labelled verses</p>
${books.filter((b) => b.labelled).map((b) => html`<div class="bar"><a href="?book=${b.id}">${b.short}</a><i><span style="width:${pct(b.n, b.labelled)}%"></span></i><b>${pct(b.n, b.labelled)}%</b></div>`)}
${book && shown.length > 1 && html`<p><a href="/wisdom/ideas/${id}">Show every book</a></p>`}</div>
<div><h2>${book ? `What ${book.short} says` : "What each book says"}</h2>${rows.map((r) => html`<article class="quote">${original(r, r, "or small")}<p class="tr">${r.tr}</p><p class="src"><a href="${at(r)}?finding=${r.finding}">${r.short} ${r.ref}</a>${level(r.confidence) && `, ${level(r.confidence)}`}${r.labels === "draft" && ", draft label"}</p></article>`)}
${pages > 1 && html`<nav class="step" aria-label="Pages">${page > 1 && html`<a class="btn" href="${link(page - 1)}">Previous</a>`}<span>Page ${page} of ${pages}</span>${page < pages && html`<a class="btn" href="${link(page + 1)}">Next</a>`}</nav>`}</div></div></div>`);
}

export async function progress(s) {
  const [books, domains, levels, history, meta] = await Promise.all([
    all(s, `SELECT b.id, b.title, b.short, SUM(p.text <> '') n, SUM(p.labels = 'draft') draft, SUM(p.labels = 'final') final, SUM(p.review) review
      FROM books b JOIN passages p ON p.book = b.id WHERE ${visible(s)} GROUP BY b.id ORDER BY b.position`),
    all(s, `SELECT l.grouping name, COUNT(*) n FROM findings f JOIN labels l ON l.id = f.label AND l.kind = 'theme' JOIN passages p ON p.id = f.passage JOIN books b ON b.id = p.book
      WHERE f.in_passing = 0 AND ${visible(s)} GROUP BY l.grouping ORDER BY n DESC`),
    all(s, `SELECT f.confidence name, COUNT(*) n FROM findings f JOIN passages p ON p.id = f.passage JOIN books b ON b.id = p.book
      WHERE f.kind IN ('theme', 'topic', 'rule') AND f.in_passing = 0 AND ${visible(s)} GROUP BY f.confidence ORDER BY CASE f.confidence WHEN 'high' THEN 0 WHEN 'medium' THEN 1 WHEN 'low' THEN 2 ELSE 3 END`),
    all(s, `SELECT h.*, b.short FROM history h JOIN books b ON b.id = h.book WHERE ${visible(s)} ORDER BY h.day DESC, b.position LIMIT 60`),
    first(s, "SELECT value FROM meta WHERE key = 'updated'"),
  ]);
  const most = Math.max(1, ...domains.map((d) => d.n));
  const sum = levels.reduce((a, x) => a + x.n, 0);
  return layout(s, "Progress", "Progress", html`<div class="wrap"><h1>Progress</h1><p class="src">Updated ${meta?.value}</p>
${books.map((b) => html`<section class="book"><h2>${b.title}</h2><p class="big">${number(b.draft + b.final)} <span>of ${number(b.n)} verses labelled</span></p>
<div class="meter"><span class="final" style="width:${(100 * b.final) / b.n}%"></span><span class="draft" style="width:${(100 * b.draft) / b.n}%"></span></div>
<p>${number(b.final)} final, ${number(b.draft)} draft, ${number(b.review)} marked for review. <a href="/wisdom/read">See the chapters</a></p></section>`)}
<div class="two even"><section><h2>Which ideas come up</h2><p class="src">Number of theme findings</p>${domains.map((d) => html`<div class="bar long"><span>${d.name}</span><i><span style="width:${pct(d.n, most)}%"></span></i><b>${number(d.n)}</b></div>`)}</section>
<section><h2>How sure the labels are</h2><p class="src">Themes, topics and rules together</p>${levels.map((x) => html`<div class="bar long"><span>${level(x.name) || "not compared yet"}</span><i><span style="width:${pct(x.n, sum)}%"></span></i><b>${pct(x.n, sum)}%</b></div>`)}
${books.some((b) => b.final) && CONFIDENCE}<h2>History</h2><table><thead><tr><th>Day</th><th>Book</th><th>Labelled</th><th>To review</th></tr></thead><tbody>${history.map((h) => html`<tr><td>${h.day}</td><td>${h.short}</td><td>${number(h.labelled)} of ${number(h.passages)}</td><td>${number(h.review)}</td></tr>`)}</tbody></table></section></div></div>`);
}

export const notFound = (s) => layout(s, "Not found", "", html`<div class="wrap"><h1>This page doesn’t exist</h1><p><a class="btn" href="/wisdom">Back to Wisdom</a></p></div>`);
