// Small local copies of the three databases, with the real table definitions.
import { readFileSync } from "node:fs";
import { getPlatformProxy } from "wrangler";

const file = (name) => readFileSync(new URL(name, import.meta.url), "utf8").replace(/--.*$/gm, "");
const run = async (db, sql) => { for (const x of sql.split(/;\s*\n/)) if (x.trim()) await db.prepare(x).run(); };
const P = (text, n, place) => text * 1e10 + n * 1e5 + place;
const text = (id, slug, title, author, language, translation, withheld, rights, words) => `INSERT INTO texts VALUES (${id},'${slug}','c/${slug}','${title}','${author}','${language}','xx','ltr',${translation},9,1,${words.length},'${title}. Credit line.','https://example.com/${slug}','','${withheld}','${rights}');
INSERT INTO chapters VALUES (${id},1,'','First part',${words.length});
${words.map((w, i) => `INSERT INTO passages VALUES (${P(id, 1, i + 1)},'','${i + 1}','${w}');`).join("\n")}\n`;

const GRAPH = `INSERT INTO books VALUES ('john',1,'Gospel of John','John','grc','ltr','SBLGNT','CC BY 4.0','',0,'verse','religious');
INSERT INTO books VALUES ('ench',2,'Enchiridion','Ench.','grc','ltr','Schenkl','CC BY-SA 4.0','',1,'passage','philosophical');
INSERT INTO passages VALUES ('john.001.001','john',0,1,1,'1:1','Ἐν ἀρχῇ ἦν ὁ λόγος','final','','none','','',0);
INSERT INTO passages VALUES ('john.001.002','john',1,1,2,'1:2','οὗτος ἦν ἐν ἀρχῇ','final','','none','','A note',1);
INSERT INTO passages VALUES ('ench.001.001','ench',0,1,1,'1.1','τὰ μέν ἐστιν ἐφʼ ἡμῖν','final','','none','','',0);
INSERT INTO translators VALUES ('john.web',1,'World English Bible','public domain','published','','');
INSERT INTO translators VALUES ('john.ours',2,'Our translation','our own work','ai','','');
INSERT INTO translations VALUES ('john.001.001','john.web','In the beginning was the Word','');
INSERT INTO translations VALUES ('john.001.001','john.ours','At the start was the Word','');
INSERT INTO translations VALUES ('john.001.002','john.web','The same was in the beginning','');
INSERT INTO labels VALUES ('T0301','theme','Ultimate reality','Spirit','The divine ground.');
INSERT INTO labels VALUES ('T0907','theme','What is in our power','Self','What depends on us.');
INSERT INTO labels VALUES ('T0408','theme','Gratitude','Self','Thanks.');
INSERT INTO findings VALUES (1,'john.001.001','theme','T0301','Ultimate reality','Spirit',3,'high',0,'λόγος',15,5);
INSERT INTO findings VALUES (2,'john.001.002','theme','T0301','Ultimate reality','Spirit',1,'low',0,'',NULL,NULL);
INSERT INTO findings VALUES (3,'ench.001.001','theme','T0907','What is in our power','Self',3,'high',0,'',NULL,NULL);
INSERT INTO meta VALUES ('not_looked_for:john','T0907');
INSERT INTO meta VALUES ('updated','2026-12-24');
INSERT INTO credits VALUES (0,'john','Greek text','SBL Greek New Testament','https://example.com','CC BY 4.0','https://example.com/by');
INSERT INTO sources VALUES ('origen',1,'john','commentary','Origen','185-253','Commentary on John','','Ed','public domain','Digital copy by X','https://example.com/o','About','by hand',0);
INSERT INTO notes VALUES ('origen.1','origen',0,'On the Word','','','The Logos is wisdom itself','','');
INSERT INTO note_passages VALUES ('origen.1','john.001.001');
INSERT INTO readings VALUES ('john.001.001','two meanings','Two meanings');
INSERT INTO reading_notes VALUES ('john.001.001',0,'Logos','Word or reason.');
INSERT INTO reading_words VALUES ('john.001.001',0,'Ἐν','In');\n`;
const TEXTS = text(1, "dao", "Daodejing", "Laozi", "Classical Chinese", 0, "", "free", ["道可道非常道", "名可名非常名"])
  + text(2, "dao-english", "Tao Te Ching", "Legge", "English", 1, "", "free", ["The Tao that can be trodden is not the enduring Tao", "The virtuous are kind"])
  + text(3, "unchecked", "Unchecked wisdom", "Someone", "English", 1, "", "check", ["enduring secrets unchecked"])
  + text(4, "closed", "Closed book", "Someone", "English", 1, "Its rights do not allow showing the text here.", "no", ["enduring secrets FORBIDDEN"])
  + text(5, "odd", "Odd book", "Someone", "English", 1, "", "no", ["enduring secrets FORBIDDEN"])
  + "INSERT INTO links VALUES (1,2,0);\n";

export async function databases() {
  const proxy = await getPlatformProxy({ configPath: new URL("../wrangler.index.jsonc", import.meta.url).pathname, persist: false });
  const { DB, TEXTS: T, SEARCH } = proxy.env;
  await run(DB, file("../../site/schema.sql")); await run(DB, GRAPH);
  await run(T, file("../../site/texts.sql")); await run(T, TEXTS);
  await run(SEARCH, file("../search.sql"));
  return { proxy, env: { DB, TEXTS: T, SEARCH } };
}
