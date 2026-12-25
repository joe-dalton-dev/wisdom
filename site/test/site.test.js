// Runs the pages against a real local D1 database with one published and one unpublished book.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { after, before, test } from "node:test";
import { getPlatformProxy } from "wrangler";

registerHooks({
  load: (url, ctx, next) => (url.endsWith(".css") ? { format: "module", shortCircuit: true, source: `export default ${JSON.stringify(readFileSync(new URL(url), "utf8"))}` } : next(url, ctx)),
});
const { default: worker } = await import("../src/index.js");

const ROWS = `
INSERT INTO books VALUES ('gen',0,'Genesis','Gen','he','rtl','Hebrew edition','PD','Not here',1,'verse','religious'),('john',1,'HIDDEN John','HIDDENJ','grc','ltr','HIDDEN edition','PD','HIDDEN missing',0,'verse','religious'),('ench',2,'Handbook','Ench','grc','ltr','Schenkl','PD','',1,'passage','philosophical');
INSERT INTO passages VALUES ('gen.001.001','gen',0,1,1,'1:1','בָּרָא אֱלֹהִים','final','','none','','',0),('gen.001.002','gen',1,1,2,'1:2','','','','none','','',0),('john.001.001','john',0,1,1,'1:1','HIDDEN λόγος','draft','HIDDEN speaker','high','','HIDDEN note',1);
INSERT INTO translators VALUES ('gen.ours',0,'Our own','ours','ai','',''),('john.web',0,'HIDDEN WEB','PD','published','','');
INSERT INTO translations VALUES ('gen.001.001','gen.ours','<script>alert(1)</script> God created',''),('john.001.001','john.web','HIDDEN word','');
INSERT INTO translators VALUES ('gen.pub',1,'Common','PD','published','','');
INSERT INTO passages VALUES ('gen.001.003','gen',2,1,3,'1:3','ἦν ὁ λόγος','final','','none','','',0);
INSERT INTO translations VALUES ('gen.001.003','gen.pub','the Word <was>',''),('gen.001.003','gen.ours','the Word was',''),('gen.001.002','gen.pub','Only common','');
INSERT INTO readings VALUES ('gen.001.003','two meanings','Two ways'),('john.001.001','agrees','HIDDEN label');
INSERT INTO reading_marks VALUES ('gen.001.003','',0,2),('gen.001.003','gen.pub',4,4),('gen.001.003','gen.pub',9,5);
INSERT INTO reading_words VALUES ('gen.001.003',0,'ἦν','was'),('gen.001.003',1,'ὁ λόγος','the Word');
INSERT INTO reading_notes VALUES ('gen.001.003',0,'Open','<i> λόγος means more');
INSERT INTO findings VALUES (9,'gen.001.003','theme','T0301','Ultimate reality','Spirit',3,'high',0,'λόγος',5,5);
INSERT INTO passages VALUES ('ench.001.001','ench',0,1,1,'1.1a','ἐφʼ ἡμῖν','final','','none','','',0);
INSERT INTO translators VALUES ('ench.h',0,'Higginson','PD','published','','');
INSERT INTO chapter_texts VALUES ('ench',1,'ench.h','Within <our> power');
INSERT INTO passages VALUES ('ench.002.001','ench',1,2,1,'2.1','ὄρεξις','final','','none','','',0);
INSERT INTO chapter_texts VALUES ('ench',2,'ench.h','All of <two>');
INSERT INTO translations VALUES ('ench.002.001','ench.h','of <two>','');
INSERT INTO translation_notes VALUES ('ench.002.001','ench.h','Not <exact>');
INSERT INTO findings VALUES (21,'ench.002.001','theme','T0301','Ultimate reality','Spirit',3,'high',0,'ὄρεξις',0,6);
INSERT INTO findings VALUES (20,'ench.001.001','theme','T0301','Ultimate reality','Spirit',3,'high',0,'ἡμῖν',5,4);
INSERT INTO labels VALUES ('T0301','theme','Ultimate reality','Spirit','Def'),('T0302','theme','HIDDEN label','HIDDEN group','HIDDEN def');
INSERT INTO findings VALUES (1,'gen.001.001','theme','T0301','Ultimate reality','Spirit',3,'high',0,'אֱלֹהִים',7,8),(2,'john.001.001','theme','T0301','Ultimate reality','Spirit',3,'low',0,'λόγος',7,5),(3,'john.001.001','theme','T0302','HIDDEN label','',3,'low',0,'λόγος',7,5);
INSERT INTO sources VALUES ('origen',0,'gen','commentary','Origen','died about 253','Homilies','grc','Ed','PD','','','About','by hand',1),('closed',1,'gen','commentary','HIDDEN writer','x','HIDDEN work','','Ed','PD','','','HIDDEN about','by hand',0),('jn',2,'john','commentary','HIDDEN John writer','x','HIDDEN','','Ed','PD','','','HIDDEN','by hand',1),
('tsk',3,'gen','crossrefs','Torrey','','TSK','','Ed','PD','','','About','by the publisher',1),('nave',4,'gen','index','Nave','','Topics','','Ed','PD','','','About','by the publisher',1),('sbl',5,'gen','textual','Holmes','','Notes','','Ed','PD','','','About','by the publisher',1);
INSERT INTO notes VALUES ('origen.1','origen',0,'Homily 1','','','<b>One</b> on the beginning.
Second paragraph.','λόγος','quotes the verse'),('origen.2','origen',1,'Homily 2','','','','μόνον',''),('closed.1','closed',0,'HIDDEN title','HIDDEN voice','','HIDDEN text','',''),('jn.1','jn',0,'HIDDEN','','','HIDDEN','','');
INSERT INTO note_passages VALUES ('origen.1','gen.001.001'),('origen.2','gen.001.001'),('closed.1','gen.001.001'),('jn.1','john.001.001');
INSERT INTO note_refs VALUES ('origen.1',0,'Ps 33:6','Ps',NULL),('origen.1',1,'Gen 1:2','Gen','gen.001.002');
INSERT INTO note_links VALUES ('closed.1','origen.1');
INSERT INTO sources VALUES ('words',6,'gen','glosses','Word lister','','Words','he','Ed','PD','','','About','by the publisher',1),('words-jn',7,'john','glosses','HIDDEN','','HIDDEN','he','Ed','PD','','','HIDDEN','by hand',1);
INSERT INTO apparatus VALUES ('sbl','gen.001.001',1,'[["λόγος","WH","leave this out (RP)"]]'),('tsk','gen.001.001',2,'[["beginning",[["Gen 1:2","gen.001.002"],["Heb 11:3",null]]]]'),('nave','gen.001.001',2,'["Creation","God"]'),
('words','gen.001.003',1,'[["λόγος,","HIDDEN because we have our own"]]'),('words','gen.001.002',3,'[["וְהָאָרֶץ,","And <the> earth"],["אֵת",""],["הָיְתָה;","was"]]'),('words-jn','john.001.001',1,'[["x","HIDDEN"]]');
INSERT INTO ties VALUES ('gen','Origen','',1,2),('gen','Origen','T0301',1,2),('john','HIDDEN John writer','T0302',1,1),('john','HIDDEN John writer','',1,1),('gen','HIDDEN voice','',0,1),('gen','HIDDEN voice','T0301',0,1);
INSERT INTO credits VALUES (0,'gen','Hebrew','Edition','https://example.com','PD',''),(1,'john','HIDDEN','HIDDEN','https://example.com','PD','');
INSERT INTO traditions VALUES ('bible',0,'The Bible','religious'),('stoic',1,'Stoic','philosophical');
INSERT INTO goals VALUES (1,'Genesis part','religious'),(2,'Stoics part','philosophical');
INSERT INTO holdings VALUES (0,'Library A','https://example.com/a',1200,'CC BY 4.0.'),(1,'Other or unknown','',3,'Unknown');
INSERT INTO subgenres VALUES ('bible','old-testament',0,'Old Testament'),('bible','new-testament',1,'New Testament'),('stoic','seneca',0,'Seneca <x>'),('stoic','verse',1,'Verse');
INSERT INTO corpus VALUES ('bible','genesis','Old Testament','Genesis','','Hebrew',1000,1,'done',123,'gen','','Ed','https://example.com/g','PD','old-testament'),('bible','john','New Testament','John','','Greek',50000,1,'running',NULL,'john','','','x','PD','new-testament'),
('stoic','letters','Seneca','Letters <i>','Seneca','Latin',100000,2,'',NULL,NULL,'','Reynolds 1965','https://example.com/s','PD','seneca'),('stoic','couplets','Other works','Couplets','','Latin',100,0,'next',2600,NULL,'','','','','verse');
INSERT INTO history VALUES ('2026-12-22','gen',1,1,0),('2026-12-22','john',1,1,1);
INSERT INTO meta VALUES ('updated','2026-12-22'),('support_url',''),('cost_low','60'),('cost_high','80'),('cost_note','Basis.'),('left_out:copy','7'),('funded_note','Paid by <us>.');
INSERT INTO tag_versions VALUES ('0.1.0',0,'2026-11-22','Start.'),('0.2.0',1,'2026-12-22','More.');
INSERT INTO tag_changes VALUES ('0.2.0','T0301','Ultimate reality','wider','Now covers <more>.'),('0.2.0','T0207','Joy','new','');
INSERT INTO tag_ideas VALUES (0,'HIDDEN idea','HIDDEN book');
INSERT INTO book_versions VALUES ('gen','0.1.0','Two models','2026-12-22'),('john','0.1.0','HIDDEN method','2026-12-22'),('ench','0.2.0','Two models','2026-12-22');
INSERT INTO book_checks VALUES ('gen','T0301','0.2.0',0),('gen','T0207','0.2.0',0),('john','T0207','0.2.0',1);
INSERT INTO recordings VALUES ('gen',1,'gen.pub','Reader <R>','Free to hear','','https://example.com/audio','https://ebible.org/gen%201.mp3',290,1,''),('john',1,'john.web','HIDDEN reader','PD','','https://example.com/HIDDEN','https://ebible.org/HIDDEN.mp3',60,1,'');
INSERT INTO featured VALUES ('john.001.001','T0302'),('ench.002.001','T0301');`;

const TEXTS_ROWS = `
INSERT INTO texts VALUES (7,'poem','c/poem','SECRET Poem','Poet','Greek','grc','ltr',0,9,2,5,'SECRET credit','https://example.com/p','Partial','','free'),(8,'poem-english','c/poem-eng','Poem','Translated by <X>','English','en','ltr',1,9,2,2,'Credit','','','','noncommercial'),
(9,'closed','c/closed','SECRET Closed','','English','en','ltr',0,9,1,1,'Credit','','','Rights not checked.','no');
INSERT INTO chapters VALUES (7,1,'1','Book one',4),(7,2,'2','',1),(8,1,'1','',2),(9,1,'1','One',1);
INSERT INTO passages VALUES (70000100001,'h','','Heading'),(70000100002,'','1','SECRET <line> one'),(70000100003,'','2','line two'),(70000100004,'','3','line three'),(70000100005,'','4','line four'),(70000200001,'','1','alone'),
(80000100001,'','1','prose of one and two'),(80000100002,'','3','prose of three'),(90000100001,'','1','NEVER shown');
INSERT INTO texts VALUES (10,'short','c/short','Short','','Greek','grc','ltr',0,9,1,1,'Credit','','','','check'),(11,'short-english','c/short-eng','Short','','English','en','ltr',1,9,1,1,'Credit','','','','free');
INSERT INTO chapters VALUES (10,1,'','',1),(11,1,'','',1);
INSERT INTO passages VALUES (100000100001,'','1','short original'),(110000100001,'','1','short English');
INSERT INTO links VALUES (7,8,0),(10,11,0);
INSERT INTO within VALUES (10,8,1),(10,9,1);
INSERT INTO recordings VALUES (8,1,'Reader','PD','','https://example.com/r','https://ebible.org/poem.mp3',61,1,''),(7,2,'Two','PD','','https://example.com/two','https://archive.org/b.mp3',120,2,'Lines 5 to 9'),(7,2,'One','PD','','https://example.com/one','https://archive.org/a.mp3',60,1,'Lines 1 to 4'),(10,1,'Whole','PD','','https://example.com/w','https://archive.org/w.mp3',60,1,'Books 1 to 3');
INSERT INTO places VALUES ('stoic','letters',7,2,2),('stoic','couplets',9,1,1);`;

let proxy, DB, TEXTS;
const US = { country: "US", continent: "NA", regionCode: "OH" };
const asked = (url, init, cf = US) => Object.defineProperty(new Request(url, init), "cf", { value: cf });
const get = (path, SITE_MODE = "public", ctx = {}, cf = US) => worker.fetch(asked(`https://example.com/wisdom${path}`, {}, cf), { DB, TEXTS, SITE_MODE }, ctx);
const page = async (...a) => (await get(...a)).text();

before(async () => {
  proxy = await getPlatformProxy({ configPath: new URL("../wrangler.jsonc", import.meta.url).pathname, persist: false });
  DB = proxy.env.DB;
  const sql = readFileSync(new URL("../schema.sql", import.meta.url), "utf8").replace(/--.*$/gm, "") + ROWS;
  const load = (db, text) => db.batch(text.split(/;\s*\n|;$/).filter((x) => x.trim()).map((x) => db.prepare(x)));
  await load(DB, sql);
  TEXTS = proxy.env.TEXTS;
  await load(TEXTS, readFileSync(new URL("../texts.sql", import.meta.url), "utf8").replace(/--.*$/gm, "") + TEXTS_ROWS);
});
after(() => proxy.dispose());

test("without a sign-in, or with an unknown mode, nothing is shown", async () => {
  for (const mode of ["private", null, "", "Public"]) {
    const r = await get("/gen/1/1", mode);
    assert.equal(r.status, 403);
    assert.equal(await r.text(), "Sign in needed.");
  }
});

test("a chapter with a recording has a player that names the translation being read", async () => {
  const r = await get("/gen/1");
  assert.match(r.headers.get("content-security-policy"), /media-src 'self' https:\/\/ebible\.org https:\/\/archive\.org https:\/\/\*\.archive\.org;/);
  const text = await r.text();
  assert.match(text, /<audio controls preload="none" src="https:\/\/ebible\.org\/gen%201\.mp3"/);
  assert.match(text, /5 min\. You hear the Common, read by <a href="https:\/\/example\.com\/audio">Reader &lt;R&gt;<\/a>\. It is not our own translation/);
  assert.match(await page("/gen/1/1"), /href="\/wisdom\/gen\/1#listen">Listen to Gen 1 in English<\/a>/);
  assert.match(await page("/credits"), /Recordings<\/h2>.*Reader &lt;R&gt;/s);
  for (const p of ["/ench/1", "/ench/1/1"]) assert.doesNotMatch(await page(p), /<audio|#listen/);
});

test("signed in, the private site shows every book and is never cached or indexed", async () => {
  const r = await get("/john/1/1?finding=2", "private", { access: { aud: "x" } });
  assert.equal(r.status, 200);
  assert.match(await r.text(), /HIDDEN <mark>λόγος<\/mark>/);
  assert.equal(r.headers.get("cache-control"), "private, no-store");
  assert.match(r.headers.get("x-robots-tag"), /noindex/);
});

test("the public site never shows anything of an unpublished book", async () => {
  for (const p of ["", "/read", "/ideas", "/ideas/T0301", "/ideas/T0301?book=john", "/progress", "/progress/tags", "/gen/1", "/gen/1/1", "/gen/1/1?finding=3", "/gen/1/2", "/john/1", "/john/1/1", "/ideas/T0302", "/nothing", "/sources", "/sources/origen", "/sources/closed", "/sources/jn", "/notes/origen.1", "/notes/closed.1", "/notes/jn.1", "/writers?name=Origen", "/gen/1/1?writer=HIDDEN%20voice"]) {
    assert.doesNotMatch(await page(p), /HIDDEN/, p || "/");
  }
  for (const p of ["/john/1", "/john/1/1", "/ideas/T0302", "/sources/closed", "/sources/jn", "/notes/closed.1", "/notes/jn.1", "/writers", "/writers?name=HIDDEN%20voice", "/writers?name=HIDDEN%20John%20writer", "/writers?name=HIDDEN%20writer"]) assert.equal((await get(p)).status, 404);
});

test("Hebrew is marked right to left, with whole words highlighted, and AI translations say so", async () => {
  const t = await page("/gen/1/1");
  assert.match(t, /lang="he" dir="rtl">בָּרָא <mark>אֱלֹהִים<\/mark>/);
  assert.match(t, /AI translation, not yet checked/);
  assert.match(await page("/gen/1/2"), /Not here/);
});

test("a verse we translated shows the original, ours and the common one, with doubts marked", async () => {
  const t = await page("/gen/1/3");
  assert.match(t, /<mark>ἦν<\/mark> ὁ λόγος/);
  assert.match(t, /the <mark>Word<\/mark> <mark>&lt;was&gt;<\/mark>/);
  assert.ok(t.indexOf("the Word was") < t.indexOf("Common"), "ours comes first");
  assert.match(t, /AI translation, not yet checked/);
  assert.match(t, /&lt;i&gt; <b lang="grc">λόγος<\/b> means more/);
  assert.match(t, /Word by word/);
  assert.match(await page("/gen/1/3?finding=9"), /ἦν ὁ <mark>λόγος<\/mark>/);
  assert.doesNotMatch(t, /published word lists/);
  // A verse without our own reading gets the published word list instead, in both places, and says so.
  const other = await page("/gen/1/2");
  assert.match(other, /<p class="tr">And &lt;the&gt; earth, was\?<\/p><p class="src">Word for word, in the order of the original.*not made yet/);
  assert.match(other, /Word by word<\/h2>.*<small>–<\/small>.*From <a href="\/wisdom\/sources\/words">/s);
  assert.match(await page("/gen/1"), /And &lt;the&gt; earth, was\?<\/p><p class="src">Word for word</);
  assert.match(await page("/gen/1"), /<a href="\/wisdom\/gen\/1\/3">Two ways<\/a>/);
});

test("a verse shows what older sources say about it", async () => {
  const t = await page("/gen/1/1");
  assert.match(t, /2 older comments/);
  assert.match(t, /href="\/wisdom\/notes\/origen\.1"/);
  assert.match(t, /not translated yet/);
  assert.match(t, /<a href="\/wisdom\/gen\/1\/2">Gen 1:2<\/a>, Heb 11:3/);
  assert.match(t, /Creation; God/);
  assert.match(t, /Others leave this out \(RP\)/);
  assert.doesNotMatch(await page("/gen/1/2"), /Around this verse/);
  assert.match(await page("/gen/1"), /2 older comments/);
});

test("the maps link writers, themes and verses", async () => {
  const front = await page("");
  assert.match(front, /connect to the ideas in Gen</);
  assert.match(front, /href="\/wisdom\/writers\?name=Origen&amp;theme=T0301"/);
  assert.match(front, /aria-label="Origen\. 2 comments"/);
  const verse = await page("/gen/1/1");
  assert.match(verse, /href="\?writer=Origen#map" aria-current="true"/);
  assert.match(verse, /href="\/wisdom\/ideas\/T0301" aria-label="Ultimate reality, main theme"/);
  assert.match(verse, /<details class="strip"><summary>/); // closed until opened
  assert.match(await page("/gen/1"), /Who wrote about this chapter/);
  assert.doesNotMatch(await page("/gen/1/2"), /id="map"/);
});

test("the private site draws the map of ideas, the public one keeps the smaller map", async () => {
  const signedIn = (p) => page(p, "private", { access: { aud: "x" } });
  const load = (sql) => DB.batch(sql.replace(/--.*$/gm, "").split(/;\s*\n|;$/).filter((x) => x.trim()).map((x) => DB.prepare(x)));
  assert.match(await signedIn(""), /Not drawn|Choose a dot or a line/); // before the tables are loaded
  await load(`${readFileSync(new URL("../echoes.sql", import.meta.url), "utf8")}
INSERT INTO echoes VALUES ('T0301','origen.1','text',3,3),('T0302','origen.2','original',0,5);
INSERT INTO echo_ties VALUES ('gen','Origen','T0301',1,1),('gen','Origen','T0302',1,1);`);
  await load(`${readFileSync(new URL("../atlas.sql", import.meta.url), "utf8")}
INSERT INTO atlas VALUES (1,':[]}'),(0,'{"themes"');`);
  assert.match(await signedIn(""), /<section id="atlas" data-shelf="" /);
  assert.match(await signedIn("?texts=religious"), /<section id="atlas" data-shelf="religious" /);
  const r = await get("/atlas.json", "private", { access: { aud: "x" } });
  assert.match(r.headers.get("cache-control"), /private/);
  const { map, live } = await r.json();
  assert.deepEqual(map, { themes: [] }); // the parts in their order
  assert.ok(live.books.gen.n > 0 && live.books.gen.themes.T0301 > 0);
  assert.deepEqual(live.writers.find(([w, t]) => w === "Origen" && t === "T0302"), ["Origen", "T0302", 0, 1]);
  const w = await signedIn("/writers?name=Origen&words=T0301");
  assert.match(w, /1 comment using a word related to <a href="\/wisdom\/ideas\/T0301">/);
  assert.match(w, /&lt;b&gt;<mark>One<\/mark>/);
  assert.match(await page(""), /Choose a dot or a line/); // the public site stays as it was
  for (const p of ["/writers?name=Origen&words=T0301", "/atlas.json"]) assert.equal((await get(p)).status, 404);
});

test("a quotation counts only where the full text it comes from is not on the same verse", async () => {
  const signedIn = (p) => page(p, "private", { access: { aud: "x" } });
  assert.doesNotMatch(await signedIn("/gen/1/1"), /HIDDEN voice, 1 comment/); // it quotes origen.1
  assert.match(await signedIn("/john/1/1"), /HIDDEN John writer, 1 comment/);
});

test("a writer's page lists their comments, all or for one theme", async () => {
  const t = await page("/writers?name=Origen&theme=T0301");
  assert.match(t, /2 comments on passages that carry <a href="\/wisdom\/ideas\/T0301">Ultimate reality/);
  assert.match(t, /href="\/wisdom\/notes\/origen\.1"/);
  assert.equal((await get("/writers?name=Origen&theme=T0302")).status, 404);
});

test("a note shows both languages, and each source lists its notes", async () => {
  const t = await page("/notes/origen.1");
  assert.match(t, /&lt;b&gt;One&lt;\/b&gt;/);
  assert.match(t, /lang="grc"><p>λόγος/);
  assert.match(t, /Next note/);
  assert.match(await page("/notes/origen.2"), /no English translation/);
  assert.match(await page("/sources/origen"), /Homily 1/);
  for (const id of ["tsk", "nave", "sbl"]) assert.match(await page(`/sources/${id}`), /Gen 1:1/);
});

test("the links to the verses before and after sit beside the chapter link, once", async () => {
  const t = await page("/gen/1/2");
  assert.ok(t.indexOf('rel="prev"') > t.indexOf(">Gen 1</a>") && t.indexOf('rel="next"') < t.indexOf("<h1>"));
  assert.equal(t.match(/class="btn" href="\/wisdom\/gen\/1\/\d"/g).length, 2);
});

test("a book cut into passages shows their numbers and its English by chapter", async () => {
  assert.match(await page("/ench/1"), /Within &lt;our&gt; power/);
  assert.match(await page("/ench/1"), />1\.1a<\/a>/);
  const t = await page("/ench/1/1");
  assert.match(t, /<h1>Ench 1\.1a<\/h1>/);
  assert.match(t, /Within &lt;our&gt; power/);
  assert.match(await page("/ideas/T0301"), /href="\/wisdom\/ench\/1">chapter 1 in English/);
  assert.match(await page("/progress"), /of 2 passages labelled/);
});

test("the first page offers every labelled book people may see", async () => {
  const t = await page("");
  assert.match(t, /Read Gen<\/a>.*Read Ench<\/a>.*Stoics/s);
  assert.match(t, /<a href="\/wisdom" aria-current="page">All texts<\/a><a href="\/wisdom\?texts=religious">Religious texts<\/a><a href="\/wisdom\?texts=philosophical">Philosophical texts/);
  assert.equal(await page("?texts=constructor"), t);
  const religious = await page("?texts=religious");
  assert.match(religious, /Read Gen<\/a>/);
  assert.doesNotMatch(religious, /Read Ench|Stoics/);
  const other = await page("?texts=philosophical");
  assert.match(other, /Read Ench<\/a>/);
  assert.match(other, /Stoics/);
  assert.match(other, /of &lt;two&gt;/); // the passage worked through
  assert.doesNotMatch(other, /Read Gen/);
  assert.match(other, /None of these books has older commentary/); // the graph says that it is empty
  for (const x of [t, religious, other]) assert.match(x, /How early writers connect to the ideas.*The strongest ideas.*What is done/s);
  assert.match(await page("/read"), /Religious texts.*Philosophical texts/s);
  assert.match(await (await get("", "private", { access: { aud: "x" } })).text(), /Read HIDDENJ/);
});

test("the ideas page compares the books people may see", async () => {
  const t = await page("/ideas");
  assert.match(t, /How the books compare/);
  assert.match(t, /<span>Gen<\/span>.*<span>Ench<\/span>/);
  assert.doesNotMatch(t, /HIDDEN/);
});

test("a theme added after a book was labelled is not shown as 0%", async () => {
  await DB.prepare("INSERT INTO meta VALUES ('not_looked_for:ench', 'T0301')").run();
  for (const p of ["", "/ideas", "/ideas/T0301"]) assert.match(await page(p), /not looked for yet/);
  await DB.prepare("DELETE FROM meta WHERE key LIKE 'not_looked_for:%'").run();
});

test("books of one collection share a bar, and each keeps its own figures", async () => {
  await DB.batch([
    `INSERT INTO books VALUES ('1gen',3,'First Sequel','1 Gen','he','rtl','Hebrew edition','PD','',1,'verse','religious')`,
    `INSERT INTO passages VALUES ('1gen.001.001','1gen',0,1,1,'1:1','ראשון','final','','none','','',0),('1gen.001.002','1gen',1,1,2,'1:2','שני','final','','none','','',0)`,
    `INSERT INTO findings VALUES (90,'1gen.001.001','theme','T0301','Ultimate reality','Spirit',3,'high',0,'',NULL,NULL)`,
    `INSERT INTO meta VALUES ('part_of:gen','Old Books'),('part_of:1gen','Old Books'),('part_of:john','HIDDEN part'),('at_least:1gen','T0301')`,
  ].map((q) => DB.prepare(q)));
  const t = await page("/ideas");
  assert.match(t, /<span>Old Books<\/span>.*?<b>75%\+<\/b>.*<span>Ench<\/span>/s); // 3 of 4 verses, and a minimum
  assert.match(t, /What leads in each book.*1 Gen<\/a><\/td><td>.*?50%\+/s);
  assert.match(t, /A plus sign marks/);
  assert.match(await page("/ideas/T0301"), /Old Books.*?75%\+.*Book by book.*book=1gen/s);
  assert.match(await page("/progress"), /<h2>Old Books<\/h2><p class="big">4 <span>of 4/);
  assert.equal((await get("/1gen/1")).status, 200); // an id may start with a digit
  assert.equal((await get("/1gen/1/2")).status, 200);
  await DB.prepare("INSERT INTO meta VALUES ('not_looked_for:gen', 'T0301')").run();
  assert.match(await page("/ideas"), /<span>Old Books<\/span>.*?<b>50%\+<\/b>/s); // a book never searched does not count against the share
  await DB.batch(["DELETE FROM meta WHERE key LIKE '%:%gen' OR key LIKE 'part_of:%'", "DELETE FROM findings WHERE id = 90", "DELETE FROM passages WHERE book = '1gen'", "DELETE FROM books WHERE id = '1gen'"].map((q) => DB.prepare(q)));
  assert.doesNotMatch(await page("/ideas"), /Old Books|HIDDEN/);
});

test("the credits page names who made each text, once, and every page links to it", async () => {
  const t = await page("/credits");
  assert.match(t, /<h3>Hebrew<\/h3><p><a href="https:\/\/example\.com">Edition<\/a>.*Used for Gen\.</s);
  assert.match(t, /Higginson.*Used for Ench\.</s);
  assert.match(t, /Origen, Homilies/);
  assert.equal(t.match(/<h3>Common /g).length, 1);
  assert.doesNotMatch(t, /HIDDEN/);
  assert.match(await page("/gen/1"), /href="\/wisdom\/credits"/);
});

test("before the opening there is one page, and it leads nowhere closed", async () => {
  await DB.batch(["UPDATE featured SET passage = 'gen.001.003' WHERE passage = 'ench.002.001'"].map((q) => DB.prepare(q)));
  const r = await get("", "soon");
  assert.equal(r.status, 200);
  const t = await r.text();
  assert.match(t, /Coming soon.*The Genesis opens first.*What you will find here/s);
  assert.doesNotMatch(t, /HIDDEN|<a [^>]*href="\/wisdom/);
  assert.match(t, /Edition \(PD\)/); // the credits stand on the page itself
  for (const path of ["/read", "/gen/1", "/get-involved", "/soon"]) {
    const x = await get(path, "soon");
    assert.equal(x.status, 302);
    assert.equal(x.headers.get("location"), "https://example.com/wisdom");
  }
  assert.equal((await get("/soon")).status, 302); // once open, the page is gone
  assert.equal((await get("/soon", "private")).status, 403);
  assert.match(await (await get("/soon", "private", { access: { aud: "x" } })).text(), /Coming soon/);
  await DB.prepare("UPDATE featured SET passage = 'ench.002.001' WHERE passage = 'gen.001.003'").run();
});

test("an idea that is only mentioned in passing still has a page", async () => {
  await DB.prepare("INSERT INTO labels VALUES ('T0777','theme','Hospitality','Spirit','Def')").run();
  await DB.prepare("INSERT INTO findings VALUES (77,'gen.001.001','theme','T0777','Hospitality','Spirit',1,'high',1,'',NULL,NULL)").run();
  const t = await page("/ideas/T0777");
  assert.match(t, /Only mentioned in passing so far.*finding=77/s);
  await DB.batch(["DELETE FROM findings WHERE id = 77", "DELETE FROM labels WHERE id = 'T0777'"].map((q) => DB.prepare(q)));
});

test("open pages are kept in the cache, private ones never", async () => {
  const kept = new Map();
  globalThis.caches = { default: { match: async (k) => kept.get(k.url)?.clone(), put: async (k, v) => void kept.set(k.url, v) } };
  const waits = [];
  const ctx = { waitUntil: (p) => waits.push(p), access: { aud: "x" } };
  try {
    await get("/ideas", "private", ctx);
    assert.equal(kept.size, 0);
    await get("/ideas?from=a", "public", ctx);
    await get("/ideas?from=b", "public", ctx);
    await Promise.all(waits);
    assert.equal(kept.size, 1);
    await get("/ideas/T0301?book=gen", "public", ctx);
    await get("/ideas/T0301", "public", ctx);
    assert.equal(kept.size, 3);
    await get("/nothing/here", "public", ctx);
    assert.equal(kept.size, 3); // only pages that exist
    const again = await get("/ideas", "public", { waitUntil: () => assert.fail("read the database again") });
    assert.match(await again.text(), /Follow an idea/);
  } finally {
    delete globalThis.caches;
  }
});

test("text is escaped", async () => {
  for (const p of ["/gen/1", "/gen/1/1", "/ideas/T0301"]) {
    const t = await page(p);
    assert.doesNotMatch(t, /<script>/);
    assert.match(t, /&lt;script&gt;/);
  }
});

test("odd addresses are handled", async () => {
  for (const q of ["?page=-1", "?page=999", "?page=x", "?book=nope"]) assert.equal((await get(`/ideas/T0301${q}`)).status, 200);
  assert.equal((await get("/gen/1/")).status, 200);
  const post = await worker.fetch(new Request("https://example.com/wisdom", { method: "POST" }), { DB, SITE_MODE: "public" }, {});
  assert.equal(post.status, 405);
});

test("an English matched to the passages stands beside each one, with a note where it is not exact", async () => {
  for (const path of ["/ench/2", "/ench/2/1"]) {
    const t = await page(path);
    assert.match(t, /<p class="tr">of &lt;two&gt;<\/p>/);
    assert.match(t, /Not &lt;exact&gt;/);
    assert.match(t, /no person has checked the matches/);
  }
  assert.match(await page("/ench/2"), /<details class="whole"><summary>The whole chapter as printed/);
  assert.match(await page("/ideas/T0301"), /of &lt;two&gt;<\/p><p class="src">Not &lt;exact&gt;/);
  assert.doesNotMatch(await page("/ench/1"), /no person has checked the matches/);
});

test("every book gets the same page, without the parts it lacks", async () => {
  const [full, plain] = [await page("/gen/1/3"), await page("/ench/2/1")];
  for (const t of [full, plain]) assert.match(t, /<div class="panel trio">/);
  assert.doesNotMatch(plain, /Word by word|Around this verse|What older readers wrote|class="tag|made by AI, like our translation/);
  assert.match(plain, /The highlight shows the words behind “Ultimate reality”/);
  const chapter = await page("/gen/1");
  assert.ok(chapter.indexOf("the Word was</p>") < chapter.indexOf("the Word &lt;was&gt;</p>"), "both translations, ours first");
});

test("the first page draws the subgenres, and the funding page which texts are funded", async () => {
  const front = await page("");
  assert.match(front, /4 texts in 4 subgenres/);
  assert.match(front, /href="\/wisdom\/get-involved\?open=stoic&amp;genre=seneca#stoic"><span class="bar" style="--share:100%"><span>Seneca &lt;x&gt;<\/span><b>1</);
  assert.doesNotMatch(await page("/?texts=religious"), /Seneca/);
  assert.match(front, /aria-label="Old Testament, [^"]*\. 1 text, all funded"/); // what is funded has its own colour on the wheel and in the list
  assert.equal(front.match(/<path class="paid"/g).length, 2);
  assert.match(front, /class="bar paid" style="--share:100%;--paid:100%"><span>Old Testament<\/span><b>1 of 1</);
  assert.match(front, /Already funded/);
  const map = await page("/get-involved");
  assert.match(map, /2 of 4 texts are funded/); // one done, one being labelled
  assert.equal(map.match(/class="lit"/g).length, 2);
  assert.equal(map.match(/h0/g).length, 2); // and a dim dot for each of the others
  assert.match(front, /aria-label="Seneca &lt;x&gt;, Stoic\. 1 text"/);
  assert.match(map, /Paid by &lt;us&gt;/);
  assert.match(map, /<a href="\/wisdom\/funding\/bible\/genesis" aria-label="Genesis, funded">/);
  assert.match(map, /Old Testament<\/a><i><span style="width:100%"><\/span><\/i><span>1 of 1, \$1\.23 so far/);
  const one = await page("/get-involved?open=stoic&genre=seneca");
  assert.match(one, /Only Seneca &lt;x&gt;, 1 text/);
  assert.match(one, /stoic\/letters/);
  assert.doesNotMatch(one, /stoic\/couplets/);
  assert.match(await page("/get-involved?open=stoic&genre=nothing"), /stoic\/couplets/);
});

test("the funding pages work out every cost from the database, down to a single book", async () => {
  const closed = await page("/get-involved");
  for (const x of [closed, await page("")]) assert.match(x, /<a href="https:\/\/github\.com\/joe-dalton-dev\/wisdom">our GitHub repository<\/a>/);
  assert.match(closed, /Whole collection.*?1, for \$1\.23/s);
  assert.match(closed, /\$86 to \$110/); // 100,000 words at 60 to 80 cents a thousand, and the closer estimate of $26
  assert.match(closed, /7 second copies/);
  // Both lists open: the core list to its books at once, the collection to its traditions, whose books come when one is asked for.
  assert.match(closed, /<details class="list"><summary><span class="name">Core list.*?Stoics part.*?Letters.*?<details class="list"><summary><span class="name">Whole collection/s);
  assert.match(closed, /href="\/wisdom\/get-involved\?open=stoic#stoic" aria-expanded="false"/);
  assert.doesNotMatch(closed, /Couplets/);
  const open = await page("/get-involved?open=stoic");
  assert.match(open, /<details class="list" open><summary><span class="name">Whole collection.*?Couplets/s);
  assert.match(open, /href="\/wisdom\/get-involved\?open=all#stoic" aria-expanded="true"/);
  assert.match(open, /Letters &lt;i&gt;/);
  assert.match(open, /about \$26/);
  assert.match(open, /href="\/wisdom\/funding\/stoic\/letters"/);
  assert.doesNotMatch(await page("/get-involved?open=%27%20OR%201"), /Couplets/);
  const book = await page("/funding/stoic/letters");
  assert.match(book, /\$60 to \$80/);
  assert.match(book, /Donations are not open yet/);
  assert.match(book, /Reynolds 1965/);
  // A larger book shows what is raised against the upper end of its estimate, and only real amounts from the database.
  assert.match(book, /--share:0\.0%.*?\$0 raised of about \$80<.*?\$80 to go/s);
  assert.match(closed, /Larger books, funded in parts.*?Donations are not open yet.*?funding\/stoic\/letters/s);
  assert.doesNotMatch(await page("/funding/bible/genesis"), /class="raised"/);
  await DB.prepare("INSERT INTO raised VALUES ('stoic', 'letters', 2050)").run();
  assert.match(await page("/funding/stoic/letters"), /--share:25\.6%.*?\$20\.50 raised of about \$80<.*?\$60 to go/s);
  await DB.prepare("UPDATE raised SET cents = 9000").run();
  assert.match(await page("/get-involved"), /--share:100\.0%.*?Fully funded/s);
  await DB.prepare("UPDATE raised SET cents = 0").run();
  assert.match(await page("/credits"), /We hold 1,203 texts.*?Library A<\/a><\/td><td>1,200<\/td><td><a href="https:\/\/creativecommons.org\/licenses\/by\/4.0\/"/s);
  assert.equal((await get("/funding/stoic/nothing")).status, 404);
  // A labelled book links to its pages, but on the public site only if it is published.
  assert.match(await page("/funding/bible/genesis"), /\$1\.23.*?href="\/wisdom\/gen\/1"/s);
  assert.doesNotMatch(await page("/funding/bible/john"), /href="\/wisdom\/john\/1"/);
  // One changed row changes the totals.
  await DB.prepare("UPDATE corpus SET status = 'done', cents = 7000 WHERE id = 'letters'").run();
  assert.match(await page("/?texts=philosophical"), /Core list.*?1, for \$70\.00/s);
  await DB.prepare("UPDATE corpus SET status = '', cents = NULL WHERE id = 'letters'").run();
  await DB.prepare("UPDATE meta SET value = 'https://example.com/give' WHERE key = 'support_url'").run();
  assert.match(await page("/funding/stoic/letters"), /example\.com\/give/);
  await DB.prepare("UPDATE meta SET value = '' WHERE key = 'support_url'").run();
});

test("a passage says which themes came after it was labelled, and the list says which books are behind", async () => {
  const t = await page("/gen/1/1");
  assert.match(t, /Needs another look for.*?Joy <span class="src">theme added in version 0\.2\.0/s);
  assert.doesNotMatch(t, /rule changed/); // it already carries that theme
  assert.doesNotMatch(await page("/ench/1/1"), /Needs another look/);
  assert.doesNotMatch(await page("/gen/1/2"), /Needs another look/); // not labelled at all
  const tags = await page("/progress/tags");
  assert.match(tags, />1 <span>of 2 labelled books need another look/);
  assert.match(tags, /Ench<\/a><br><span class=\"src\">version 0\.2\.0<\/span><\/td><td>Up to date/);
  assert.match(tags, /Now covers &lt;more&gt;/);
  assert.match(await page("/progress/tags", "private", { access: { aud: "x" } }), /HIDDEN idea.*HIDDEN book/s);
});

const signedIn = [ "private", { access: { aud: "x" } } ];

test("texts without labels are on the private site only, and nothing public leads to them", async () => {
  for (const p of ["/texts", "/texts/poem", "/texts/poem/1", "/texts/closed"]) {
    assert.equal((await get(p, "private")).status, 403, "not signed in");
    assert.equal((await get(p, "public")).status, 404);
    assert.equal((await get(p, "soon")).status, 302);
  }
  for (const p of ["", "/read", "/get-involved", "/funding/stoic/letters"]) assert.doesNotMatch(await page(p), /SECRET|\/wisdom\/texts/, p);
  assert.match(await page("/read", ...signedIn), /href="\/wisdom\/texts"/);
});

test("a text is listed, searched and opened, and a book's funding page leads to its words", async () => {
  assert.match(await page("/texts", ...signedIn), /5 texts/);
  const found = await page("/texts?name=poet", ...signedIn);
  assert.match(found, /SECRET Poem/);
  assert.doesNotMatch(found, /SECRET Closed/);
  assert.match(await page("/texts?name=%25", ...signedIn), /0 texts/);
  const t = await page("/texts/poem", ...signedIn);
  assert.match(t, /Known problem with this copy: partial/);
  assert.match(t, /Translated by &lt;X&gt;/);
  assert.match(t, />Part 2<\/a>/);
  assert.match(await page("/funding/stoic/letters", ...signedIn), /href="\/wisdom\/texts\/poem\/2">Read the text/);
});

test("our notes on a translation of ours look like notes, and the page says how the two belong together", async () => {
  const signedIn = ["private", { access: { aud: "x" } }];
  assert.match(await page("/texts/short/1", ...signedIn), /matched by the numbers in their editions/);
  await TEXTS.batch([TEXTS.prepare("UPDATE texts SET author = 'First Scrolls (AI-made, not checked by a person)' WHERE id = 11"), TEXTS.prepare("INSERT INTO passages VALUES (110000100002,'n','1','Note: a <doubtful> place')")]);
  try {
    for (const path of ["/texts/short/1", "/texts/short-english/1"]) {
      const t = await page(path, ...signedIn);
      assert.match(t, /<p class="src remark" lang="en" dir="ltr">Note: a &lt;doubtful&gt; place<\/p>/, path);
      assert.match(t, /The English was made for these passages\./, path);
      assert.doesNotMatch(t, /matched by the numbers/, path);
    }
  } finally {
    await TEXTS.batch([TEXTS.prepare("UPDATE texts SET author = '' WHERE id = 11"), TEXTS.prepare("DELETE FROM passages WHERE id = 110000100002")]);
  }
});

test("an original stands beside its translation, matched by number", async () => {
  for (const p of ["/texts/poem/1", "/texts/poem-english/1"]) {
    const t = await page(p, ...signedIn);
    assert.match(t, /SECRET &lt;line&gt; one/);
    const rows = t.split('<article class="verse">').slice(1);
    const at = (words) => rows.findIndex((r) => r.includes(words));
    assert.equal(at("one and two"), at("line&gt; one"), p);
    assert.equal(at("prose of three"), at("line three"), p);
    assert.ok(rows[at("line three")].indexOf("line three") < rows[at("line three")].indexOf("prose of three"), "the original comes first");
  }
  assert.match(await page("/texts/short/1", ...signedIn), /short original[\s\S]*short English/, "texts of one part need no name for it");
  assert.match(await page("/texts/poem/2", ...signedIn), /alone/);
  assert.equal((await get("/texts/poem/3", ...signedIn)).status, 404);
});

test("a text without labels plays its recording, and so does the original beside it", async () => {
  for (const p of ["/texts/poem-english/1", "/texts/poem/1"]) assert.match(await page(p, "private", { access: {} }), /<audio[^>]*src="https:\/\/ebible\.org\/poem\.mp3"[^]*You hear the Poem, read by/, p);
  assert.doesNotMatch(await page("/texts/closed/1", "private", { access: {} }), /<audio/);
});

test("a chapter with several files has a player for each, in order, and names the original's language", async () => {
  const t = await page("/texts/poem/2", ...signedIn);
  assert.match(t, /Lines 1 to 4<\/h3><audio[^>]*a\.mp3[^]*1 min\. Read by <a href="https:\/\/example\.com\/one">One<\/a>[^]*Lines 5 to 9<\/h3><audio[^>]*b\.mp3[^]*Read by <a[^>]*>Two<\/a>[^]*You hear the original Greek\. The reader may follow another edition/);
  assert.match(await page("/texts/short/1", ...signedIn), /This file holds more or less than this page: Books 1 to 3\. You hear the original Greek, read by <a[^>]*>Whole/);
});

test("a text whose rights are not cleared never shows its words", async () => {
  for (const p of ["/texts/closed", "/texts/closed/1"]) {
    const t = await page(p, ...signedIn);
    assert.match(t, /Rights not checked/);
    assert.doesNotMatch(t, /NEVER shown/);
  }
  assert.match(await page("/funding/stoic/couplets", ...signedIn), /About the copy we hold/);
});

test("the logo and the icons are served, also before the opening", async () => {
  for (const mode of ["public", "soon"]) for (const [name, type] of [["logo-3.svg", "image/svg+xml"], ["icon.svg", "image/svg+xml"], ["icon-32.png", "image/png"], ["icon-180.png", "image/png"]]) {
    const r = await get(`/${name}`, mode);
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("content-type"), type);
    assert.ok((await r.arrayBuffer()).byteLength > 1000);
  }
  assert.equal((await get("/logo-3.svg", "private")).status, 403);
  for (const p of ["/credits", "/read/john/1"]) assert.match(await (await get(p)).text(), /rel="icon" href="\/wisdom\/icon\.svg"/, p);
});

test("the Impressum shows what is set, with an address only if there is one, also before the opening", async () => {
  const ask = (mode, more = {}, path = "/impressum") => worker.fetch(asked(`https://example.com/wisdom${path}`), { DB, TEXTS, SITE_MODE: mode, IMPRINT_NAME: "A & B", IMPRINT_EMAIL: "hello@example.org", ...more }, {});
  for (const mode of ["public", "soon"]) {
    const r = await ask(mode), t = await r.text();
    assert.equal(r.status, 200);
    assert.match(t, /A &amp; B<\/p>.*mailto:hello@example\.org/s);
  }
  assert.match(await (await ask("public", { IMPRINT_ADDRESS: "Street 1\n12345 Town" })).text(), /A &amp; B<br>Street 1<br>12345 Town/);
  assert.match(await (await ask("public", {}, "/credits")).text(), /href="\/wisdom\/impressum"/);
  assert.equal((await get("/impressum")).status, 404); // nothing set: the footer leads to the main website
  assert.match(await (await get("/credits")).text(), /joedalton\.us\/impressum/);
  for (const mode of ["public", "soon"]) assert.match(await (await ask(mode, {}, "/privacy")).text(), /A &amp; B[\s\S]*hello@example\.org[\s\S]*Deleting your account/);
  assert.match(await (await ask("public", {}, "/credits")).text(), /href="\/wisdom\/privacy"/);
  const told = await (await worker.fetch(asked("https://example.com/wisdom/privacy"), { DB, TEXTS, SITE_MODE: "public", IMPRINT_NAME: "A", MAIL_FROM: "mail@example.org" }, {})).text();
  assert.match(told, /Writing to us<\/h2><p>Mail to <a href="mailto:mail@example\.org">[\s\S]*Gmail[\s\S]*Anthropic/);
  assert.equal((await get("/privacy")).status, 404);
  assert.equal((await get("/impressum", "private")).status, 403);
});

test("licences lead to their terms, and share-alike sources pass theirs on", async () => {
  const { licence } = await import("../src/html.js");
  assert.match(licence("Digital text: CC BY-SA 4.0 (Perseus).").join(""), /<a href="https:\/\/creativecommons\.org\/licenses\/by-sa\/4\.0\/">CC BY-SA 4\.0<\/a> \(Perseus\)/);
  assert.match(licence("CC BY-SA 3.0 US: credit").join(""), /by-sa\/3\.0\/us\/">/);
  assert.match(await (await get("/credits")).text(), /id="share-alike".*share alike.*by-sa\/4\.0/s);
});

test("the first page opens its costs down to single books, like the funding page", async () => {
  const shut = await page("");
  assert.match(shut, /<details class="list" open><summary><span class="name">Core list/);
  assert.match(shut, /<details class="list" open><summary><span class="name">Whole collection/);
  assert.match(shut, /class="branch" href="\/wisdom\?open=stoic#stoic" aria-expanded="false"/);
  assert.doesNotMatch(shut, /funding\/stoic\/couplets/); // a tradition brings its books only when it is opened
  const open = await page("/?open=stoic");
  assert.match(open, /href="\/wisdom\?open=all#stoic" aria-expanded="true"/);
  assert.match(open, /href="\/wisdom\/funding\/stoic\/couplets">Page for this book/);
  const religious = await page("/?texts=religious");
  assert.match(religious, /href="\/wisdom\?texts=religious&amp;open=bible#bible"/);
  assert.doesNotMatch(religious, /Stoics part|id="stoic"/);
});

test("the first page opens with what the project is for", async () => {
  const front = await page("");
  assert.match(front, /<h1>Read what was actually written<\/h1><div class="mission">/);
  assert.match(front, /We don’t judge anyone’s beliefs or criticize anyone’s faith/);
  assert.match(await page("/get-involved"), /<footer>.*We study texts, not people\. No judgment of anyone’s faith\./s); // on every page
  assert.match(front, /<p>1 book is analysed so far\. <\/p>/); // counted from the list of texts
});

test("the reader runs a labelled book on from chapter to chapter, in every version, filled from the database", async () => {
  await DB.prepare("INSERT INTO breaks VALUES ('gen.001.001','prose'),('gen.001.003','verse')").run();
  const r = await get("/read/gen");
  assert.equal(r.status, 200);
  assert.match(r.headers.get("content-security-policy"), /default-src 'none';.*; script-src 'self'; connect-src 'self'$/);
  const t = await r.text();
  assert.match(t, /<link rel="canonical" href="\/wisdom\/read\/gen\/1">/);
  assert.equal(t.match(/<section class="para /g).length, 2);
  assert.match(t, /<section class="para verse"><div class="row" id="p1\.3"><a class="n" href="\/wisdom\/gen\/1\/3">3<\/a><div class="c k-or" lang="he" dir="rtl">/);
  assert.match(t, /class="c k-ours" lang="en" dir="ltr">&lt;script&gt;alert/);
  assert.match(t, /class="c k-pub" lang="en" dir="ltr">the Word &lt;was&gt;/);
  assert.match(t, /<i lang="en" dir="ltr">Not here<\/i>/); // a verse this edition leaves out
  assert.match(t, /id="v-ours" value="ours" checked/);
  assert.match(t, /made with AI and not yet checked/);
  assert.match(t, /<details class="hear">.*<audio controls preload="none"/s);
  assert.match(t, /The end\./);
  const one = await page("/read/ench/1");
  assert.match(one, /rel="next" href="\/wisdom\/read\/ench\/2"/);
  assert.match(one, /class="c k-pub" lang="en" dir="ltr">Within &lt;our&gt; power/); // an English that is not cut into passages
  assert.match(await page("/read/ench/2"), /rel="prev" href="\/wisdom\/read\/ench\/1"/);
  for (const p of ["/read/john", "/read/john/1", "/read/gen/9", "/read/nothing", "/texts/poem/1/read"]) assert.equal((await get(p)).status, 404, p);
  assert.match(await page("/gen/1"), /href="\/wisdom\/read\/gen\/1">Read it through/);
  await DB.prepare("DELETE FROM breaks").run();
});

test("the reader's script is our own file, and only the reader and the list of books have one", async () => {
  const at = (await page("/read/gen/1")).match(/<script src="(\/wisdom(\/reader\.js\?v=[a-z0-9]+))"><\/script>/);
  const script = await get(at[2]);
  assert.match(script.headers.get("content-type"), /text\/javascript/);
  assert.match(script.headers.get("cache-control"), /immutable/);
  new Function(await script.text()); // it parses
  assert.equal((await get("/reader.js", "private")).status, 403);
  assert.ok((await page("/read")).includes(at[1]));
  for (const p of ["", "/gen/1", "/gen/1/1", "/ideas"]) {
    const r = await get(p);
    assert.doesNotMatch(await r.text(), /<script/);
    assert.doesNotMatch(r.headers.get("content-security-policy"), /script-src/);
  }
});

test("the reader shows a text of the collection, with its translation where the numbers match", async () => {
  const signedIn = (p) => page(p, "private", { access: { aud: "x" } });
  const t = await signedIn("/texts/poem/1/read");
  assert.match(t, /class="c k-or" lang="grc" dir="ltr"><span class="l">SECRET &lt;line&gt; one/);
  assert.match(t, /class="c k-pub" lang="en" dir="ltr"><span class="l">prose of one and two/);
  assert.match(t, /SECRET credit/);
  assert.match(t, /rel="next" href="\/wisdom\/texts\/poem\/2\/read"/);
  assert.match(await signedIn("/texts/poem"), /href="\/wisdom\/texts\/poem\/1\/read">Start reading/);
  assert.equal((await get("/texts/closed/1/read", "private", { access: { aud: "x" } })).status, 404);
  assert.equal((await get("/texts/poem/9/read", "private", { access: { aud: "x" } })).status, 404);
});

test("lone quotation marks join the line they belong to", async () => {
  const { tidy } = await import("../src/read.js");
  const p = (body) => ({ kind: "", ref: "", body });
  assert.deepEqual(tidy([p("one"), p("“"), p("two"), p("three"), p("”")]).map((x) => x.body), ["one", "“two", "three”"]);
});

test("the pitch says that funders have no say in the findings", async () => {
  for (const path of ["", "/get-involved", "/funding/stoic/letters"]) assert.match(await page(path), /Funders get credit, but no say in the findings\./, path);
});

test("a text names the chapter of a larger book that translates it, but never in a book whose words are withheld", async () => {
  const t = await page("/texts/short", "private", { access: { aud: "x" } });
  assert.match(t, /Older English translations of this work[\s\S]*href="\/wisdom\/texts\/poem-english\/1">Part 1<\/a>/);
  assert.doesNotMatch(t, /SECRET Closed/);
});

test("the menu leads to who is behind the site", async () => {
  assert.match(await page("/john/1"), /<nav aria-label="Main">[\s\S]*?<a href="\/wisdom\/about">About<\/a>/);
  assert.match(await page("/about"), /<a href="\/wisdom\/about" aria-current="page">About<\/a>/);
});

test("the photo on the about page is a plain picture without hidden data", async () => {
  assert.match(await page("/about"), /<img src="\/wisdom\/joe-dalton-1\.jpg" alt="Joe Dalton"/);
  const r = await get("/joe-dalton-1.jpg"), bytes = Buffer.from(await r.arrayBuffer());
  assert.equal(r.headers.get("content-type"), "image/jpeg");
  for (const hidden of ["Exif", "http://ns.adobe.com", "GPS"]) assert.equal(bytes.includes(hidden), false, hidden);
});

test("the page on agents gives the address, and is open", async () => {
  const t = await page("/agents");
  assert.doesNotMatch(t, /not open to readers yet/);
  assert.match(t, /<code>https:\/\/agents\.firstscrolls\.com\/mcp<\/code>/);
  for (const name of ["Claude", "ChatGPT", "Gemini", "VS Code"]) assert.match(t, new RegExp(`<summary>${name}</summary>`));
  assert.match(await page("/credits"), /href="\/wisdom\/agents"/);
  assert.equal((await get("/agents", "private")).status, 403);
});

test("Get involved shows the ways to help that work today, and the old address leads to it", async () => {
  const bare = await page("/get-involved");
  assert.match(bare, /aria-current="page">Get involved</);
  assert.match(bare, /<h2>Fund a book<\/h2><p>Donations are not open yet/);
  assert.match(bare, /wisdom\/discussions">Write to us on GitHub/);
  assert.match(bare, /wisdom\/blob\/main\/kit\/README\.md">/);
  assert.doesNotMatch(bare, /mailto:/); // no address is set on this copy of the site
  const mail = await (await worker.fetch(asked("https://example.com/wisdom/get-involved"), { DB, TEXTS, SITE_MODE: "public", IMPRINT_NAME: "A", IMPRINT_EMAIL: "private@example.org", MAIL_FROM: "hello@example.org" }, {})).text();
  assert.match(mail, /href="mailto:hello@example\.org\?subject=I%20can%20check%20translations"/);
  assert.doesNotMatch(mail, /private@/); // that one is for the Impressum
  const old = await get("/funding?open=stoic");
  assert.equal(old.status, 301);
  assert.equal(old.headers.get("location"), "https://example.com/wisdom/get-involved?open=stoic");
  assert.equal((await get("/funding", "private")).status, 403);
});

test("the page on who is behind the site names one person and is linked from every page", async () => {
  assert.match(await page("/about"), /work of one person, Joe Dalton/);
  for (const p of ["/credits", "/get-involved"]) assert.match(await page(p), /href="\/wisdom\/about"/);
  assert.doesNotMatch(await page("/soon", "soon"), /wisdom\/about/); // the page before the opening leads nowhere else
});
