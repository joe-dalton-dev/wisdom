import { root } from "./endings.js";

// How words are written in the index and in a question, so that λόγος finds λογος, Qurʾān finds Quran, and love finds loved (endings.js).
const MARKS = /[\p{M}&&[\p{Script=Inherited}\p{Script=Latin}\p{Script=Greek}\p{Script=Coptic}\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Syriac}]]/gv; // not in Indian scripts, where the marks are vowels
const LETTERS = { æ: "ae", œ: "oe", ß: "ss", ø: "o", đ: "d", ł: "l", ς: "σ", ʾ: "", ʿ: "", "ـ": "" };
const SPECIAL = new RegExp(`[${Object.keys(LETTERS).join("")}]`, "gu");
const SINGLE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu; // written without spaces, so every sign is a word

const PLAIN = /(?<![\p{L}\p{N}\p{M}\p{Co}])[a-z]{4,}(?![\p{L}\p{N}\p{M}\p{Co}])/gu; // whole words in plain Latin letters

export const fold = (s) => s.normalize("NFKD").replace(MARKS, "").normalize("NFC").toLowerCase().replace(SPECIAL, (c) => LETTERS[c]).replace(/ʼ/gu, " ").replace(SINGLE, " $& ").replace(PLAIN, root);

const WORD = /[\p{L}\p{N}\p{M}\p{Co}]+/gu; // the same letters as in search.sql

// begin* gathers every word that begins so. With one of these among them (each stands in more than 400,000 passages) the database runs out of memory.
const COMMON = "all and are but for from had have him his man not that the their them there they this was were what when which who will with other".split(" ");
const starts = (word) => word.length >= 3 && !COMMON.some((c) => c.startsWith(word));

/** A question as FTS5 reads it. Words must all occur; "a phrase", either OR or, -without and begin* (from three letters) work. Null if it holds no word. */
export function ask(question) {
  const groups = [[]], without = [];
  for (const [raw, not, phrase] of question.matchAll(/(-?)"([^"]*)"|\S+/gu)) {
    if (raw === "AND") continue;
    if (raw === "OR") { groups.push([]); continue; }
    const no = phrase === undefined ? /^-[\p{L}\p{N}]/u.test(raw) : not === "-";
    const words = fold(phrase ?? raw).match(WORD);
    if (!words) continue;
    const term = `"${words.join(" ")}"${phrase === undefined && /[\p{L}\p{N}]\*$/u.test(raw) && starts(words.at(-1)) ? "*" : ""}`;
    if (no) without.push(term); else groups.at(-1).push(term);
  }
  const wanted = groups.filter((g) => g.length).map((g) => `(${g.join(" AND ")})`);
  if (!wanted.length) return null;
  return without.length ? `(${wanted.join(" OR ")}) NOT (${without.join(" OR ")})` : wanted.join(" OR ");
}
