// The map of ideas on the first page of the private site: every text as a dot, lit up by the words and the labels of one idea.
// The map itself is stored ready to draw (atlas.sql). What can change with a new label or comment is counted at each visit.
import { css, html } from "./html.js";
import { CSS, SCRIPT_AT } from "./atlas-client.js";

const FIRST = "Impermanence & cycles"; // the idea it opens with

/** Whether the tables of the map and of the related words are loaded. */
export const hasAtlas = async (db) => (await db.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE type = 'table' AND name IN ('atlas', 'echo_ties')").first()).n === 2;

export const atlas = (shelf) => html`<section id="atlas" data-shelf="${shelf}" data-idea="${FIRST}"><style>${css(CSS)}</style>
<div class="head"><h2>Where <span id="atlas-total">thousands of</span> texts speak of <select id="atlas-idea" aria-label="Idea"><option>${FIRST}</option></select></h2>
<div class="bar"><div class="set" id="atlas-view" role="group" aria-label="View"><button data-v="map" aria-pressed="true">Map</button><button data-v="grid" aria-pressed="false">Compare traditions</button></div>
<div class="set" id="atlas-mode" role="group" aria-label="Search"><button data-m="both" aria-pressed="true">Both</button><button data-m="sem" aria-pressed="false"><i class="sem"></i>Semantic</button><button data-m="syn" aria-pressed="false"><i></i>Synonym</button></div>
<div class="find"><input id="atlas-find" type="search" placeholder="Find a text or author" aria-label="Find a text or author" autocomplete="off"><ul id="atlas-found" hidden></ul></div></div></div>
<div class="two-parts" id="atlas-map"><div><div class="area"><canvas id="atlas-canvas" role="img" aria-label="Every text as a dot, grouped by tradition. The same facts stand beside it and under Compare traditions."></canvas><div class="tools"><button id="atlas-back" hidden>Whole collection</button><button id="atlas-in" aria-label="Zoom in">+</button><button id="atlas-out" aria-label="Zoom out">−</button></div><div class="tip" id="atlas-tip" hidden></div></div><div class="legend" id="atlas-legend"></div></div>
<div class="side" id="atlas-side" role="region" aria-label="About what is chosen" tabindex="0"><p>Loading the collection…</p><noscript><p>The map needs JavaScript. <a href="/wisdom/ideas">See the ideas as a list</a>.</p></noscript></div></div>
<div class="grid" id="atlas-grid" hidden></div>
<div class="notes"><p>A dot is a text, and its size follows its length. Orange shows how much more often a text uses words related to the idea than the average text in the same language. It shows that the words are there, not that the text is about the idea. The word lists were made by AI and are unchecked. Gray dots have none of the words, or are in a language without a list for every idea.</p>
<p>Blue marks the labelled books, where AI read every passage and labelled what it is about. Brighter blue means a larger share of passages with that label.</p></div>
<script src="${SCRIPT_AT}" defer></script></section>`;

/** The data as JSON text. The stored part is passed on as it is, because reading it would cost more than sending it. */
export async function atlasData(db) {
  const [parts, sizes, labels, writers] = await db.batch([
    db.prepare("SELECT body FROM atlas ORDER BY part"),
    db.prepare("SELECT book, COUNT(*) n FROM passages GROUP BY book"),
    db.prepare("SELECT p.book, f.label, COUNT(DISTINCT p.id) n FROM findings f JOIN passages p ON p.id = f.passage WHERE f.kind = 'theme' AND f.in_passing = 0 GROUP BY p.book, f.label"),
    db.prepare("SELECT writer, theme, SUM(sem) sem, SUM(syn) syn FROM (SELECT writer, theme, n sem, 0 syn FROM ties WHERE theme <> '' UNION ALL SELECT writer, theme, 0, n FROM echo_ties) GROUP BY writer, theme"),
  ]);
  const books = Object.fromEntries(sizes.results.map((b) => [b.book, { n: b.n, themes: {} }]));
  for (const l of labels.results) books[l.book].themes[l.label] = l.n;
  return `{"map":${parts.results.map((p) => p.body).join("")},"live":${JSON.stringify({ books, writers: writers.results.map((w) => [w.writer, w.theme, w.sem, w.syn]) })}}`;
}
