// The questions behind the map of ideas: one for each theme and language, as SQL for a short-lived table in the search index. See mcp/README.md.
import { ask } from "../src/fold.js";
import { RELATED, question } from "../src/related.js";

const quote = (s) => `'${s.replaceAll("'", "''")}'`;
console.log("DROP TABLE IF EXISTS atlas_questions;\nCREATE TABLE atlas_questions (theme TEXT, lang TEXT, match TEXT);");
for (const id of Object.keys(RELATED).filter((x) => x !== "love")) for (const lang of ["en", "grc", "la"]) console.log(`INSERT INTO atlas_questions VALUES (${[id, lang, ask(question(id, [lang]))].map(quote).join(",")});`);
