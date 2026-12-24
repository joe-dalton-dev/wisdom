// Two pictures of the whole collection, drawn on the server with plain links and no script: which subgenres it holds
// (a bar for each, by number of texts), and how much of it is funded (a square for every text).
import { css, html } from "./html.js";

const cut = (n) => Math.round(n * 10) / 10;
const sum = (xs, f) => xs.reduce((a, x) => a + f(x), 0);
const number = (n) => Number(n).toLocaleString("en");
const texts = (n) => `${number(n)} text${n === 1 ? "" : "s"}`;
export const section = (tradition, genre) => `/wisdom/funding?open=${tradition}${genre ? `&genre=${genre}` : ""}#${tradition}`;

const SHELF = { religious: "Religious", philosophical: "Philosophical" };

/** One line of the chart: the name on its bar, and the count. Every bar has the same scale. */
const bar = (name, n, most) => html`<span class="bar" style="--share:${cut((100 * n) / most)}%"><span>${name}</span><b>${number(n)}</b></span>`;

/** What the collection holds, for the first page: every subgenre by name, under its tradition. `shelf` is the tab, '' for all. */
export async function subgenres(s, shelf) {
  const rows = (await s.db.prepare(`SELECT t.id, t.name, t.shelf, g.id genre, g.name genre_name, COUNT(*) n FROM corpus c JOIN traditions t ON t.id = c.tradition JOIN subgenres g ON g.tradition = c.tradition AND g.id = c.genre
    WHERE ?1 = '' OR t.shelf = ?1 GROUP BY t.id, g.id ORDER BY t.position, n DESC, g.position`).bind(shelf).all()).results;
  if (!rows.length) return null;
  const traditions = [...Map.groupBy(rows, (r) => r.id).values()].map((gs) => ({ ...gs[0], n: sum(gs, (g) => g.n), genres: gs }));
  const [most, largest] = [rows, traditions].map((xs) => Math.max(...xs.map((x) => x.n)));
  const shelves = [...new Set(traditions.map((t) => t.shelf))];
  const list = (t) => html`<ul>${t.genres.map((g) => html`<li><a href="${section(t.id, g.genre)}">${bar(g.genre_name, g.n, most)}</a></li>`)}</ul>`;
  // A wide screen shows everything at once; on a phone each tradition opens to its subgenres.
  return html`<p class="src">${texts(sum(traditions, (t) => t.n))} in ${rows.length} subgenres. A longer bar means more texts. Choose one to see its books.${shelves.length > 1 && html`<span class="keys">${shelves.map((k) => html`<i class="key square ${k}"></i>${SHELF[k]}`)}</span>`}</p>
<div class="genres onlywide">${traditions.map((t) => html`<div class="${t.shelf}"><h3>${t.name} <small>${number(t.n)}</small></h3>${list(t)}</div>`)}</div>
<div class="genres onlytall">${traditions.map((t) => html`<details class="${t.shelf}"><summary>${bar(t.name, t.n, largest)}</summary>${list(t)}</details>`)}</div>`;
}

const PITCH = 9; // a square of 8 and a gap of 1

/** One tradition as a patch of squares, a square for each text, the funded ones first. */
function patch(t, funded) {
  const cols = Math.min(36, Math.max(6, Math.ceil(Math.sqrt(t.texts * 1.8)))), rows = Math.ceil(t.texts / cols), full = Math.floor(t.texts / cols), over = t.texts % cols;
  const [w, h] = [cols * PITCH, rows * PITCH], paid = t.done + t.running;
  const place = (i) => css(`x="${(i % cols) * PITCH}" y="${Math.floor(i / cols) * PITCH}" width="8" height="8"`);
  return html`<figure><svg style="--w:${w}px" viewBox="0 0 ${w} ${h}" role="group" aria-label="${t.name}: ${paid} of ${number(t.texts)} funded">
${full > 0 && html`<rect width="${w}" height="${full * PITCH}" fill="url(#text)"/>`}${over > 0 && html`<rect y="${full * PITCH}" width="${over * PITCH}" height="${PITCH}" fill="url(#text)"/>`}
${funded.map((c, i) => html`<a href="/wisdom/funding/${t.id}/${c.id}" aria-label="${c.title}, funded"><title>${c.title}: funded</title><rect class="paid" ${place(i)}/></a>`)}</svg>
<figcaption><a href="${section(t.id)}">${t.name}</a><span>${paid ? html`<b>${paid} of ${number(t.texts)}</b> funded` : `0 of ${number(t.texts)}`}</span></figcaption></figure>`;
}

/** Which parts of the whole graph are funded, for the funding page. `groups` has the sums of each subgenre, `funded` the texts, `traditions` the sums of each tradition. */
export function fundedMap({ traditions, groups, funded, note, bill, range }) {
  const total = sum(traditions, (t) => t.texts), paid = sum(traditions, (t) => t.done + t.running);
  const by = Map.groupBy(funded, (c) => c.tradition), inside = Map.groupBy(groups, (g) => g.tradition);
  const words = (100 * sum(traditions, (t) => t.funded_words)) / sum(traditions, (t) => t.words);
  const patches = [...traditions].sort((a, b) => (b.done + b.running > 0) - (a.done + a.running > 0) || b.texts - a.texts); // the funded first, then large beside large
  const started = groups.filter((g) => g.done + g.running > 0);
  const state = (g) => `${number(g.done + g.running)} of ${number(g.texts)}`;
  return html`<section class="funded"><h2>Which parts of the graph are funded</h2>
<p class="src"><i class="key square paid"></i>Funded <i class="key square unpaid"></i>Not funded yet. Each square is one text, short or long. Choose a filled square to see that book, or a name to see all its books.</p>
<div class="sheet"><p class="big">${number(paid)} of ${number(total)} texts funded</p><p class="src">${paid > 0 && `By length that is ${words < 0.1 ? "less than 0.1" : cut(words)}% of the graph. `}${note}</p>
<svg width="0" height="0" aria-hidden="true" class="defs"><defs><pattern id="text" width="${PITCH}" height="${PITCH}" patternUnits="userSpaceOnUse"><rect class="unpaid" width="8" height="8"/></pattern></defs></svg>
<div class="patches">${patches.map((t) => patch(t, by.get(t.id) ?? []))}</div></div>
${started.length > 0 && html`<h3>Subgenres with funded texts</h3><ul class="meters">${started.map((g) => html`<li><a href="${section(g.tradition, g.genre)}">${g.name}</a><i><span style="width:${cut((100 * (g.done + g.running)) / g.texts)}%"></span></i><span>${state(g)}${g.done > 0 && `, ${bill(g.spent)} so far`}</span></li>`)}</ul>`}
<details><summary>See every subgenre and what it still needs</summary><div class="scroll"><table class="sections"><thead><tr><th scope="col">Subgenre</th><th scope="col">Funded</th><th scope="col">Still needed</th></tr></thead>
${traditions.map((t) => html`<tbody><tr><th scope="rowgroup" colspan="3">${t.name}</th></tr>${inside.get(t.id).map((g) => html`<tr><td><a href="${section(t.id, g.genre)}">${g.name}</a></td><td>${state(g)}</td><td>${g.open_high ? range(g.open_low, g.open_high) : "Nothing"}</td></tr>`)}</tbody>`)}</table></div></details></section>`;
}
