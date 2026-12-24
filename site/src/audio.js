// The sound files, from our own store (the private R2 bucket AUDIO). The bucket has no address of its own: whoever asks for a file
// here must be someone who may read the text it holds, by the same rules as the pages.
import { HOSTED } from "./listen.js";
import { visible } from "./pages.js";
import { cleared } from "./texts.js";

const PATH = new RegExp(`^${HOSTED.replace("/wisdom", "")}(.+\\.mp3)$`);
// Reading from the store is free up to 10 million times a month (Cloudflare R2, December 2026). This many a day never gets there.
const PER_DAY = 300_000, COUNTED = 100;
export const isSound = (path) => PATH.test(path);

/** The part of a file a player asks for. Players that jump to a place ask for a part; several parts at once are answered with the whole. */
function part(header) {
  const [, from, to] = header?.match(/^bytes=(\d*)-(\d*)$/) ?? [];
  if (from) return to && +to < +from ? undefined : { offset: +from, ...(to && { length: +to - +from + 1 }) };
  return +to ? { suffix: +to } : undefined;
}

/** Whether the store may still be asked today. One request in a hundred is counted, as a hundred, so that counting costs next to nothing. */
async function room(people, wait) {
  if (!people) return true;
  const day = Math.floor(Date.now() / 86_400_000);
  if ((await people.prepare("SELECT n FROM sounds WHERE day = ?").bind(day).first("n")) >= PER_DAY) return false;
  if (Math.random() < 1 / COUNTED) wait(people.prepare("INSERT INTO sounds VALUES (?1, ?2) ON CONFLICT (day) DO UPDATE SET n = n + ?2").bind(day, COUNTED).run());
  return true;
}

export async function sound(s, { AUDIO: store, PEOPLE: people }, wait, request, path) {
  const [, name] = path.match(PATH), url = `https://${name}`;
  const allowed = await Promise.all([
    s.db.prepare(`SELECT 1 FROM recordings a JOIN books b ON b.id = a.book WHERE a.url = ? AND ${visible(s)} LIMIT 1`).bind(url).first(),
    s.texts?.prepare(`SELECT 1 FROM recordings a JOIN texts t ON t.id = a.text WHERE a.url = ? AND t.withheld = '' AND ${cleared(s, "t.")} LIMIT 1`).bind(url).first(),
  ]);
  const no = (status, says, headers) => new Response(says, { status, headers: { "cache-control": "no-store", ...headers } });
  if (!allowed.some(Boolean)) return no(404, "Not found");
  if (!(await room(people, wait))) return no(503, "The recordings have reached their limit for today. Please try again tomorrow.", { "retry-after": "3600" });
  let range = part(request.headers.get("range")), file;
  if (request.method === "HEAD") file = await store.head(name);
  else try {
    file = await store.get(name, { range });
  } catch (e) { // the store refuses a part that begins after the end
    const { size } = (await store.head(name)) ?? {};
    if (range?.offset >= size) return no(416, null, { "content-range": `bytes */${size}` });
    throw e;
  }
  if (!file) {
    console.error(JSON.stringify({ message: "sound file missing", name }));
    return no(404, "Not found");
  }
  const known = request.headers.get("if-range");
  if (range && request.method === "GET" && known && known !== file.httpEtag) [range, file] = [undefined, await store.get(name)]; // the player holds part of another version
  const { size } = file;
  const offset = range?.offset ?? (range ? Math.max(0, size - range.suffix) : 0);
  const length = Math.min(range?.length ?? size, size - offset);
  // Only the listener's own browser may keep the file: a shared copy would be open to people who may not read the text.
  return new Response(file.body ?? null, {
    status: range ? 206 : 200,
    headers: {
      "content-type": "audio/mpeg", "content-length": String(length), "accept-ranges": "bytes", etag: file.httpEtag,
      ...(range && { "content-range": `bytes ${offset}-${offset + length - 1}/${size}` }),
      "x-content-type-options": "nosniff", "cache-control": "private, max-age=86400",
    },
  });
}
