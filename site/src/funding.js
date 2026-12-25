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
const RAISED = "COALESCE((SELECT r.cents FROM raised r WHERE r.tradition = c.tradition AND r.id = c.id), 0)";
/** Books that cost at least this many cents can be paid for in parts, so they show how much is raised. */
const LARGE = 2500, SHOWN = 12;
// An empty row still gives sums, so COALESCE keeps them numbers.
const SUMS = `COUNT(*) texts, SUM(c.words) words, COALESCE(SUM(CASE WHEN c.status IN ('done', 'running') THEN c.words END), 0) funded_words, SUM(c.status = 'done') done, SUM(c.status = 'running') running, COALESCE(SUM(CASE WHEN c.status = 'done' THEN c.cents END), 0) spent,
  COALESCE(SUM(CASE WHEN c.status = 'running' THEN ${LOW} END), 0) running_low, COALESCE(SUM(CASE WHEN c.status = 'running' THEN ${HIGH} END), 0) running_high,
  COALESCE(SUM(CASE WHEN c.status IN ('next', '') THEN ${LOW} END), 0) open_low, COALESCE(SUM(CASE WHEN c.status IN ('next', '') THEN ${HIGH} END), 0) open_high`;

/** The rule for everyone who pays for a book: on the funding page, the first page and the page of every book. */
export const RULE = "Funders get credit, but no say in the findings. We thank them by name on the book’s page, if they wish. They don’t choose, change or preview what we find.";
/** Where anyone can check the work: the public repository. */
const REPO = "https://github.com/joe-dalton-dev/wisdom";
const WORK = html`<p class="read">You can check how we work. The programs, the instructions for the AI readers and the list of ideas they look for are public, in <a href="${REPO}">our GitHub repository</a>.</p>`;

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

/** How much of a larger book is paid for, against the upper end of its estimate. Smaller books show it once something is raised. */
const tracker = (c) => {
  if (["done", "running"].includes(c.status) || !(c.raised > 0 || c.high >= LARGE)) return null;
  const goal = round(c.high / 100) * 100, left = goal - c.raised;
  const paid = c.raised % 100 ? bill(c.raised) : `$${number(c.raised / 100)}`;
  return html`<span class="raised"><i aria-hidden="true"><i style="--share:${Math.min(100, (100 * c.raised) / goal).toFixed(1)}%"></i></i><span>${paid} raised of about $${number(goal / 100)}</span> <span>${left > 0 ? `$${number(Math.ceil(left / 100))} to go` : "Fully funded"}</span></span>`;
};

const book = (c) => html`<details class="text"><summary><span>${c.title}</span>${tag(c.status)}<b>${price(c)}</b>${tracker(c)}</summary>
<p>${c.author && c.author !== c.collection && `${c.author}. `}${c.language}, about ${length(c.words)} in English. <a href="/wisdom/funding/${c.tradition}/${c.id}">Page for this book</a></p></details>`;

const sumLine = (g) => {
  const open = range(g.open_low, g.open_high);
  return [g.done > 0 && `${g.done} labelled`, g.running > 0 && `${g.running} being labelled`, g.open_high > 0 && (g.done || g.running ? `${open} still needed` : open)].filter(Boolean).join(", ");
};

/** The core list and the whole collection, each opening down to single books with their cost. `shelf` is the tab of the first page, '' for all.
 *  Only the open tradition brings its books along; `href(id)` is the address that opens another. ?genre= shows one of its subgenres. */
async function lists(s, { shelf = "", href, unfolded = false }) {
  const open = s.query.get("open") ?? "", asked = s.query.get("genre") ?? "";
  const COLUMNS = `c.tradition, c.id, c.collection, c.title, c.author, c.language, c.words, c.status, c.cents, c.genre, ${LOW} low, ${HIGH} high, ${RAISED} raised`;
  const [traditions, books, [core], picked, [only]] = await Promise.all([
    all(s, `SELECT t.id, t.name, ${SUMS} FROM traditions t JOIN corpus c ON c.tradition = t.id WHERE ?1 = '' OR t.shelf = ?1 GROUP BY t.id ORDER BY t.position`, shelf),
    all(s, `SELECT ${COLUMNS} FROM corpus c WHERE c.tradition = ? ORDER BY c.collection = 'Other works', c.collection, c.title`, open),
    all(s, `SELECT ${SUMS} FROM corpus c JOIN goals g ON g.id = c.goal WHERE c.goal > 0 AND (?1 = '' OR g.shelf = ?1)`, shelf),
    all(s, `SELECT g.id part, g.name part_name, ${COLUMNS} FROM goals g JOIN corpus c ON c.goal = g.id AND c.goal > 0 JOIN traditions t ON t.id = c.tradition WHERE ?1 = '' OR g.shelf = ?1
      ORDER BY g.id, t.position, c.collection = 'Other works', c.collection, c.title`, shelf),
    all(s, "SELECT g.id genre, g.name, COUNT(*) texts FROM subgenres g JOIN corpus c ON c.tradition = g.tradition AND c.genre = g.id WHERE g.tradition = ? AND g.id = ? GROUP BY g.id", open, asked),
  ]);
  if (!traditions.length) return null;
  const listed = only ? books.filter((c) => c.genre === only.genre) : books;
  const whole = traditions.reduce((a, t) => Object.fromEntries(Object.entries(a).map(([k, v]) => [k, v + t[k]])), { texts: 0, done: 0, running: 0, spent: 0, running_low: 0, running_high: 0, open_low: 0, open_high: 0 });
  const fact = (name, value) => html`<span class="fact"><small>${name}</small> ${value}</span>`;
  const list = (name, g, opened, body) => html`<details class="list"${opened && css(" open")}><summary><span class="name">${name}</span>${fact("Texts", number(g.texts))}${fact("Labelled", g.done ? `${g.done}, for ${bill(g.spent)}` : "None")}${fact("Being labelled", g.running ? `${g.running}, ${range(g.running_low, g.running_high)}` : "None")}${fact("Still needed", g.open_high ? range(g.open_low, g.open_high) : "Nothing")}</summary><div class="tree">${body}</div></details>`;
  const part = (name, rows) => {
    const sum = { done: 0, running: 0, open_low: 0, open_high: 0 };
    for (const c of rows) {
      if (c.status === "done") sum.done++;
      else if (c.status === "running") sum.running++;
      else { sum.open_low += c.low; sum.open_high += c.high; }
    }
    return html`<details><summary><span>${name}</span><small>${plural(rows.length, "text")}</small><b>${sumLine(sum)}</b></summary>${rows.map(book)}</details>`;
  };
  return html`<div class="lists">${core.texts > 0 && list("Core list", core, unfolded, html`<p class="src">Open a part of the list, then a book.</p><div class="leaves">${[...Map.groupBy(picked, (c) => c.part).values()].map((rows) => part(rows[0].part_name, rows))}</div>`)}
${list("Whole collection", whole, unfolded || open !== "", html`<p class="src">Open a tradition, then an author or collection, then a book. Each book has a page of its own that you can share.</p>${traditions.map((t) => html`<section id="${t.id}"><a class="branch" href="${href(t.id === open ? "all" : t.id)}#${t.id}" aria-expanded="${String(t.id === open)}"><span>${t.name}</span><small>${plural(t.texts, "text")}</small><b>${sumLine(t)}</b></a>
${t.id === open && html`<div class="leaves">${only && html`<p class="only">Only ${only.name}, ${plural(only.texts, "text")}. <a href="${href(t.id)}#${t.id}">Show all of ${t.name}</a></p>`}${[...Map.groupBy(listed, (c) => c.collection).values()].map((rows) => part(rows[0].collection, rows))}</div>`}</section>`)}`)}</div>`;
}

/** What people can do today. Only ways that work: everything sent in goes to a person, by email or on GitHub. */
function ways(s, support) {
  const email = s.contact; // the site's own address, not the one in the Impressum
  const write = (subject, name) => (email ? html`<a class="btn" href="mailto:${email}?subject=${encodeURIComponent(subject)}">${name}</a>` : html`<a class="btn" href="${REPO}/discussions">Write to us on GitHub</a>`);
  const way = (name, what, button) => html`<div><h2>${name}</h2><p>${what}</p><p>${button}</p></div>`;
  return html`<section class="white"><div class="wrap"><h1>Get involved</h1><p class="lead">You don’t have to be a scholar to help. Pick what suits you, and we check everything people send in before it appears here.</p><p class="read">First Scrolls is the work of one person, so every bit of help counts. <a href="/wisdom/about">Who’s behind First Scrolls</a></p><div class="ways">
${way("Check a translation", html`Do you read Greek, Latin or another language of these texts? AI made our own translations, and they need people to check them. <a href="${REPO}/blob/main/docs/guide-reviewer.md">What a reviewer does</a>`, write("I can check translations", "Offer to check"))}
${way("Report a mistake", "Is a word wrong, a credit missing, or an idea marked where it doesn’t belong? Tell us the book and the passage, and your source if you have one.", write("A mistake on First Scrolls", "Report a mistake"))}
${way("Find a translator’s dates", "We can’t show hundreds of texts in Europe until we know who translated them and when that person died. If you like looking things up, we can send you names.", write("I can look up translators", "Offer to look"))}
${way("Correct a scan", "Some originals come from scans that a program read, with many wrong letters. If you know the script, you can compare the words with the printed page.", write("I can correct scans", "Offer to correct"))}
${way("Label part of a book with your own Claude", "If you have a paid Claude plan and Claude Code on your computer, you can run a part of a book through the same steps we use and send us the result. You don’t need to read Greek. We check every file before using it.", html`<a class="btn" href="${REPO}/blob/main/kit/README.md">Read how it works</a>`)}
${way("Work on the code", "The programs and the instructions for the AI readers are public. If you write code, you can suggest a change.", html`<a class="btn" href="${REPO}/blob/main/docs/guide-developer.md">Read the developer guide</a>`)}
${way("Fund a book", support ? "Every book has its own page with what it costs to read." : "Donations are not open yet. You can already see what each book would cost.", html`<a class="btn" href="#funding">See what each book costs</a>`)}</div>
${email && html`<p>If a button doesn’t open your email, write to <a href="mailto:${email}">${email}</a>.</p>`}
<p class="read">People of every faith, and of none, are welcome to help. We talk about the texts here, and we don’t debate whose belief is right.</p></div></section>`;
}

/** What is done and what still needs funding, for the first page: the lists of the funding page, unfolded to their first level. */
export async function costs(s, shelf) {
  const tree = await lists(s, { shelf, unfolded: true, href: (id) => `/wisdom?${shelf && `texts=${shelf}&`}open=${id}` });
  return tree && html`${tree}<p class="src">Estimates, from what the finished books cost. The core list is our suggestion of where to start.</p>
${WORK}
<p><a class="btn main" href="/wisdom/get-involved#funding">How we work out the costs</a></p>`;
}

/** "Get involved": the ways to help, then what each book costs. ?open= names a tradition to open in the collection ("all" for none of them), ?genre= one of its subgenres. */
export async function funding(s, layout) {
  const [m, tree, traditions, groups, funded, large] = await Promise.all([
    facts(s),
    lists(s, { href: (id) => `/wisdom/get-involved?open=${id}` }),
    all(s, `SELECT t.id, t.name, ${SUMS} FROM traditions t JOIN corpus c ON c.tradition = t.id GROUP BY t.id ORDER BY t.position`),
    all(s, `SELECT c.tradition, c.genre, g.name, ${SUMS} FROM corpus c JOIN subgenres g ON g.tradition = c.tradition AND g.id = c.genre GROUP BY c.tradition, c.genre ORDER BY g.position`),
    all(s, "SELECT c.tradition, c.id, c.title FROM corpus c JOIN subgenres g ON g.tradition = c.tradition AND g.id = c.genre WHERE c.status IN ('done', 'running') ORDER BY g.position, c.title"),
    all(s, `SELECT c.tradition, c.id, c.title, c.status, ${HIGH} high, ${RAISED} raised FROM corpus c WHERE c.status IN ('next', '') AND ((c.goal > 0 AND ${HIGH} >= ${LARGE}) OR ${RAISED} > 0) ORDER BY 1.0 * ${RAISED} / ${HIGH} DESC, ${HIGH} DESC LIMIT ${SHOWN}`),
  ]);
  if (!tree) return null;
  const left = (key) => Number(m[`left_out:${key}`] ?? 0);
  return layout(s, "Get involved", "Get involved", html`${ways(s, m.support_url)}<div class="wrap" id="funding"><h2>What each book costs</h2><p class="lead">Every text in the collection, and what it would cost to have AI read it twice and settle the differences.</p>
<div class="panel rule"><h3>What funding can’t buy</h3><p>${RULE} That matters most with sacred texts, and every tradition gets the same method.</p>${WORK}</div>
${tree}
<p class="read">The core list is our suggested goal: founding texts of the large traditions, read in their original languages. We don’t aim to fund the whole collection. Much of it is later commentary and folklore, and books can be picked from it one at a time.</p>
${large.length > 0 && html`<h3 class="after">Larger books, funded in parts</h3><p class="read">A long book doesn’t need one funder. Each bar shows what has been raised for it, and a book can be labelled once it is paid for.${!m.support_url && " Donations are not open yet, so nothing can be given today."}</p>
<div class="trackers">${large.map((c) => html`<a href="/wisdom/funding/${c.tradition}/${c.id}"><b>${c.title}</b>${tracker(c)}</a>`)}</div>
<p class="src">These are from the core list. Every other book that costs $${LARGE / 100} or more has a bar too, in the lists above.</p>`}
${fundedMap({ traditions, groups, funded, note: m.funded_note, bill, range })}
<h3 class="after">Where the figures come from</h3><p class="read">${m.cost_note} We use ${bill(m.cost_low)} to ${bill(m.cost_high)}, and count every text by its length in English, because a word of Chinese and a word of Greek are not the same amount of reading. Lengths come from a program, not a person, so a single book can be off by a third or more. Only Greek has been tried so far.</p>
<p class="read">We left out ${number(left("translation"))} translations whose original we hold, since we read the original, ${number(left("copy"))} second copies, ${number(left("broken"))} files that are damaged, cut short or hold the wrong book, and ${number(left("reference"))} reference works. Where we hold only a translation, that is what would be read, until we find the original.</p></div>`);
}

/** One book: what it is, what it costs and where it stands. The address to share when asking for its funding. */
export async function fund(s, layout, tradition, id) {
  const [m, where, [c]] = await Promise.all([facts(s), place(s, tradition, id), all(s, `SELECT c.*, ${LOW} low, ${HIGH} high, ${RAISED} raised, t.name place, b.published, (SELECT MIN(chapter) FROM passages p WHERE p.book = b.id) chapter
    FROM corpus c JOIN traditions t ON t.id = c.tradition LEFT JOIN books b ON b.id = c.book WHERE c.tradition = ? AND c.id = ?`, tradition, id)]);
  if (!c) return null;
  const readable = c.chapter != null && (s.books ? s.books.includes(c.book) : !s.open || c.published === 1);
  const wanted = !["done", "running"].includes(c.status);
  const link = /^https:\/\//.test(c.source);
  return layout(s, c.title, "Get involved", html`<div class="wrap"><p><a href="/wisdom/get-involved?open=${c.tradition}#${c.tradition}">${c.place}</a></p><h1 class="long">${c.title}</h1>
<p class="lead">${c.author || c.collection}</p><div class="two"><div class="panel"><p>${tag(c.status)}</p><p class="big">${price(c)}</p>
<p>${c.status === "done" ? "What it cost to label." : "What it would cost to label. This is an estimate."}</p>${tracker(c)}${c.note && html`<p class="src">${c.note}</p>`}
${readable && html`<p><a class="btn main" href="/wisdom/${c.book}/${c.chapter}">Read it here</a></p>`}
${!readable && where && html`<p>${where.withheld ? html`<a href="/wisdom/texts/${where.slug}">About the copy we hold</a>` : html`<a class="btn main" href="/wisdom/texts/${where.slug}${where.first > 1 && `/${where.first}`}">Read the text</a>`}</p>`}
${wanted && (m.support_url ? html`<p><a class="btn main" href="${m.support_url}">Fund this book</a></p>` : html`<p class="note">Donations are not open yet.</p>`)}</div>
<div><h2>About this text</h2><dl class="refs"><dt>Read in</dt><dd>${c.language}</dd><dt>Length</dt><dd>About ${length(c.words)} in English</dd><dt>Collection</dt><dd>${c.collection}</dd>
${c.edition && html`<dt>Edition</dt><dd>${c.edition}</dd>`}<dt>Copy from</dt><dd>${link ? html`<a href="${c.source}">${new URL(c.source).hostname}</a>` : c.source || "Not known"}</dd><dt>Rights</dt><dd>${c.rights || "Not known"}</dd></dl></div></div>
<h2 class="after">What the money pays for</h2><p class="read">Two AI readers go through the text on their own, and a third settles where they differ. Every finding shows the words it rests on.</p><p class="read">${RULE}</p></div>`);
}
