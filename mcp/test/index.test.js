import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { ask, fold } from "../src/fold.js";
import { refresh } from "../src/indexer.js";
import { databases } from "./data.js";

let proxy, env;
before(async () => { ({ proxy, env } = await databases()); });
after(() => proxy.dispose());
const hits = async (q) => (await env.SEARCH.prepare("SELECT rowid id FROM words WHERE words MATCH ? ORDER BY rowid").bind(ask(q)).all()).results.map((r) => Math.floor(r.id / 1e10));

test("accents, vowel points and Chinese are folded; Indian vowels stay", () => {
  assert.equal(fold("Ἐν ἀρχῇ λόγος"), "εν αρχη λογοσ");
  assert.equal(fold("Qurʾān"), "quran");
  assert.equal(fold("बुद्ध"), "बुद्ध".normalize("NFC"));
  assert.equal(ask("道可"), '("道 可")');
  assert.equal(ask('" ) AND ('), null);
  assert.equal(ask("virt* a* the* thei*"), '("virt"* AND "a" AND "the" AND "thei")'); // beginnings of very common words are too much for the database
});

test("endings of a word are taken off, other words are kept apart", () => {
  const same = (...words) => assert.equal(new Set(words.map(fold)).size, 1, words.map(fold).join(" "));
  same("love", "loves", "loved", "loving", "loveth"); same("author", "authors"); same("authority", "authorities"); same("hope", "hoped", "hoping"); same("run", "running");
  same("die", "died", "dying", "dieth"); same("agree", "agreed", "agreeing"); same("pity", "pities", "pitied"); same("serve", "served", "serving"); same("church", "churches"); same("believe", "believeth");
  const apart = ["author", "authority", "provide", "providence", "kind", "kindness", "mind", "mindful", "long", "longing", "truth", "truthful", "divine", "divinity", "general", "generous", "fair", "fairness",
    "affect", "affection", "bold", "boldness", "hop", "hope", "human", "humane", "even", "evening", "new", "news", "sever", "severe", "hast", "haste", "unit", "unite"];
  assert.equal(new Set(apart.map(fold)).size, apart.length);
  assert.equal(fold("Jesus blessed the 12th; caedes Qurʾāns λόγος"), "jesus bless the 12th; caed quran λογοσ");
});

test("indexes only what may be shown, and says so", async () => {
  const note = await refresh(env);
  assert.equal(note.finished, true);
  assert.deepEqual(await hits("enduring"), [2, 3]);
  assert.deepEqual(await hits("forbidden"), []);
  assert.deepEqual(await hits("道可道"), [1]);
  assert.deepEqual(await hits("virtue"), []);
  assert.deepEqual(await hits("virtu*"), [2]);
});

test("a second run changes nothing; a text that is closed or changed is replaced", async () => {
  const again = await refresh(env);
  assert.deepEqual([again.graph, again.written], [0, 0]);
  await env.TEXTS.prepare("UPDATE texts SET withheld = 'Closed now' WHERE id = 3").run();
  await env.TEXTS.prepare("UPDATE texts SET words = 10 WHERE id = 2").run();
  await env.TEXTS.prepare("UPDATE passages SET body = 'The Way is lasting' WHERE id = 20000100001").run();
  await env.DB.prepare("UPDATE translations SET text = 'In the very beginning' WHERE translator = 'john.web' AND passage = 'john.001.001'").run();
  assert.equal((await refresh(env)).graph, 1);
  assert.deepEqual(await hits("enduring"), []);
  assert.deepEqual(await hits("lasting"), [2]);
  assert.equal((await env.SEARCH.prepare("SELECT COUNT(*) n FROM graph WHERE graph MATCH 'very'").first()).n, 1);
  assert.deepEqual(await hits("道可道"), [1]); // the others are untouched
  await env.TEXTS.prepare("UPDATE texts SET title = 'Another title' WHERE id = 2").run();
  assert.equal((await refresh(env)).written, 0); // the index holds no titles
});

test("two runs never work at the same time", async () => {
  await env.SEARCH.prepare("UPDATE run SET until = 99999999999").run();
  assert.equal(await refresh(env), null);
});
