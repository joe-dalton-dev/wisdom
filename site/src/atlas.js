// The map of ideas on the first page: every text as a dot, lit up by the words and the labels of one idea.
// The map itself is stored ready to draw (atlas.sql). What can change with a new label or comment is counted at each visit.
import { css, html } from "./html.js";
import { CSS, SCRIPT_AT } from "./atlas-client.js";
import { cleared } from "./texts.js";

const FIRST = "Impermanence & cycles"; // the idea it opens with

/** Whether to draw the map: its tables are loaded, and it is known what visitors may see (that comes with the sign-up). */
export const hasAtlas = async (s) => (!s.open || Boolean(s.opens && s.texts)) && (await s.db.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE type = 'table' AND name IN ('atlas', 'echo_ties')").first()).n === 2;

export const atlas = (shelf) => html`<section id="atlas" data-shelf="${shelf}" data-idea="${FIRST}"><style>${css(CSS)}</style>
<div class="head"><h2>Where <span id="atlas-total">thousands of</span> texts speak of <select id="atlas-idea" aria-label="Idea"><option>${FIRST}</option></select></h2>
<div class="bar"><div class="set" id="atlas-view" role="group" aria-label="View"><button data-v="map" aria-pressed="true">Map</button><button data-v="grid" aria-pressed="false">Compare traditions</button></div>
<div class="set" id="atlas-mode" role="group" aria-label="Search"><button data-m="both" aria-pressed="true">Both</button><button data-m="sem" aria-pressed="false"><i class="sem"></i>Semantic</button><button data-m="syn" aria-pressed="false"><i></i>Synonym</button></div>
<div class="set"><button id="atlas-safe" aria-pressed="false">Colorblind colors</button></div>
<div class="find"><input id="atlas-find" type="search" placeholder="Find a text or author" aria-label="Find a text or author" autocomplete="off"><ul id="atlas-found" hidden></ul></div></div></div>
<div class="two-parts" id="atlas-map"><div><div class="area"><canvas id="atlas-canvas" role="img" aria-label="Every text as a dot, grouped by tradition. The same facts stand beside it and under Compare traditions."></canvas><div class="tools"><button id="atlas-back" hidden>Whole collection</button><button id="atlas-in" aria-label="Zoom in">+</button><button id="atlas-out" aria-label="Zoom out">−</button></div><div class="tip" id="atlas-tip" hidden></div></div><div class="legend" id="atlas-legend"></div></div>
<div class="side" id="atlas-side" role="region" aria-label="About what is chosen" tabindex="0"><p>Loading the collection…</p><noscript><p>The map needs JavaScript. <a href="/wisdom/ideas">See the ideas as a list</a>.</p></noscript></div></div>
<div class="grid" id="atlas-grid" hidden></div>
<div class="notes"><p>A dot is a text, and its size follows its length. <span id="atlas-word">Orange</span> shows how much more often a text uses words related to the idea than the average text in the same language. It shows that the words are there, not that the text is about the idea. The word lists were made by AI and are unchecked. Gray dots have none of the words, or are in a language without a list for every idea.</p>
<p>Blue marks the labelled books, where AI read every passage and labelled what it is about. Brighter blue means a larger share of passages with that label.<span id="atlas-squares" hidden> In the colorblind colors these books are squares.</span></p></div>
<script src="${SCRIPT_AT}" defer></script></section>`;

/** The data as JSON text. Testers get the whole map. Visitors get it without the texts and books that no one can read after signing up;
    what else asks for the sign-up is in `sign`. The early writers' comments are those this visitor may read. */
export async function atlasData(s, visible) {
  const all = async (sql, db = s.db) => (await db.prepare(sql).all()).results;
  const opens = s.open ? { open: true, ...s.opens } : { open: false, books: null };
  const [parts, sizes, labels, writers, texts] = await Promise.all([
    all("SELECT body FROM atlas ORDER BY part"),
    all(`SELECT p.book, COUNT(*) n FROM passages p JOIN books b ON b.id = p.book WHERE ${visible(opens)} GROUP BY p.book`),
    all(`SELECT p.book, f.label, COUNT(DISTINCT p.id) n FROM findings f JOIN passages p ON p.id = f.passage JOIN books b ON b.id = p.book WHERE f.kind = 'theme' AND f.in_passing = 0 AND ${visible(opens)} GROUP BY p.book, f.label`),
    all(`SELECT writer, theme, SUM(sem) sem, SUM(syn) syn FROM (SELECT book, published, writer, theme, n sem, 0 syn FROM ties WHERE theme <> '' UNION ALL SELECT book, published, writer, theme, 0, n FROM echo_ties) t
      JOIN books b ON b.id = t.book WHERE ${visible(s)}${s.open && !s.books ? " AND t.published = 1" : ""} GROUP BY writer, theme`),
    s.open ? all(`SELECT slug FROM texts WHERE ${cleared(opens)}`, s.texts) : null,
  ]);
  const books = Object.fromEntries(sizes.map((b) => [b.book, { n: b.n, themes: {} }]));
  for (const l of labels) books[l.book].themes[l.label] = l.n;
  const live = { books, writers: writers.map((w) => [w.writer, w.theme, w.sem, w.syn]), sign: { texts: Boolean(s.lockedTexts), books: s.locked ?? [] } };
  const stored = parts.map((p) => p.body).join("");
  if (!texts) return `{"map":${stored},"live":${JSON.stringify(live)}}`; // passed on as it is, because reading it would cost more than sending it
  const map = JSON.parse(stored), may = new Set(texts.map((t) => t.slug));
  map.texts = map.texts.map((t) => (may.has(t[5]) ? t : null)); // the others keep their place, because the lists of the richest texts count on it
  map.books = map.books.filter((b) => books[b.id]);
  return JSON.stringify({ map, live });
}
