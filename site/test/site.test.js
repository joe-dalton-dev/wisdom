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
INSERT INTO books VALUES ('gen',0,'Genesis','Gen','he','rtl','Hebrew edition','PD','Not here',1),('john',1,'HIDDEN John','HIDDENJ','grc','ltr','HIDDEN edition','PD','HIDDEN missing',0);
INSERT INTO passages VALUES ('gen.001.001','gen',0,1,1,'1:1','בָּרָא אֱלֹהִים','final','','none','','',0),('gen.001.002','gen',1,1,2,'1:2','','','','none','','',0),('john.001.001','john',0,1,1,'1:1','HIDDEN λόγος','draft','HIDDEN speaker','high','','HIDDEN note',1);
INSERT INTO translators VALUES ('gen.ours',0,'Our own','ours','ai','',''),('john.web',0,'HIDDEN WEB','PD','published','','');
INSERT INTO translations VALUES ('gen.001.001','gen.ours','<script>alert(1)</script> God created',''),('john.001.001','john.web','HIDDEN word','');
INSERT INTO labels VALUES ('T0301','theme','Ultimate reality','Spirit','Def'),('T0302','theme','HIDDEN label','HIDDEN group','HIDDEN def');
INSERT INTO findings VALUES (1,'gen.001.001','theme','T0301','Ultimate reality','Spirit',3,'high',0,'אֱלֹהִים',7,8),(2,'john.001.001','theme','T0301','Ultimate reality','Spirit',3,'low',0,'λόγος',7,5),(3,'john.001.001','theme','T0302','HIDDEN label','',3,'low',0,'λόγος',7,5);
INSERT INTO credits VALUES (0,'gen','Hebrew','Edition','https://example.com','PD',''),(1,'john','HIDDEN','HIDDEN','https://example.com','PD','');
INSERT INTO plan VALUES (0,'Genesis','Done','Read it');
INSERT INTO history VALUES ('2026-12-22','gen',1,1,0),('2026-12-22','john',1,1,1);
INSERT INTO meta VALUES ('updated','2026-12-22'),('support_url',''),('featured_passage','john.001.001'),('featured_label','T0302');`;

let proxy, DB;
const get = (path, SITE_MODE = "public", ctx = {}) => worker.fetch(new Request(`https://example.com/wisdom${path}`), { DB, SITE_MODE }, ctx);
const page = async (...a) => (await get(...a)).text();

before(async () => {
  proxy = await getPlatformProxy({ configPath: new URL("../wrangler.jsonc", import.meta.url).pathname, persist: false });
  DB = proxy.env.DB;
  const sql = readFileSync(new URL("../schema.sql", import.meta.url), "utf8").replace(/--.*$/gm, "") + ROWS;
  await DB.batch(sql.split(/;\s*\n|;$/).filter((x) => x.trim()).map((x) => DB.prepare(x)));
});
after(() => proxy.dispose());

test("without a sign-in, or with an unknown mode, nothing is shown", async () => {
  for (const mode of ["private", null, "", "Public"]) {
    const r = await get("/gen/1/1", mode);
    assert.equal(r.status, 403);
    assert.equal(await r.text(), "Sign in needed.");
  }
});

test("signed in, the private site shows every book and is never cached or indexed", async () => {
  const r = await get("/john/1/1", "private", { access: { aud: "x" } });
  assert.equal(r.status, 200);
  assert.match(await r.text(), /HIDDEN <mark>λόγος<\/mark>/);
  assert.equal(r.headers.get("cache-control"), "private, no-store");
  assert.match(r.headers.get("x-robots-tag"), /noindex/);
});

test("the public site never shows anything of an unpublished book", async () => {
  for (const p of ["", "/read", "/ideas", "/ideas/T0301", "/ideas/T0301?book=john", "/progress", "/gen/1", "/gen/1/1", "/gen/1/1?finding=3", "/gen/1/2", "/john/1", "/john/1/1", "/ideas/T0302", "/nothing"]) {
    assert.doesNotMatch(await page(p), /HIDDEN/, p || "/");
  }
  for (const p of ["/john/1", "/john/1/1", "/ideas/T0302"]) assert.equal((await get(p)).status, 404);
});

test("Hebrew is marked right to left, with whole words highlighted, and AI translations say so", async () => {
  const t = await page("/gen/1/1");
  assert.match(t, /lang="he" dir="rtl">בָּרָא <mark>אֱלֹהִים<\/mark>/);
  assert.match(t, /AI translation, not yet checked/);
  assert.match(await page("/gen/1/2"), /Not here/);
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
