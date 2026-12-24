import { html } from "./html.js";

const minutes = (r) => `${Math.max(1, Math.round(r.seconds / 60))} min`;
const reader = (r) => html`<a href="${r.page}">${r.reader}</a>`;

/** Where our own copies of the sound files answer (audio.js). */
export const HOSTED = "/wisdom/audio/";
/** Recordings as the players need them: from our own store if there is one, otherwise from the publisher. */
export const from = (s, rows) => (s.audio ? rows.map((r) => ({ ...r, url: HOSTED + r.url.replace(/^https:\/\//, "") })) : rows);

/** A player for one chapter, which can have several files. `name` is the version being read. Nothing is fetched until someone presses play. */
export const player = (files, what, name, note) => {
  const [r] = files, same = files.every((x) => x.reader === r.reader && x.page === r.page);
  return html`<section class="listen" id="listen"><h2>Listen to this chapter</h2>${files.map((x) => html`${files.length > 1 && html`<h3>${x.covers || `Part ${x.place}`}</h3>`}<audio controls preload="none" src="${x.url}" aria-label="${what}, ${name}${x.covers && `, ${x.covers}`}"></audio>${files.length > 1 && html`<p class="src">${minutes(x)}.${!same && html` Read by ${reader(x)}.`}</p>`}`)}
<p class="src">${files.length === 1 && html`${minutes(r)}. ${r.covers && html`This file holds more or less than this page: ${r.covers}. `}`}You hear the ${name}${same && html`, read by ${reader(r)}`}.${note && ` ${note}`}</p></section>`;
};
