// How often one person may use the tools. It keeps the cost of the databases small: everything else here only reads.
// The person is stored as a hash, one row each, which is written over from day to day.
export const A_MINUTE = 30;
export const A_DAY = 500;
// No spending limit of Cloudflare covers the databases and the key store, so these do. Together they keep the worst month, with every limit used up
// every day, near $25. The plan includes 25 billion rows read and a million writes to the key store a month; after that a billion rows cost $1 and a million writes $5.
export const READER = { minute: A_MINUTE, day: A_DAY, rows: 25_000_000 };
export const EVERYONE = { minute: 3000, day: 50_000, rows: 1_000_000_000, who: "all readers together" };
export const SIGN_INS = { minute: 3000, day: 40_000 }; // each step that writes to the key store, for everybody
export const RENEWALS = { minute: 3000, day: 40_000 }; // an app's access lasts an hour and is then renewed; for everybody
export const RENEWAL = { minute: 10, day: 100 }; // the same for one connection
const FAILED = 1_000_000; // rows, when the database gives up and doesn't say how many it read

export const hashed = async (x) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(x)))].map((b) => b.toString(16).padStart(2, "0")).join("");

/** Where a request comes from: the address, or for IPv6 its first half, because one connection has all addresses of the second. */
export function placeOf(request) {
  const ip = request.headers.get("cf-connecting-ip") ?? "none";
  if (!ip.includes(":")) return ip;
  const [front, back] = ip.split("::"), a = front.split(":"), b = back ? back.split(":") : []; // "::" stands for as many zeros as are missing
  const parts = back === undefined ? a : [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill("0"), ...b];
  return parts.slice(0, 4).map((x) => x || "0").join(":");
}

/** Who is asking on the private address. Callers whom Access does not name share one count. */
export async function person(access) {
  let email;
  try { email = (await access.getIdentity())?.email; } catch (e) { console.warn(JSON.stringify({ message: "no identity", error: String(e) })); }
  return hashed(`mcp:${email ? email.trim().toLowerCase() : "unnamed"}`);
}

/** Counts one call. Returns why it is refused, or null. A refused call is not counted, so trying again costs nothing. */
export async function refused(db, who, most = { minute: A_MINUTE, day: A_DAY }, now = Date.now()) {
  const minute = Math.floor(now / 60_000), day = Math.floor(minute / 1440);
  const counted = await db.prepare(`INSERT INTO calls (person, day, of_day, minute, of_minute, rows) VALUES (?1, ?2, 1, ?3, 1, 0) ON CONFLICT (person) DO UPDATE SET
      of_day = CASE WHEN day = ?2 THEN of_day + 1 ELSE 1 END, rows = CASE WHEN day = ?2 THEN rows ELSE 0 END, day = ?2, of_minute = CASE WHEN minute = ?3 THEN of_minute + 1 ELSE 1 END, minute = ?3
    WHERE (day <> ?2 OR (of_day < ?4 AND rows < ?6)) AND (minute <> ?3 OR of_minute < ?5) RETURNING person`).bind(who, day, minute, most.day, most.minute, most.rows ?? Number.MAX_SAFE_INTEGER).first();
  if (counted) return null;
  const c = await db.prepare("SELECT day, of_day, rows FROM calls WHERE person = ?").bind(who).first();
  const whose = most.who ? ` for ${most.who}` : "";
  if (c?.day === day && c.rows >= most.rows) return `Today's limit on searching and reading${whose} is reached. It starts again at midnight UTC.`;
  return c?.day === day && c.of_day >= most.day
    ? `The limit of ${most.day} calls a day${whose} is reached. It starts again at midnight UTC.`
    : `The limit of ${most.minute} calls a minute${whose} is reached. Wait a minute, then go on.`;
}

/** The databases in `env`, adding up in `tally` how many rows they read: that is what they cost. */
export function metered(env, tally) {
  const meter = (db) => ({ prepare: (sql) => ({ bind: (...args) => ({ async all() {
    try {
      const r = await db.prepare(sql).bind(...args).all();
      tally.rows += r.meta.rows_read ?? 0;
      return r;
    } catch (e) { tally.rows += FAILED; throw e; }
  } }) }) });
  return { ...env, DB: meter(env.DB), TEXTS: meter(env.TEXTS), SEARCH: meter(env.SEARCH) };
}

/** Notes the rows a call has read, for each of `whose`. */
export const spent = (db, whose, rows, now = Date.now()) => db.prepare("UPDATE calls SET rows = rows + ?1 WHERE day = ?2 AND person IN (SELECT value FROM json_each(?3))").bind(rows, Math.floor(now / 86_400_000), JSON.stringify(whose)).run();
