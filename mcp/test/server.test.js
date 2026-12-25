import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import worker from "../src/index.js";
import { refresh } from "../src/indexer.js";
import { ask, fold } from "../src/fold.js";
import { question, RELATED } from "../src/related.js";
import { TOOLS } from "../src/tools.js";
import { A_DAY, A_MINUTE, person, refused } from "../src/limit.js";
import { databases } from "./data.js";

let proxy, env, client;
const signedIn = { access: { getIdentity: async () => ({ email: "owner@example.com" }) }, waitUntil() {}, passThroughOnException() {} };
const connect = async (e) => {
  const c = new Client({ name: "test", version: "1" });
  await c.connect(new StreamableHTTPClientTransport(new URL("https://mcp.firstscrolls.com/mcp"), { fetch: (url, init) => worker.fetch(new Request(url, init), e, signedIn) }));
  return c;
};
const again = () => env.SEARCH.prepare("DELETE FROM calls").run();
const raw = async (name, args, c = client) => { const r = await c.callTool({ name, arguments: args }); return { error: r.isError === true, text: r.content[0].text }; };
const use = async (name, args, c) => { const r = await raw(name, args, c); assert.equal(r.error, false, r.text); return JSON.parse(r.text); };

before(async () => {
  ({ proxy, env } = await databases());
  await refresh(env);
  env = { ...env, AUDIENCE: "tester" };
  client = await connect(env);
});
beforeEach(again);
after(() => proxy.dispose());

test("nobody gets in without the sign-in", async () => {
  const r = await worker.fetch(new Request("https://mcp.firstscrolls.com/mcp", { method: "POST", body: "{}" }), env, {});
  assert.equal(r.status, 403);
});

test("every tool has a title, says that it only reads, and answers", async () => {
  const { tools } = await client.listTools();
  assert.equal(tools.length, Object.keys(TOOLS).length);
  for (const t of tools) assert.ok(t.title && t.annotations.readOnlyHint === true && t.description.length > 40 && t.name.length <= 64, t.name);
  const about = await use("about_the_collection", {});
  assert.deepEqual(about.labelled_books.map((b) => b.id), ["john", "ench"]);
  assert.equal(about.texts_without_labels.texts, 3);
  assert.equal((await use("list_themes", { book: "john" })).not_looked_for_in_this_book[0], "What is in our power");
});

test("labelled books: search without accents, read, compare themes", async () => {
  const [hit] = (await use("search_labelled_books", { query: "λογος" })).results;
  assert.equal(hit.id, "john.001.001");
  assert.match(hit.translations.find((t) => t.by.startsWith("Our")).by, /AI, not yet checked/);
  assert.equal((await use("search_labelled_books", { query: "word beginning", book: "ench" })).results.length, 0);
  const [c] = (await use("search_labelled_books", { query: "wisdom", in: "commentary" })).results;
  assert.deepEqual([c.writer, c.on], ["Origen", ["Gospel of John 1:1"]]);
  const p = await use("read_labelled_passage", { book: "john", chapter: 1, verse: 1 });
  assert.deepEqual([p.themes[0].name, p.commentary[0].writer, p.word_by_word, p.credits[0].licence], ["Ultimate reality", "Origen", ["Ἐν: In"], "CC BY 4.0"]);
  assert.equal((await use("read_labelled_passage", { book: "john", chapter: 1, verse: 1, to_verse: 9 })).passages.length, 2);
  const t = await use("passages_on_theme", { theme: "in our power" });
  assert.deepEqual([t.by_book, t.not_looked_for_in, t.results[0].id], [[{ book: "ench", passages: 1, of: 1 }], ["john"], "ench.001.001"]);
  assert.equal((await use("passages_on_theme", { theme: "T0301", confidence: "high" })).total, 1);
});

test("texts: find, search, read on", async () => {
  const f = await use("find_texts", { title_or_author: "dao" });
  assert.deepEqual(f.texts[0].translations, ["dao-english"]);
  const s = await use("search_texts", { query: "道可道" });
  assert.deepEqual([s.results[0].text, s.results[0].credit], ["dao", "Daodejing. Credit line."]);
  assert.equal((await use("search_texts", { query: '"enduring Tao"', text: "dao-english" })).results.length, 1);
  assert.deepEqual((await use("search_texts", { query: "enduring", language: "english" })).results.map((r) => r.text).sort(), ["dao-english", "unchecked"]);
  assert.equal((await use("read_text", { text: "dao" })).originals_and_translations[0].text, "dao-english");
  const r = await use("read_text", { text: "dao", part: 1, from_passage: 2 });
  assert.deepEqual(r.passages, [{ passage: 2, reference: "2", words: "名可名非常名" }]);
});

test("related words: apart from the labels, in the texts and in the labelled books", async () => {
  await env.TEXTS.prepare("UPDATE passages SET body = 'The enduring Tao gives thanks; an author' WHERE id = 20000100001").run();
  await env.SEARCH.prepare("DELETE FROM words WHERE rowid = 20000100001").run();
  await env.SEARCH.prepare("INSERT INTO words(rowid, body) VALUES (20000100001, ?)").bind(fold("The enduring Tao gives thanks; an author")).run();
  const r = await use("search_related_words", { theme: "gratitude" });
  assert.deepEqual([r.results.map((x) => x.text), r.theme.id], [["dao-english"], "T0408"]);
  assert.match(r.matched_by, /not a theme label/);
  assert.match(r.related_words, /thankful/);
  assert.equal((await use("search_texts", { query: "authority" })).results.length, 0);
  assert.equal((await use("search_related_words", { theme: "Love" })).results.length, 0);
  assert.match((await raw("search_related_words", { theme: "gratitude", language: "Hebrew" })).text, /English, Greek, Latin/);
  await env.DB.prepare("INSERT INTO labels VALUES ('T0801','theme','Creation','Nature','How the world came to be.')").run();
  const g = await use("search_related_words", { theme: "Creation", in: "labelled_books" });
  assert.deepEqual(g.results, []);
  assert.match((await use("passages_on_theme", { theme: "gratitude" })).related_words, /search_related_words/);
});

test("every list of related words makes a question", () => {
  for (const id of Object.keys(RELATED)) for (const k of Object.keys(RELATED[id])) {
    const match = ask(question(id, [k]));
    assert.ok(match.length > 3 && !match.includes(" AND ") && !match.includes("NOT"), `${id} ${k}`);
  }
  assert.match(ask(question("T0607", ["la"])), /"justus"/);
  assert.match(ask(question("T0101", ["en"])), /"courag"/);
});

test("closed texts give no words, not even when the index still holds them", async () => {
  await env.SEARCH.prepare("INSERT INTO words(rowid, body) VALUES (40000100001, 'enduring secrets forbidden'), (50000100001, 'enduring secrets forbidden')").run();
  assert.equal((await use("search_texts", { query: "forbidden" })).results.length, 0);
  for (const text of ["closed", "odd"]) for (const args of [{ text }, { text, part: 1 }]) {
    const r = await raw("read_text", args);
    assert.ok(r.error && /rights do not allow/.test(r.text));
  }
  assert.equal((await raw("search_texts", { query: "enduring", text: "closed" })).error, true);
  assert.equal((await use("find_texts", { title_or_author: "Closed" })).total, 0);
});

test("a reader gets only the books and rights named for them", async () => {
  for (const AUDIENCE of [undefined, "reader", "TESTER"]) {
    const visitor = await connect({ ...env, AUDIENCE, BOOKS: ["ench"], RIGHTS: ["free", "noncommercial"] });
    assert.deepEqual((await use("about_the_collection", {}, visitor)).labelled_books.map((b) => b.id), ["ench"]);
    assert.equal((await use("search_labelled_books", { query: "word" }, visitor)).results.length, 0);
    assert.equal((await use("search_labelled_books", { query: "wisdom", in: "commentary" }, visitor)).results.length, 0);
    assert.equal((await use("passages_on_theme", { theme: "T0301" }, visitor)).total, 0);
    assert.equal((await raw("read_labelled_passage", { book: "john", chapter: 1, verse: 1 }, visitor)).error, true);
    assert.deepEqual((await use("search_texts", { query: "enduring" }, visitor)).results.map((r) => r.text), ["dao-english"]);
    assert.equal((await raw("read_text", { text: "unchecked", part: 1 }, visitor)).error, true);
  }
});

test("mistakes are explained, and no input reaches the SQL", async () => {
  assert.match((await raw("read_labelled_passage", { book: "john", chapter: 7, verse: 1 })).text, /has 1 chapters/);
  assert.match((await raw("read_labelled_passage", { book: "genesis", chapter: 1, verse: 1 })).text, /about_the_collection/);
  assert.match((await raw("search_texts", { query: "...!" })).text, /no word/);
  assert.match((await raw("search_texts", { query: "enduring" }, await connect({ ...env, COMMON: 1 }))).text, /too many passages/);
  assert.equal((await use("search_texts", { query: `wisdom" OR 1=1) -- NEAR(` })).results.length, 0);
  assert.equal((await use("find_texts", { title_or_author: "' OR '1'='1" })).total, 0);
  assert.equal((await use("find_texts", { title_or_author: "λόγος".repeat(8) })).total, 0);
});

test("each person has a limit by the minute and by the day, and refused calls are not counted", async () => {
  const at = 1_800_000_000_000 - (1_800_000_000_000 % 86_400_000), db = env.SEARCH;
  const a = await person({ getIdentity: async () => ({ email: "A@example.com" }) }), b = await person({ getIdentity: async () => ({ email: "b@example.com" }) });
  assert.equal(a, await person({ getIdentity: async () => ({ email: "a@example.com " }) }));
  assert.equal(await person({ getIdentity: async () => undefined }), await person({ getIdentity: async () => { throw new Error("down"); } }));
  assert.ok(!a.includes("@"));
  let done = 0;
  for (let minute = 0; done < A_DAY; minute++) {
    for (let i = 0; i < A_MINUTE && done < A_DAY; i++, done++) assert.equal(await refused(db, a, undefined, at + minute * 60_000), null);
    if (done < A_DAY) for (let i = 0; i < 3; i++) assert.match(await refused(db, a, undefined, at + minute * 60_000), /a minute/);
  }
  assert.match(await refused(db, a, undefined, at + 3_600_000), /a day/);
  assert.equal(await refused(db, b, undefined, at + 3_600_000), null);
  assert.equal(await refused(db, a, undefined, at + 86_400_000), null);
});

test("over the limit a tool explains itself and reads nothing", async () => {
  await use("list_themes", {});
  await env.SEARCH.prepare("UPDATE calls SET of_day = ?").bind(A_DAY).run();
  const r = await raw("list_themes", {});
  assert.ok(r.error);
  assert.match(r.text, /500 calls a day/);
});
