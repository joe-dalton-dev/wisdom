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

/** The text with one stretch marked. start and length come from the graph; null marks nothing. */
export function marked(text, start, length) {
  if (start == null) return html`${text}`;
  return html`${text.slice(0, start)}<mark>${text.slice(start, start + length)}</mark>${text.slice(start + length)}`;
}
