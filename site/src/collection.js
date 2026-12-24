// Two pictures of the whole collection, drawn on the server with plain links and no script: which subgenres it holds
// (a ray for each around a wheel), and how much of it is funded (a disc with a dot for every text).
import { css, html } from "./html.js";

const cut = (n) => Math.round(n * 10) / 10;
const sum = (xs, f) => xs.reduce((a, x) => a + f(x), 0);
const number = (n) => Number(n).toLocaleString("en");
const texts = (n) => `${number(n)} text${n === 1 ? "" : "s"}`;
export const section = (tradition, genre) => `/wisdom/funding?open=${tradition}${genre ? `&genre=${genre}` : ""}#${tradition}`;

const SHELF = { religious: "Religious", philosophical: "Philosophical" };

/** One line of the chart: the name on its bar, and the count. Every bar has the same scale. */
const bar = (name, n, most) => html`<span class="bar" style="--share:${cut((100 * n) / most)}%"><span>${name}</span><b>${number(n)}</b></span>`;

const FULL = 2 * Math.PI;
/** A point at this distance from the centre; the angle runs clockwise from the top. */
const polar = (r, a) => [cut(r * Math.sin(a)), cut(-r * Math.cos(a))];
/** Text along a radius, never upside down. It runs outwards from r, or with `inwards` towards the centre. */
function spoke(r, a, body, cls, { inwards = false, shift = 0 } = {}) {
  const right = a < Math.PI, [x, y] = polar(r, a), turn = cut((a * 180) / Math.PI - (right ? 90 : 270));
  return html`<text class="${cls}" transform="translate(${x} ${y}) rotate(${turn})" text-anchor="${right === inwards ? "end" : "start"}" dy="${cut(4.6 + shift)}">${body}</text>`;
}
function split(name, max) {
  const lines = [""];
  for (const w of name.split(" ")) `${lines.at(-1)} ${w}`.trim().length > max ? lines.push(w) : (lines[lines.length - 1] = `${lines.at(-1)} ${w}`.trim());
  return lines.filter(Boolean);
}

/** A ray for each subgenre, in groups by tradition. Lengths follow the square root of the count, so that the small ones can be seen. */
function wheel(traditions, count, most) {
  const GAP = 1.15, R = 318, LONG = 175, step = FULL / (count + traditions.length * GAP), half = Math.min(step * 0.36, 11 / R);
  let at = 0;
  const groups = traditions.map((t) => {
    const [from, to] = [at * step, (at + t.genres.length) * step], [x0, y0] = polar(R - 9, from + 0.004), [x1, y1] = polar(R - 9, to - 0.004);
    const name = split(t.name, t.genres.length > 2 ? 22 : 40);
    const rays = t.genres.map((g, i) => {
      const a = (at + i + 0.5) * step, end = R + Math.max(3, LONG * Math.sqrt(g.n / most));
      const shape = [polar(R, a - half), polar(end, a - half * 0.9), polar(end, a + half * 0.9), polar(R, a + half)].map((p) => p.join(" ")).join("L");
      return html`<a class="ray" href="${section(t.id, g.genre)}" aria-label="${g.genre_name}, ${t.name}. ${texts(g.n)}"><title>${g.genre_name}: ${texts(g.n)}</title><path d="M${shape}Z"/>${spoke(end + 7, a, html`${g.genre_name} <tspan class="n">${number(g.n)}</tspan>`, "lab")}</a>`;
    });
    at += t.genres.length + GAP;
    return html`<g class="${t.shelf}"><path class="arc" d="M${x0} ${y0}A${R - 9} ${R - 9} 0 ${to - from > Math.PI ? 1 : 0} 1 ${x1} ${y1}"/><a href="${section(t.id)}" aria-label="${t.name}. ${texts(t.n)}">${name.map((line, i) => spoke(R - 20, (from + to) / 2, html`${line}${i === name.length - 1 && html` <tspan class="n">${number(t.n)}</tspan>`}`, "trad", { inwards: true, shift: (i - (name.length - 1) / 2) * 17 }))}</a>${rays}</g>`;
  });
  const rings = [100, 300].filter((n) => n < most).map((n) => html`<circle class="grid" r="${cut(R + LONG * Math.sqrt(n / most))}"/>`);
  return html`<svg class="wheel" viewBox="-625 -625 1250 1250" role="group" aria-label="The subgenres of the collection, by number of texts">${rings}${groups}<text class="big" text-anchor="middle" y="-2">${number(sum(traditions, (t) => t.n))}</text><text class="sub" text-anchor="middle" y="24">texts</text></svg>`;
}

/** What the collection holds, for the first page: every subgenre by name, with its tradition. `shelf` is the tab, '' for all. */
export async function subgenres(s, shelf) {
  const rows = (await s.db.prepare(`SELECT t.id, t.name, t.shelf, g.id genre, g.name genre_name, COUNT(*) n FROM corpus c JOIN traditions t ON t.id = c.tradition JOIN subgenres g ON g.tradition = c.tradition AND g.id = c.genre
    WHERE ?1 = '' OR t.shelf = ?1 GROUP BY t.id, g.id ORDER BY t.position, n DESC, g.position`).bind(shelf).all()).results;
  if (!rows.length) return null;
  const traditions = [...Map.groupBy(rows, (r) => r.id).values()].map((gs) => ({ ...gs[0], n: sum(gs, (g) => g.n), genres: gs }));
  const [most, largest] = [rows, traditions].map((xs) => Math.max(...xs.map((x) => x.n)));
  const shelves = [...new Set(traditions.map((t) => t.shelf))];
  // The names on the wheel are too small for a phone, which gets a list: each tradition opens to its subgenres.
  return html`<p class="src">${texts(sum(traditions, (t) => t.n))} in ${rows.length} subgenres. ${shelves.length > 1 && html`<span class="keys">${shelves.map((k) => html`<i class="key ${k}"></i>${SHELF[k]}`)}</span>`}</p>
<div class="onlywide"><p class="src">Longer rays mean more texts, with lengths compressed so the small ones stay visible. Choose a name to see its books.</p>${wheel(traditions, rows.length, most)}</div>
<div class="genres onlytall">${traditions.map((t) => html`<details class="${t.shelf}"><summary>${bar(t.name, t.n, largest)}</summary><ul>${t.genres.map((g) => html`<li><a href="${section(t.id, g.genre)}">${bar(g.genre_name, g.n, most)}</a></li>`)}</ul></details>`)}</div>`;
}

/** A dot for each text. Each tradition is a wedge as wide as its share, filled ring by ring from the rim, the funded ones first. */
function lights(traditions, by, total, paid) {
  const SIZE = 10.6, GAP = 0.022, R = 400, free = FULL - traditions.length * GAP;
  let at = GAP / 2, dim = "";
  const lit = [], names = [];
  for (const t of traditions) {
    const wide = Math.max((free * t.texts) / total, 0.004), funded = by.get(t.id) ?? [];
    let i = 0;
    for (let r = R; i < t.texts; r -= SIZE * 0.92) {
      const n = Math.min(t.texts - i, Math.max(1, Math.round((wide * r) / SIZE)));
      for (let k = 0; k < n; k++, i++) {
        const [x, y] = polar(Math.max(r, 20), at + (wide * (k + 0.5)) / n), c = funded[i];
        if (c) lit.push(html`<a href="/wisdom/funding/${t.id}/${c.id}" aria-label="${c.title}, funded"><title>${c.title}: funded</title><circle class="halo" cx="${x}" cy="${y}" r="9.5"/><circle class="lit" cx="${x}" cy="${y}" r="4.7"/></a>`);
        else dim += `M${x} ${y}h0`;
      }
    }
    names.push({ t, a: at + wide / 2 });
    at += wide + GAP;
  }
  const near = 19 / (R + 20); // names of small wedges move apart until each has a line of its own
  for (let k = 0; k < 200; k++) for (let j = 1; j < names.length; j++) { const d = names[j].a - names[j - 1].a; if (d < near) { names[j].a += (near - d) / 2; names[j - 1].a -= (near - d) / 2; } }
  return html`<div class="disc"><svg class="wheel" viewBox="-725 -725 1450 1450" role="group" aria-label="${number(paid)} of ${number(total)} texts are funded"><path class="dim" d="${dim}"/>${lit}
${names.map(({ t, a }) => { const n = t.done + t.running; return html`<a class="name" href="${section(t.id)}" aria-label="${t.name}: ${number(n)} of ${number(t.texts)} funded">${spoke(R + 16, a, html`${t.name} <tspan class="n">${n > 0 && `${number(n)} of `}${number(t.texts)}</tspan>`, n ? "lab on" : "lab")}</a>`; })}
<text class="big" text-anchor="middle" y="4">${number(paid)}</text><text class="sub" text-anchor="middle" y="30">funded so far</text></svg></div>`;
}

/** Which parts of the whole graph are funded, for the funding page. `groups` has the sums of each subgenre, `funded` the texts, `traditions` the sums of each tradition. */
export function fundedMap({ traditions, groups, funded, note, bill, range }) {
  const total = sum(traditions, (t) => t.texts), paid = sum(traditions, (t) => t.done + t.running);
  const by = Map.groupBy(funded, (c) => c.tradition), inside = Map.groupBy(groups, (g) => g.tradition);
  const words = (100 * sum(traditions, (t) => t.funded_words)) / sum(traditions, (t) => t.words);
  const started = groups.filter((g) => g.done + g.running > 0);
  const state = (g) => `${number(g.done + g.running)} of ${number(g.texts)}`;
  return html`<section class="funded"><div class="dark bleed"><div class="wrap"><h2>${number(paid)} of ${number(total)} texts are funded</h2>
<p class="src">Every dot is one text, short or long, and lights up when it is funded. ${paid > 0 && `By length, ${words < 0.1 ? "less than 0.1" : cut(words)}% of the graph is funded. `}${note}</p>
${lights(traditions, by, total, paid)}</div></div>
${started.length > 0 && html`<h3>Subgenres with funded texts</h3><ul class="meters">${started.map((g) => html`<li><a href="${section(g.tradition, g.genre)}">${g.name}</a><i><span style="width:${cut((100 * (g.done + g.running)) / g.texts)}%"></span></i><span>${state(g)}${g.done > 0 && `, ${bill(g.spent)} so far`}</span></li>`)}</ul>`}
<details><summary>See every subgenre and what it still needs</summary><div class="scroll"><table class="sections"><thead><tr><th scope="col">Subgenre</th><th scope="col">Funded</th><th scope="col">Still needed</th></tr></thead>
${traditions.map((t) => html`<tbody><tr><th scope="rowgroup" colspan="3">${t.name}</th></tr>${inside.get(t.id).map((g) => html`<tr><td><a href="${section(t.id, g.genre)}">${g.name}</a></td><td>${state(g)}</td><td>${g.open_high ? range(g.open_low, g.open_high) : "Nothing"}</td></tr>`)}</tbody>`)}</table></div></details></section>`;
}
