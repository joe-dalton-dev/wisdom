// Visitors in Europe read only what is known to be cleared there. What is cleared stands in the table `europe` of each database
// (pipeline/europe.py); whatever is missing from it is blocked. The words are taken out here, between the pages and the database, so
// that no page can forget to: in every query a table that holds words of others is replaced by one without the blocked words.

export const BLOCKED = "Blocked in Europe until we get clarity on this text.";
export const MARK = "\uE000"; // stands for blocked words until the page is finished. No text we hold uses this letter.
const CHIP = `<span class="blocked" lang="en" dir="ltr" tabindex="0">Blocked in Europe<span role="tooltip">${BLOCKED}</span></span>`;

/** The country to go by, or null outside Europe. A visitor whose place is unknown or hidden (Tor) is treated as one in Europe. */
export function placed(cf) {
  const country = /^[A-Z]{2}$/.test(cf?.country ?? "") && cf.country !== "XX" ? cf.country : "";
  return !country || cf.continent === "EU" || cf.isEUCountry === "1" ? country || "EU" : null;
}

/** For the graph and for the texts without labels: each table with words, as someone in `country` may see it. */
function tables(country) {
  // "EU" is somewhere unknown: only what is cleared in every country.
  const cleared = country === "EU" ? "e.not_in = ''" : `instr(e.not_in, '${country}') = 0`;
  const open = (kind, id) => `EXISTS (SELECT 1 FROM europe e WHERE e.kind = '${kind}' AND e.id = ${id} AND ${cleared})`;
  const words = (column, ok) => `CASE WHEN x.${column} = '' OR ${ok} THEN x.${column} ELSE '${MARK}' END ${column}`;
  const bookOf = "(SELECT p.book FROM passages p WHERE p.id = x.passage)";
  return {
    graph: {
      passages: `SELECT x.id, x.book, x.position, x.chapter, x.verse, x.ref, ${words("text", open("book", "x.book"))}, x.labels, x.speaker, x.speaker_confidence, x.addressee, x.note, x.review FROM passages x`,
      findings: `SELECT x.id, x.passage, x.kind, x.label, x.name, x.detail, x.weight, x.confidence, x.in_passing, ${words("words", open("book", bookOf))}, CASE WHEN ${open("book", bookOf)} THEN x.start END start, x.length FROM findings x`,
      translations: `SELECT x.passage, x.translator, ${words("text", open("translation", "x.translator"))}, x.ref FROM translations x`,
      translation_notes: `SELECT x.* FROM translation_notes x WHERE ${open("translation", "x.translator")}`,
      // These notes compare the versions and quote them, so one blocked version takes them all out.
      reading_notes: `SELECT x.* FROM reading_notes x WHERE ${open("book", bookOf)} AND NOT EXISTS (SELECT 1 FROM translations t WHERE t.passage = x.passage AND NOT ${open("translation", "t.translator")})`,
      chapter_texts: `SELECT x.book, x.chapter, x.translator, ${words("text", open("translation", "x.translator"))} FROM chapter_texts x`,
      notes: `SELECT x.id, x.source, x.position, x.title, x.voice, x.voice_lived, ${words("text", open("source", "x.source"))}, ${words("original", open("source", "x.source"))}, x.how FROM notes x`,
      apparatus: `SELECT x.* FROM apparatus x WHERE ${open("source", "x.source")} AND ${open("book", bookOf)}`,
      reading_words: `SELECT x.* FROM reading_words x WHERE ${open("book", bookOf)}`,
      recordings: `SELECT x.* FROM recordings x WHERE ${open("recording", "x.page")} AND ${open("translation", "x.translator")}`,
    },
    texts: {
      texts: `SELECT x.id, x.slug, x.source_id, x.title, x.author, x.language, x.lang, x.direction, x.translation, x.words, x.chapters, x.passages, x.credit, x.url, x.problem, CASE WHEN x.withheld <> '' OR ${open("text", "x.source_id")} THEN x.withheld ELSE '${BLOCKED}' END withheld, x.rights FROM texts x`,
      recordings: `SELECT x.* FROM recordings x WHERE ${open("recording", "x.page")} AND ${open("text", "(SELECT t.source_id FROM texts t WHERE t.id = x.text)")}`,
    },
  };
}

/** The database without the words that are blocked in `country`. */
function without(db, views) {
  const names = new RegExp(`\\b(FROM|JOIN) (${Object.keys(views).join("|")})\\b(\\s+[a-z])?`, "g");
  return { prepare: (sql) => db.prepare(sql.replace(names, (_, word, name, alias) => `${word} (${views[name]})${alias ?? ` ${name}`}`)) };
}

export function inEurope(site, country) {
  const { graph, texts } = tables(country);
  return { ...site, europe: true, db: without(site.db, graph), texts: site.texts && without(site.texts, texts), library: site.library && without(site.library, texts) };
}

/** A finished page: every blocked place says so, and explains itself when pointed at or tapped. Drawings and tags get the words alone. */
export const explained = (page) => page.replace(new RegExp(`<svg[\\s\\S]*?</svg>|<[^>]*>|${MARK}`, "g"), (m) => (m === MARK ? CHIP : m.replaceAll(MARK, "Blocked in Europe")));
