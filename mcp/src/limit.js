// How often one person may use the tools. It keeps the cost of the databases small: everything else here only reads.
// The person is stored as a hash, one row each, which is written over from day to day.
export const A_MINUTE = 30;
export const A_DAY = 500;

/** Who is asking. Callers whom Access does not name share one count. */
export async function person(access) {
  let email;
  try { email = (await access.getIdentity())?.email; } catch (e) { console.warn(JSON.stringify({ message: "no identity", error: String(e) })); }
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`mcp:${email ? email.trim().toLowerCase() : "unnamed"}`));
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Counts one call. Returns why it is refused, or null. A refused call is not counted, so trying again costs nothing. */
export async function refused(db, who, now = Date.now()) {
  const minute = Math.floor(now / 60_000), day = Math.floor(minute / 1440);
  const counted = await db.prepare(`INSERT INTO calls (person, day, of_day, minute, of_minute) VALUES (?1, ?2, 1, ?3, 1) ON CONFLICT (person) DO UPDATE SET
      of_day = CASE WHEN day = ?2 THEN of_day + 1 ELSE 1 END, day = ?2, of_minute = CASE WHEN minute = ?3 THEN of_minute + 1 ELSE 1 END, minute = ?3
    WHERE (day <> ?2 OR of_day < ${A_DAY}) AND (minute <> ?3 OR of_minute < ${A_MINUTE}) RETURNING person`).bind(who, day, minute).first();
  if (counted) return null;
  const c = await db.prepare("SELECT day, of_day FROM calls WHERE person = ?").bind(who).first();
  return c?.day === day && c.of_day >= A_DAY
    ? `The limit of ${A_DAY} calls a day is reached. It starts again at midnight UTC.`
    : `The limit of ${A_MINUTE} calls a minute is reached. Wait a minute, then go on.`;
}
