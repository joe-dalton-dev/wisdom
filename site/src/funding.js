import { fundedMap } from "./collection.js";
import { css, html } from "./html.js";
import { place } from "./texts.js";

// Costs are never stored for a text that is not labelled yet: they are worked out here from its length and the rates in
// `meta`, so one changed row or rate shows up in every total at once.
const all = async (s, sql, ...args) => (await s.db.prepare(sql).bind(...args).all()).results;
const number = (n) => Number(n).toLocaleString("en");
const plural = (n, word) => `${number(n)} ${word}${n === 1 ? "" : "s"}`;
const STATUS = { done: "Labelled", running: "Being labelled", next: "Prepared", "": "Needs funding" };
// Cents. A closer estimate for one book, where we have one, takes the place of the one from its length.
const cost = (key) => `COALESCE(c.cents, c.words * (SELECT value FROM meta WHERE key = '${key}') / 1000.0)`;
const LOW = cost("cost_low"), HIGH = cost("cost_high");
// An empty row still gives sums, so COALESCE keeps them numbers.
const SUMS = `COUNT(*) texts, SUM(c.words) words, COALESCE(SUM(CASE WHEN c.status IN ('done', 'running') THEN c.words END), 0) funded_words, SUM(c.status = 'done') done, SUM(c.status = 'running') running, COALESCE(SUM(CASE WHEN c.status = 'done' THEN c.cents END), 0) spent,
  COALESCE(SUM(CASE WHEN c.status = 'running' THEN ${LOW} END), 0) running_low, COALESCE(SUM(CASE WHEN c.status = 'running' THEN ${HIGH} END), 0) running_high,
  COALESCE(SUM(CASE WHEN c.status IN ('next', '') THEN ${LOW} END), 0) open_low, COALESCE(SUM(CASE WHEN c.status IN ('next', '') THEN ${HIGH} END), 0) open_high`;

const facts = async (s) => Object.fromEntries((await all(s, "SELECT key, value FROM meta")).map((r) => [r.key, r.value]));
const bill = (cents) => `$${(cents / 100).toLocaleString("en", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
/** Whole dollars up to $100, then two figures: the estimate is no finer than that. */
const round = (d) => { const unit = d < 100 ? 1 : 10 ** (Math.floor(Math.log10(d)) - 1); return Math.round(d / unit) * unit; };
export function range(low, high) {
  if (high < 100) return "under $1";
  const [x, y] = [round(Math.max(low / 100, 1)), round(high / 100)];
  return x === y ? `about $${number(x)}` : `$${number(x)} to $${number(y)}`;
}
const tag = (status) => html`<span class="status s-${status || "open"}">${STATUS[status]}</span>`;
const price = (c) => (c.status === "done" ? bill(c.cents) : range(c.low, c.high));
const length = (n) => `${number(n < 1000 ? n : n < 100_000 ? Math.round(n / 100) * 100 : Math.round(n / 1000) * 1000)} words`;

/** The core list on the first page, one row for each of its parts. */
export async function goals(s, shelf) {
  const rows = await all(s, `SELECT g.name, ${SUMS} FROM goals g JOIN corpus c ON c.goal = g.id AND c.goal > 0 WHERE ?1 = '' OR g.shelf = ?1 GROUP BY g.id ORDER BY g.id`, shelf);
  if (!rows.length) return null;
  const state = (g) => (g.done === g.texts ? "done" : g.running ? "running" : "");
  const says = (g) => [
    g.done > 0 && (g.done === g.texts ? `All labelled, for ${bill(g.spent)}.` : `${g.done} of ${g.texts} labelled, for ${bill(g.spent)}.`),
    g.running > 0 && `${g.running} being labelled now, ${range(g.running_low, g.running_high)}.`,
    g.open_high > 0 && `${g.done || g.running ? "Still needed: " : `${plural(g.texts, "text")}, `}${range(g.open_low, g.open_high)}.`,
  ].filter(Boolean).join(" ");
  const sum = (key) => rows.reduce((n, g) => n + g[key], 0);
  return html`${rows.map((g) => html`<div class="fund"><b>${g.name}</b>${tag(state(g))}<span>${says(g)}</span></div>`)}
<p class="total">Still needed for this list: <b>${range(sum("open_low"), sum("open_high"))}</b></p><p class="src">Estimates, from what the finished books cost. The list is our suggestion of where to start.</p>
<p><a class="btn main" href="/wisdom/funding">See every book and its cost</a></p>`;
}

const book = (c) => html`<details class="text"><summary><span>${c.title}</span>${tag(c.status)}<b>${price(c)}</b></summary>
<p>${c.author && c.author !== c.collection && `${c.author}. `}${c.language}, about ${length(c.words)} in English. <a href="/wisdom/funding/${c.tradition}/${c.id}">Page for this book</a></p></details>`;

const sumLine = (g) => {
  const open = range(g.open_low, g.open_high);
  return [g.done > 0 && `${g.done} labelled`, g.running > 0 && `${g.running} being labelled`, g.open_high > 0 && (g.done || g.running ? `${open} still needed` : open)].filter(Boolean).join(", ");
};

/** The core list and the whole collection, each opening down to single books with their cost. ?open= names a tradition to open in the collection ("all" for none of them), ?genre= one of its subgenres. */
export async function funding(s, layout) {
  const open = s.query.get("open") ?? "", asked = s.query.get("genre") ?? "";
  const [m, traditions, books, [core], picked, groups, funded] = await Promise.all([
    facts(s),
    all(s, `SELECT t.id, t.name, ${SUMS} FROM traditions t JOIN corpus c ON c.tradition = t.id GROUP BY t.id ORDER BY t.position`),
    all(s, `SELECT c.tradition, c.id, c.collection, c.title, c.author, c.language, c.words, c.status, c.cents, c.genre, ${LOW} low, ${HIGH} high FROM corpus c WHERE c.tradition = ? ORDER BY c.collection = 'Other works', c.collection, c.title`, open),
    all(s, `SELECT ${SUMS} FROM corpus c WHERE c.goal > 0`),
    all(s, `SELECT g.id part, g.name part_name, c.tradition, c.id, c.collection, c.title, c.author, c.language, c.words, c.status, c.cents, ${LOW} low, ${HIGH} high FROM goals g JOIN corpus c ON c.goal = g.id AND c.goal > 0 JOIN traditions t ON t.id = c.tradition ORDER BY g.id, t.position, c.collection = 'Other works', c.collection, c.title`),
    all(s, `SELECT c.tradition, c.genre, g.name, ${SUMS} FROM corpus c JOIN subgenres g ON g.tradition = c.tradition AND g.id = c.genre GROUP BY c.tradition, c.genre ORDER BY g.position`),
    all(s, "SELECT c.tradition, c.id, c.title FROM corpus c JOIN subgenres g ON g.tradition = c.tradition AND g.id = c.genre WHERE c.status IN ('done', 'running') ORDER BY g.position, c.title"),
  ]);
  const only = groups.find((g) => g.tradition === open && g.genre === asked);
  const listed = only ? books.filter((c) => c.genre === only.genre) : books;
  if (!traditions.length) return null;
  const whole = traditions.reduce((a, t) => Object.fromEntries(Object.entries(a).map(([k, v]) => [k, v + t[k]])), { texts: 0, done: 0, running: 0, spent: 0, running_low: 0, running_high: 0, open_low: 0, open_high: 0 });
  const fact = (name, value) => html`<span class="fact"><small>${name}</small> ${value}</span>`;
  const list = (name, g, opened, body) => html`<details class="list"${opened && css(" open")}><summary><span class="name">${name}</span>${fact("Texts", number(g.texts))}${fact("Labelled", g.done ? `${g.done}, for ${bill(g.spent)}` : "None")}${fact("Being labelled", g.running ? `${g.running}, ${range(g.running_low, g.running_high)}` : "None")}${fact("Still needed", range(g.open_low, g.open_high))}</summary><div class="tree">${body}</div></details>`;
  const left = (key) => Number(m[`left_out:${key}`] ?? 0);
  const shelf = (name, rows) => {
    const sum = { done: 0, running: 0, open_low: 0, open_high: 0 };
    for (const c of rows) {
      if (c.status === "done") sum.done++;
      else if (c.status === "running") sum.running++;
      else { sum.open_low += c.low; sum.open_high += c.high; }
    }
    return html`<details><summary><span>${name}</span><small>${plural(rows.length, "text")}</small><b>${sumLine(sum)}</b></summary>${rows.map(book)}</details>`;
  };
  return layout(s, "What each book costs", "Funding", html`<div class="wrap"><h1>What each book costs</h1><p class="lead">Every text in the collection, and what it would cost to have AI read it twice and settle the differences.</p>
<div class="lists">${list("Core list", core, false, html`<p class="src">Open a part of the list, then a book.</p><div class="leaves">${[...Map.groupBy(picked, (c) => c.part).values()].map((rows) => shelf(rows[0].part_name, rows))}</div>`)}
${list("Whole collection", whole, open !== "", html`<p class="src">Open a tradition, then an author or collection, then a book. Each book has a page of its own that you can share.</p>${traditions.map((t) => html`<section id="${t.id}"><a class="branch" href="/wisdom/funding?open=${t.id === open ? "all" : t.id}#${t.id}" aria-expanded="${String(t.id === open)}"><span>${t.name}</span><small>${plural(t.texts, "text")}</small><b>${sumLine(t)}</b></a>
${t.id === open && html`<div class="leaves">${only && html`<p class="only">Only ${only.name}, ${plural(only.texts, "text")}. <a href="/wisdom/funding?open=${t.id}#${t.id}">Show all of ${t.name}</a></p>`}${[...Map.groupBy(listed, (c) => c.collection).values()].map((rows) => shelf(rows[0].collection, rows))}</div>`}</section>`)}`)}</div>
<p class="read">The core list is our suggested goal: founding texts of the large traditions, read in their original languages. We don’t aim to fund the whole collection. Much of it is later commentary and folklore, and books can be picked from it one at a time.</p>
${fundedMap({ traditions, groups, funded, note: m.funded_note, bill, range })}
<h2>Where the figures come from</h2><p class="read">${m.cost_note} We use ${bill(m.cost_low)} to ${bill(m.cost_high)}, and count every text by its length in English, because a word of Chinese and a word of Greek are not the same amount of reading. Lengths come from a program, not a person, so a single book can be off by a third or more. Only Greek has been tried so far.</p>
<p class="read">We left out ${number(left("translation"))} translations whose original we hold, since we read the original, ${number(left("copy"))} second copies, ${number(left("broken"))} files that are damaged, cut short or hold the wrong book, and ${number(left("reference"))} reference works. Where we hold only a translation, that is what would be read, until we find the original.</p></div>`);
}

/** One book: what it is, what it costs and where it stands. The address to share when asking for its funding. */
export async function fund(s, layout, tradition, id) {
  const [m, where, [c]] = await Promise.all([facts(s), place(s, tradition, id), all(s, `SELECT c.*, ${LOW} low, ${HIGH} high, t.name place, b.published, (SELECT MIN(chapter) FROM passages p WHERE p.book = b.id) chapter
    FROM corpus c JOIN traditions t ON t.id = c.tradition LEFT JOIN books b ON b.id = c.book WHERE c.tradition = ? AND c.id = ?`, tradition, id)]);
  if (!c) return null;
  const readable = c.chapter != null && (s.books ? s.books.includes(c.book) : !s.open || c.published === 1);
  const wanted = !["done", "running"].includes(c.status);
  const link = /^https:\/\//.test(c.source);
  return layout(s, c.title, "Funding", html`<div class="wrap"><p><a href="/wisdom/funding?open=${c.tradition}#${c.tradition}">${c.place}</a></p><h1 class="long">${c.title}</h1>
<p class="lead">${c.author || c.collection}</p><div class="two"><div class="panel"><p>${tag(c.status)}</p><p class="big">${price(c)}</p>
<p>${c.status === "done" ? "What it cost to label." : "What it would cost to label. This is an estimate."}</p>${c.note && html`<p class="src">${c.note}</p>`}
${readable && html`<p><a class="btn main" href="/wisdom/${c.book}/${c.chapter}">Read it here</a></p>`}
${!readable && where && html`<p>${where.withheld ? html`<a href="/wisdom/texts/${where.slug}">About the copy we hold</a>` : html`<a class="btn main" href="/wisdom/texts/${where.slug}${where.first > 1 && `/${where.first}`}">Read the text</a>`}</p>`}
${wanted && (m.support_url ? html`<p><a class="btn main" href="${m.support_url}">Fund this book</a></p>` : html`<p class="note">Donations are not open yet.</p>`)}</div>
<div><h2>About this text</h2><dl class="refs"><dt>Read in</dt><dd>${c.language}</dd><dt>Length</dt><dd>About ${length(c.words)} in English</dd><dt>Collection</dt><dd>${c.collection}</dd>
${c.edition && html`<dt>Edition</dt><dd>${c.edition}</dd>`}<dt>Copy from</dt><dd>${link ? html`<a href="${c.source}">${new URL(c.source).hostname}</a>` : c.source || "Not known"}</dd><dt>Rights</dt><dd>${c.rights || "Not known"}</dd></dl></div></div>
<h2 class="after">What the money pays for</h2><p class="read">Two AI readers go through the text on their own, and a third settles where they differ. Every finding shows the words it rests on. Supporters don’t choose, change or preview the findings.</p></div>`);
}
