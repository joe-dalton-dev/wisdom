// Fills the site's own store of sound files. Deployed for as long as a copy takes and then deleted: it runs once a minute, has no
// address, and copies what the lists of recordings name from the publisher straight into the bucket. The store checks each file
// against the checksum in its list and refuses a file that differs. What is there already is left alone, so it can be run again.
const AT_ONCE = 6, STARTS = 50_000; // files at the same time, and how many milliseconds of each minute new ones are begun

/** The rows of a list of recordings, which may have quoted fields. */
export function rows(csv) {
  const all = [[""]];
  let quoted = false;
  for (let i = csv.charCodeAt(0) === 0xfeff ? 1 : 0; i < csv.length; i++) {
    const c = csv[i], row = all.at(-1);
    if (c === '"' && quoted && csv[i + 1] === '"') row[row.length - 1] += csv[++i];
    else if (c === '"') quoted = !quoted;
    else if (c === "," && !quoted) row.push("");
    else if (c === "\n" && !quoted) all.push([""]);
    else if (c !== "\r" || quoted) row[row.length - 1] += c;
  }
  const [head, ...rest] = all.filter((r) => r.length > 1);
  return rest.map((r) => Object.fromEntries(head.map((k, i) => [k, r[i]])));
}

/** Every file of the lists once: its name in the store is its address at the publisher without https://. `lists` is [{ list, folder }]. */
export async function wanted(lists, get = fetch) {
  const files = new Map();
  for (const { list, folder } of lists) {
    const r = await get(list);
    if (!r.ok) throw new Error(`${list}: ${r.status}`);
    for (const x of rows(await r.text())) {
      const url = folder + x.file.split("/").map(encodeURIComponent).join("/");
      files.set(url.replace(/^https:\/\//, ""), { url, size: +x.bytes, ...(x.sha256 ? { sha256: x.sha256 } : { md5: x.md5 }) });
    }
  }
  return files;
}

export async function copy(lists, store, get = fetch, until = Date.now() + STARTS) {
  const files = await wanted(lists, get), problems = [];
  let page, copied = 0;
  do {
    page = await store.list({ cursor: page?.cursor });
    for (const o of page.objects) if (files.get(o.key)?.size === o.size) files.delete(o.key);
  } while (page.truncated);
  const left = [...files], total = left.length;
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    while (left.length && Date.now() < until) {
      const [name, { url, size, ...sum }] = left.shift();
      try {
        const r = await get(url);
        if (r.status !== 200 || +r.headers.get("content-length") !== size) {
          await r.body?.cancel();
          throw new Error(`${r.status}, ${r.headers.get("content-length")} bytes instead of ${size}`);
        }
        await store.put(name, r.body, { ...sum, httpMetadata: { contentType: "audio/mpeg" } });
        copied++;
      } catch (e) {
        problems.push(`${name}: ${e.message}`);
      }
    }
  }));
  return { missing: total, copied, problems };
}

export default {
  async scheduled(event, env) {
    const report = await copy(JSON.parse(env.LISTS), env.AUDIO).catch((e) => ({ problems: [String(e)] }));
    await env.AUDIO.put("_report.json", JSON.stringify({ at: new Date().toISOString(), ...report }));
  },
};
