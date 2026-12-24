// html`...` escapes every value it is given. Only the result of another html`...` goes in as markup.
class Markup {
  constructor(s) { this.s = s; }
  toString() { return this.s; }
}
const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const show = (v) =>
  v instanceof Markup ? v.s : Array.isArray(v) ? v.map(show).join("") : v == null || v === false ? "" : String(v).replace(/[&<>"']/g, (c) => ESC[c]);

export const html = (parts, ...values) => new Markup(parts.reduce((a, p, i) => a + show(values[i - 1]) + p));
export const css = (s) => new Markup(s);

/** The text with several stretches marked. */
export function markedAll(text, marks) {
  let from = 0;
  const out = [];
  for (const m of [...marks].sort((a, b) => a.start - b.start)) {
    out.push(html`${text.slice(from, m.start)}<mark>${text.slice(m.start, m.start + m.length)}</mark>`);
    from = m.start + m.length;
  }
  return html`${out}${text.slice(from)}`;
}

/** Greek words inside an English note, marked as Greek for fonts and screen readers. */
export const greekIn = (text) => html`${text.split(/([\u0370-\u03ff\u1f00-\u1fff\u0300-\u036f]+)/).map((x, i) => (i % 2 ? html`<b lang="grc">${x}</b>` : x))}`;

/** The text with one stretch marked. start and length come from the graph; null marks nothing. */
export function marked(text, start, length) {
  if (start == null) return html`${text}`;
  return html`${text.slice(0, start)}<mark>${text.slice(start, start + length)}</mark>${text.slice(start + length)}`;
}

/** Names of Creative Commons licences become links to their terms. The rest of the wording stays as it is. */
export function licence(words) {
  return words.split(/(CC BY(?:-NC)?(?:-SA|-ND)? \d\.\d(?: US)?|CC0 1\.0)/).map((x) => {
    const [, kind, version, us] = x.match(/^CC (BY[A-Z-]*) (\d\.\d)( US)?$/) ?? [];
    const to = kind ? `licenses/${kind.toLowerCase()}/${version}${us ? "/us" : ""}` : x === "CC0 1.0" && "publicdomain/zero/1.0";
    return to ? html`<a href="https://creativecommons.org/${to}/">${x}</a>` : x;
  });
}
