// The maps of writers, verses and themes: SVG drawn on the server, with plain links and no script.
// A writer is tied to a theme only through a verse: "wrote about a verse that carries it".
import { css, html } from "./html.js";
import { chapterName } from "./language.js";

const BLUE = "#2c5f94", RUST = "#b4561c", INK = "#1F3A57", SOFT = "#3D5A78", HIT = "#ffd97a";
const MOST = 14; // writers, and themes, drawn on the web; the rest are counted under it
const NEAR = 6;  // other verses offered for each theme
const sum = (xs, f = (x) => x) => xs.reduce((a, x) => a + f(x), 0);
const cut = (n) => Math.round(n * 10) / 10;
const plural = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** "Gregory the Great" is Gregory on the map; the links and pages use the full name. */
const brief = (w) => w.replace(/^The /, "").replace(/^John (?=Chrysostom)/, "").replace(/^(\S+) (?:of|the) .*/, (whole, name) => (name === "Council" ? whole : name));
export const writerPath = (name, theme) => `/wisdom/writers?name=${encodeURIComponent(name)}${theme ? `&theme=${theme}` : ""}`;

/** The writer of a note: the one quoted, where the source is a collection. */
export const WRITER = "CASE n.voice WHEN '' THEN s.author ELSE n.voice END";
/** Leaves out a quotation where the full text it comes from is tied to the same verse, so that it is not counted twice there. */
export const once = (visibleSource) => `NOT EXISTS (SELECT 1 FROM note_links l JOIN notes w ON w.id = l.whole JOIN sources s2 ON s2.id = w.source JOIN note_passages wp ON wp.note = w.id
  WHERE l.note = n.id AND wp.passage = np.passage AND ${visibleSource.replace("s.", "s2.")})`;

export async function load(db, { visible, visibleSource, book = null, chapter = null }) {
  const pick = "(?1 IS NULL OR p.book = ?1) AND (?2 IS NULL OR p.chapter = ?2)";
  const [notes, themes] = await Promise.all([
    db.prepare(`SELECT n.id note, ${WRITER} writer, p.id passage FROM note_passages np JOIN notes n ON n.id = np.note JOIN sources s ON s.id = n.source
      JOIN passages p ON p.id = np.passage JOIN books b ON b.id = p.book WHERE ${pick} AND ${visible} AND ${visibleSource} AND ${once(visibleSource)}`).bind(book, chapter).all(),
    db.prepare(`SELECT f.label id, f.name, MAX(f.weight) weight, MIN(f.in_passing) passing, p.id passage, p.book, p.chapter, p.verse, p.ref, b.short FROM findings f JOIN passages p ON p.id = f.passage JOIN books b ON b.id = p.book
      WHERE f.kind = 'theme' AND ${pick} AND ${visible} GROUP BY f.label, p.id ORDER BY p.position`).bind(book, chapter).all(),
  ]);
  const [passing, main] = [true, false].map((x) => themes.results.filter((t) => Boolean(t.passing) === x));
  return { notes: notes.results, themes: main, passing };
}

/** What the web on the first page draws, already counted for each book: {writers: [{name, n}], themes: [{id, name, n, by}], where}. `on` picks the books. */
export async function ties(db, { visible, visibleSource, on }) {
  const shown = `${visible} AND ${on} AND ${visibleSource.replace("s.", "t.")}`;
  const [counts, where] = await Promise.all([
    db.prepare(`SELECT t.writer, t.theme, l.name, SUM(t.n) n FROM ties t JOIN books b ON b.id = t.book LEFT JOIN labels l ON l.id = t.theme WHERE ${shown} GROUP BY t.writer, t.theme`).all(),
    db.prepare(`SELECT DISTINCT b.short, b.position FROM ties t JOIN books b ON b.id = t.book WHERE t.theme <> '' AND ${shown} ORDER BY b.position`).all(),
  ]);
  const most = (a, b) => b.n - a.n || a.name.localeCompare(b.name), [all, tied] = [true, false].map((x) => counts.results.filter((c) => !c.theme === x));
  const themes = [...Map.groupBy(tied, (c) => c.theme)].map(([id, cs]) => ({ id, name: cs[0].name, by: new Map(cs.map((c) => [c.writer, c.n])), n: sum(cs, (c) => c.n) }));
  return { writers: all.map((c) => ({ name: c.writer, n: c.n })).sort(most), themes: themes.sort(most), where: where.results.map((b) => b.short) };
}

/** How many different notes each writer has, largest first. */
function writers(notes) {
  return [...Map.groupBy(notes, (n) => n.writer)].map(([name, ns]) => ({ name, n: new Set(ns.map((x) => x.note)).size })).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
}
function groupThemes(themes) {
  return [...Map.groupBy(themes, (t) => t.id)].map(([id, on]) => ({ id, name: on[0].name, on }));
}

const text = (x, y, s, o = {}) => html`<text x="${cut(x)}" y="${cut(y)}" text-anchor="${o.at ?? "start"}" font-size="${o.size ?? 16}" fill="${o.fill ?? INK}"${o.bold && css(' font-weight="500"')}${o.halo && css(' class="halo"')}>${s}</text>`;
const rect = (x, y, w, h, fill, o = 1) => html`<rect x="${cut(x)}" y="${cut(y)}" width="${cut(w)}" height="${cut(h)}" fill="${fill}" fill-opacity="${o}"/>`;
const band = (x0, a0, a1, x1, b0, b1, fill, o) => {
  const m = cut((x0 + x1) / 2), [p, q, r, t] = [a0, a1, b0, b1].map(cut);
  return html`<path d="M${x0} ${p}C${m} ${p} ${m} ${r} ${x1} ${r}L${x1} ${t}C${m} ${t} ${m} ${q} ${x0} ${q}Z" fill="${fill}" fill-opacity="${o}"/>`;
};
const svg = (cls, w, h, label, body) => html`<svg class="${cls}" viewBox="0 0 ${w} ${Math.ceil(h)}" role="group" aria-label="${label}">${body}</svg>`;

// ---------------------------------------------------------------- the web on the first page

/** Rows of places inside the ring, middle row fullest, ordered from the centre out so the biggest themes sit there. */
function places(n, wide) {
  const rows = wide ? [2, 3, 4, 3, 2] : [1, 2, 2, 2, 2, 2, 2, 1];
  const [cx, cy, dx, dy] = wide ? [552, 312, 168, 82] : [190, 372, 172, 52];
  const all = rows.flatMap((k, r) => Array.from({ length: k }, (_, i) => ({ x: cx + (i - (k - 1) / 2) * dx + (wide ? (r % 2 ? 14 : -14) : 0), y: cy + (r - (rows.length - 1) / 2) * dy + (i % 2 ? 9 : -9) })));
  return all.sort((a, b) => Math.hypot((a.x - cx) / dx, (a.y - cy) / dy) - Math.hypot((b.x - cx) / dx, (b.y - cy) / dy)).slice(0, n);
}
function ring(n, wide) {
  if (wide) return Array.from({ length: n }, (_, i) => { const a = (2 * Math.PI * i) / n - Math.PI / 2 + 0.13; return { x: 552 + 385 * Math.cos(a), y: 305 + 268 * Math.sin(a) }; });
  const top = Math.ceil(n / 2);
  return Array.from({ length: n }, (_, i) => { const j = i < top ? i : i - top, row = Math.floor(j / 3), k = Math.min(3, (i < top ? top : n - top) - row * 3); return { x: 190 + (j % 3 - (k - 1) / 2) * 122, y: i < top ? 30 + row * 52 : 640 + row * 52 }; });
}
function drawWeb(ws, ts, links, wide) {
  const wp = ring(ws.length, wide), tp = places(ts.length, wide);
  const most = Math.max(...ws.map((w) => w.n)), top = Math.max(...links.map((l) => l.n)), big = Math.max(...ts.map((t) => t.n));
  const lines = links.map((l) => {
    const a = wp[l.w], b = tp[l.t], d = `M${cut(a.x)} ${cut(a.y)}L${cut(b.x)} ${cut(b.y)}`;
    return html`<a class="ln w${l.w} t${l.t}" href="${writerPath(ws[l.w].name, ts[l.t].id)}" tabindex="-1" aria-hidden="true"><title>${brief(ws[l.w].name)}, ${ts[l.t].name}: ${plural(l.n, "comment")}</title><path class="hit" d="${d}"/><path d="${d}" stroke-width="${cut(0.6 + (wide ? 6.5 : 4.5) * (l.n / top))}"/></a>`;
  });
  const dot = (x, y, r, fill) => html`<circle cx="${cut(x)}" cy="${cut(y)}" r="${cut(Math.max(r + 6, 16))}" fill="#fff" fill-opacity="0"/><circle cx="${cut(x)}" cy="${cut(y)}" r="${cut(r)}" fill="${fill}" stroke="#fff" stroke-width="2"/>`;
  const themes = ts.map((t, i) => {
    const p = tp[i], r = (wide ? 5 : 4) + (wide ? 12 : 8) * Math.sqrt(t.n / big);
    return html`<a class="nd nt${i}" href="/wisdom/ideas/${t.id}" aria-label="${t.name}, a theme. ${plural(t.n, "comment")} on passages that carry it">${dot(p.x, p.y, r, RUST)}${text(p.x, p.y - r - 6, t.name, { at: "middle", size: wide ? 16 : 13, halo: true })}</a>`;
  });
  const people = ws.map((w, i) => {
    const p = wp[i], r = (wide ? 5 : 4) + (wide ? 15 : 9) * Math.sqrt(w.n / most), right = p.x > 552;
    const label = wide ? text(p.x + (right ? r + 7 : -r - 7), p.y + 5.5, brief(w.name), { at: right ? "start" : "end", bold: true, halo: true }) : text(p.x, p.y + r + 14, brief(w.name), { at: "middle", size: 13, bold: true, halo: true });
    return html`<a class="nd nw${i}" href="${writerPath(w.name)}" aria-label="${w.name}. ${plural(w.n, "comment")}">${dot(p.x, p.y, r, BLUE)}${label}</a>`;
  });
  return svg(`map ${wide ? "wide" : "tall"}`, wide ? 1104 : 380, wide ? 620 : 640 + Math.ceil(Math.floor(ws.length / 2) / 3) * 52, "Writers joined to the themes of the passages they wrote about", [lines, themes, people]);
}

export function web({ writers: everyone, themes: groups, where: books }) {
  if (!groups.length) return null;
  const ws = everyone.slice(0, MOST), ts = groups.slice(0, MOST);
  const links = ts.flatMap((t, i) => ws.flatMap((w, j) => (t.by.has(w.name) ? [{ w: j, t: i, n: t.by.get(w.name) }] : [])));
  const where = books.length > 3 ? `${books.length} books` : books.join(" and ");
  // Pointing at a dot, or reaching it with the keyboard, fades every line that is not its own.
  const focus = [["w", ws], ["t", ts]].flatMap(([k, xs]) => xs.map((_, i) => `.map:has(.n${k}${i}:is(:hover,:focus-visible)) .ln:not(.${k}${i})`)).join(",");
  const hidden = [[everyone.length - ws.length, "smaller writer"], [groups.length - ts.length, "smaller theme"]].filter(([n]) => n > 0).map(([n, name]) => plural(n, name)).join(" and ");
  return html`<h2>How early writers connect to the ideas in ${where}</h2>
<p class="src"><i class="key" style="background:${BLUE}"></i>Writers <i class="key" style="background:${RUST}"></i>Themes. Bigger dots and thicker lines mean more comments. Choose a dot or a line to read what is behind it.</p>
<style>${css(focus)}{opacity:.07}</style>${drawWeb(ws, ts, links, true)}${drawWeb(ws, ts, links, false)}
${hidden && html`<p class="src">Not drawn: ${hidden}.</p>`}${note("passage")}`;
}
const note = (unit) => html`<p class="src">A writer is joined to a theme when they wrote about a ${unit} that carries it. The comments themselves have not been given themes. Where a ${unit} has both a writer’s full text and a later quotation from it, they count once.</p>`;

// ---------------------------------------------------------------- the threads on a verse or chapter

const split = (name, max) => {
  const lines = [""];
  for (const w of name.split(" ")) (lines.at(-1) + w).length > max ? lines.push(`${w} `) : (lines[lines.length - 1] += `${w} `);
  return lines.map((x) => x.trim()).filter(Boolean);
};
function drawThreads({ ws, ts, word, centre, heads, pick, link, wide }) {
  const X = wide ? { name: 230, bar: 240, in: 252, a: 420, z: 550, out: 676, theme: 698 } : { name: 132, bar: 137, in: 144, a: 184, z: 236, out: 268, theme: 282 };
  const bar = X.in - X.bar, size = wide ? 16 : 13, total = sum(ws, (w) => w.n);
  const slot = wide ? 24 : 22, first = wide ? 40 : 34;
  const u = Math.min(13, (wide ? 330 : 280) / total);
  let y = first;
  const rows = ws.map((w) => { const h = Math.max(3, w.n * u), room = Math.max(slot, h + 8), row = { ...w, h, y: y + (room - h) / 2 }; y += room; return row; });
  const left = ws.length ? y - first : ts.length * (wide ? 98 : 74), thick = sum(rows, (r) => r.h);
  const tall = Math.max(thick, 60), top = first + (left - tall) / 2;
  const lead = wide ? 98 : 74, need = Math.max(left, ts.length * lead);
  const room = need / Math.max(1, ts.length), unit = Math.min(wide ? 40 : 22, tall / Math.max(1, sum(ts, (t) => t.weight)));
  let c = top + (tall - thick) / 2, k = top + (tall - unit * sum(ts, (t) => t.weight)) / 2;
  const H = Math.max(y, first + need) + 6;
  const people = rows.map((r) => {
    const on = r.name === pick, out = html`<a class="nd" href="${link(r.name)}"${on && css(' aria-current="true"')} aria-label="${r.name}, ${plural(r.n, "comment")}">${band(X.in, r.y, r.y + r.h, X.a, c, c + r.h, BLUE, on ? 0.95 : 0.3)}${rect(0, r.y + r.h / 2 - slot / 2, X.in, slot, "#fff", 0)}${rect(X.bar, r.y, bar, r.h, BLUE)}${text(X.name, r.y + r.h / 2 + size / 3, `${brief(r.name)} ${r.n}`, { at: "end", size, bold: on })}</a>`;
    c += r.h;
    return out;
  });
  const themes = ts.map((t, i) => {
    const h = t.weight * unit, mid = first + room * (i + 0.5), a = mid - h / 2, name = wide ? [t.name] : split(t.name, 13);
    const out = html`<a class="nd" href="/wisdom/ideas/${t.id}" aria-label="${t.name}, ${t.say}">${band(X.z, k, k + h, X.out, a, a + h, RUST, 0.3)}${rect(X.out, a, bar, h, RUST)}${name.map((s, j) => text(X.theme, mid - 3 + (j - (name.length - 1)) * (size + 1), s, { size: wide ? 18 : 13, bold: true }))}${text(X.theme, mid + (wide ? 19 : 13), t.say, { size: wide ? 15 : 12, fill: SOFT })}</a>`;
    k += h;
    const chips = wide && t.near.map((p, j) => {
      const x = 912 + (j % 2) * 98, yy = mid - Math.ceil(t.near.length / 2) * 15 + Math.floor(j / 2) * 30;
      return html`<a class="nd chip" href="/wisdom/${p.book}/${p.chapter}/${p.verse}" aria-label="${p.short} ${p.ref}"><rect x="${x}" y="${cut(yy)}" width="90" height="26" rx="2"/>${text(x + 45, yy + 18.5, p.ref, { at: "middle", size: 15 })}</a>`;
    });
    return [out, chips];
  });
  const head = wide && [ws.length && [X.name, heads[0], "end"], [485, heads[1], "middle"], [690, heads[2], "start"], ts.some((t) => t.near.length) && [912, heads[3], "start"]].filter(Boolean).map(([x, s, at]) => text(x, 18, s, { at, size: 15, fill: SOFT }));
  return svg(`map ${wide ? "wide" : "tall"}`, wide ? 1104 : 380, H, ws.length ? `Writers on ${centre}, and its themes` : `The themes of ${centre}`, [head, people,
    ws.length === 0 && (wide ? text(X.a - 24, top + tall / 2 + 6, "No older comment linked yet", { at: "end", fill: SOFT }) : split("No older comment yet", 10).map((x, i) => text(X.a - 12, top + tall / 2 - 12 + i * 16, x, { at: "end", size: 13, fill: SOFT }))), rect(X.a, top, X.z - X.a, tall, HIT),
    middle((X.a + X.z) / 2, top + tall / 2, centre, wide), themes,
    ts.length === 0 && (wide ? text(X.theme - 100, top + tall / 2 + 6, `No theme found in this ${word}`, { fill: SOFT }) : split(`No theme found in this ${word}`, 14).map((x, i) => text(X.a + 66, top + tall / 2 - 16 + i * 16, x, { size: 13, fill: SOFT })))]);
}

/** The name in the middle box: on two lines when it is too long for one, and only the number on a phone. */
function middle(x, y, name, wide) {
  const at = name.lastIndexOf(" "), book = name.slice(0, at), o = { at: "middle", bold: true };
  if (!wide) return text(x, y + 6, name.slice(at + 1), { ...o, size: 16 });
  if (name.length <= 13) return text(x, y + 6, name, { ...o, size: 22 });
  return html`${text(x, y - 4, book, { ...o, size: book.length > 13 ? 14 : 17 })}${text(x, y + 17, name.slice(at + 1), { ...o, size: 17 })}`;
}

/** The strip: a chapter from left to right, a dot where a writer comments on a verse and a mark where a theme is found. */
function strip({ ws, ts, notes, verses, short, chapter, here, book, unit }) {
  const X0 = 208, W = 884, cw = W / verses.length, x = new Map(verses.map((v, i) => [v.id, X0 + (i + 0.5) * cw]));
  const count = Map.groupBy(notes, (n) => `${n.writer}|${n.passage}`);
  let y = 48;
  const row = (name, href, marks) => { const out = [rect(X0, y - 0.5, W, 1, INK, 0.12), html`<a class="nd" href="${href}">${text(X0 - 14, y + 5.5, name, { at: "end" })}</a>`, marks(y)]; y += 32; return out; };
  const on = (v, s, body) => html`<a class="nd" href="/wisdom/${book}/${chapter}/${v.verse}" tabindex="-1" aria-hidden="true"><title>${s}</title>${body}</a>`;
  const people = ws.map((w) => row(brief(w.name), writerPath(w.name), (yy) => verses.map((v) => {
    const n = count.get(`${w.name}|${v.id}`)?.length;
    return n && on(v, `${brief(w.name)} on ${short} ${v.ref}: ${plural(n, "comment")}`, html`<circle cx="${cut(x.get(v.id))}" cy="${yy}" r="${cut(Math.min(cw * 0.75, 13, 3 + 2 * Math.sqrt(n)))}" fill="${BLUE}" fill-opacity="${!here || v.id === here ? 0.9 : 0.4}"/>`);
  })));
  y += 10;
  const m = Math.min(cw - 3, 14), found = ts.map((t) => { const has = new Set(t.on.map((p) => p.passage)); return row(t.name, `/wisdom/ideas/${t.id}`, (yy) => verses.map((v) => has.has(v.id) && on(v, `${t.name} in ${short} ${v.ref}`, rect(x.get(v.id) - m / 2, yy - 8, m, 16, RUST, !here || v.id === here ? 1 : 0.45)))); });
  const step = verses.length > 60 ? 10 : 5, last = verses.at(-1).verse;
  const axis = verses.filter((v) => v.verse === 1 || v.verse === last || (v.verse % step === 0 && last - v.verse >= step / 2)).map((v) => text(x.get(v.id), y + 6, v.ref, { at: "middle", size: 14, fill: SOFT }));
  const col = here && x.has(here) && [rect(x.get(here) - cw / 2, 24, cw, y - 34, HIT), text(x.get(here), 16, `${short} ${verses.find((v) => v.id === here).ref}`, { at: "middle", bold: true })];
  return html`<details class="strip"><summary>See where these ${ws.length > 0 && "writers and "}themes appear across ${chapterName(short, unit, chapter)}</summary><p class="src">Each column is a ${unit}. ${ws.length > 0 && "Bigger dots mean more comments."}${here && ` The yellow column is this ${unit}.`}</p><div class="scroll" tabindex="0" role="region" aria-label="Map of ${chapterName(short, unit, chapter)}">${svg("map", 1104, y + 14, `${chapterName(short, unit, chapter)}, ${unit} by ${unit}`, [col, people, found, axis])}</div></details>`;
}

const elsewhere = (ts) => html`<div class="tall">${ts.filter((t) => t.near.length).map((t) => html`<p class="chips">Also on ${t.name}: ${t.near.map((p) => html`<a href="/wisdom/${p.book}/${p.chapter}/${p.verse}">${p.ref}</a>`)}</p>`)}</div>`;

/** `quotes` are the chosen writer's notes on this verse, already shortened. */
export function verseMap({ notes, themes, passing }, p, verses, pick, quotes) {
  const mine = notes.filter((n) => n.passage === p.id), ws = writers(mine);
  const at = verses.findIndex((v) => v.id === p.id), far = new Map(verses.map((v, i) => [v.id, Math.abs(i - at)]));
  const ts = groupThemes([...themes, ...passing.filter((t) => t.passage === p.id)]).flatMap((t) => {
    const own = t.on.find((x) => x.passage === p.id);
    if (!own) return [];
    const near = t.on.filter((x) => x !== own).sort((a, b) => far.get(a.passage) - far.get(b.passage)).slice(0, NEAR).sort((a, b) => a.verse - b.verse);
    return [{ ...t, weight: own.weight, near, say: own.passing ? "said in passing" : own.weight > 2 ? "main theme" : "theme" }];
  }).sort((a, b) => b.weight - a.weight);
  if (!ws.length && !ts.length) return null;
  const all = { ws, ts, word: p.unit, centre: `${p.short} ${p.ref}`, heads: ["Writer and comments", `This ${p.unit}`, "Themes in it", `Nearby ${p.unit}s with it`], pick, link: (w) => `?writer=${encodeURIComponent(w)}#map` };
  return html`<section class="wrap maps" id="map"><h2>${ws.length ? `Who wrote about this ${p.unit}, and what it is about` : `What this ${p.unit} is about`}</h2><p class="src">${ws.length ? `Follow the lines from a writer, through the ${p.unit}, to its themes. Choose a writer to read their words, or a theme to follow it.` : `Follow the lines from the ${p.unit} to its themes, and on to nearby ${p.unit}s that share them.`}</p>
<div class="sheet">${drawThreads({ ...all, wide: true })}${drawThreads({ ...all, wide: false })}${elsewhere(ts)}</div>
${quotes.length > 0 && html`<div class="said"><h3>${pick} on ${p.short} ${p.ref}</h3>${quotes.map((q) => html`<p${q.lang && css(` lang="${q.lang}"`)}>${q.text} <a href="/wisdom/notes/${q.id}" lang="en">Read it in full</a></p>`)}<p><a href="${writerPath(pick)}">Everything here by ${pick}</a></p></div>`}
${strip({ ws, ts, notes, verses, short: p.short, chapter: p.chapter, here: p.id, book: p.book, unit: p.unit })}${ws.length > 0 && note(p.unit)}</section>`;
}

export function chapterMap({ notes, themes }, book, chapter, verses) {
  const ws = writers(notes);
  if (!ws.length && !themes.length) return null;
  const groups = groupThemes(themes).sort((a, b) => b.on.length - a.on.length || a.name.localeCompare(b.name));
  const ts = groups.slice(0, 5).map((t) => ({ ...t, weight: t.on.length, near: t.on.slice(0, NEAR), say: plural(t.on.length, book.unit) }));
  const all = { ws, ts, word: book.unit, centre: book.unit === "couplet" ? `Chapter ${chapter}` : `${book.short} ${chapter}`, heads: ["Writer and comments", "This chapter", "Its most common themes", `${book.unit === "verse" ? "Verses" : "Passages"} with that theme`], link: (w) => writerPath(w) };
  return html`<section class="maps" id="map"><h2>${ws.length ? "Who wrote about this chapter, and what it is about" : "What this chapter is about"}</h2><p class="src">Choose ${ws.length > 0 && "a writer, "}a theme or a ${book.unit} to open it.</p>
<div class="sheet">${drawThreads({ ...all, wide: true })}${drawThreads({ ...all, wide: false })}</div>
${strip({ ws, ts: groups, notes, verses, short: book.short, chapter, here: null, book: book.id, unit: book.unit })}${ws.length > 0 && note(book.unit)}</section>`;
}
