import { html } from "./html.js";

/** A player for one chapter. `name` is the translation being read. Nothing is fetched from the recording's host until someone presses play. */
export const player = (r, what, name, note) => html`<section class="listen" id="listen"><h2>Listen to this chapter</h2><audio controls preload="none" src="${r.url}" aria-label="${what}, ${name}"></audio>
<p class="src">${Math.max(1, Math.round(r.seconds / 60))} min. You hear the ${name}, read by <a href="${r.page}">${r.reader}</a>.${note && ` ${note}`}</p></section>`;
