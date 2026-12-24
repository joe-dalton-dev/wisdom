// Lets a signed-up reader connect an AI app to their account. The agent server (mcp/) runs the sign-in for apps and shows which app is asking.
// It sends the reader here to find out who they are, and gets a code back that works once. After that it knows only the number of the
// connection, never the person, and asks before every answer what that connection may read. Functions, not constants: people.js uses them while it loads.
import { html } from "./html.js";
import { placed } from "./europe.js";
import { all, day, go, hash, levelsFor, now, run, says, secret, setCookie, cookie } from "./people.js";

const MINUTES = 5 * 60, DAYS = 30 * 86400; // how long a code and a connection last
const COOKIE = "__Secure-wisdom-connect"; // the request, while someone signs up on the way
const isRequest = (x) => /^[0-9a-f]{64}$/.test(x ?? "");

/** The page an app's sign-in leads to. Someone without an account signs up first and comes back. */
export function connect(s) {
  const request = s.query.get("request");
  if (!s.agents || !isRequest(request)) return null;
  if (!s.person) return go("/wisdom/join", [setCookie(COOKIE, request, 1800)]);
  return says(s, "Connect your AI app?", html`<p class="lead">${s.person.email}</p>
<p class="read">Your app can then search and read what your free account opens here, for 30 days. It can’t change anything, and it doesn’t learn your email address or which books you opened here. Go on only if you have just started this in your own app.</p>
<form method="post" action="/wisdom/connect"><input type="hidden" name="request" value="${request}"><button class="btn main">Connect</button> <a class="btn" href="/wisdom">Cancel</a></form>`);
}

/** Where to go after signing in: back to the app that was waiting, if there is one. */
export function waiting(s, request) {
  const id = cookie(request, COOKIE);
  return s.agents && isRequest(id) ? { to: `/wisdom/connect?request=${id}`, cookies: [setCookie(COOKIE, "", 0)] } : null;
}

export async function allow(s, _, form) {
  const request = form.get("request");
  if (!s.agents || !isRequest(request)) return null;
  const t = now(), code = secret();
  await s.people.batch([
    s.people.prepare("DELETE FROM connections WHERE expires < ?").bind(t),
    s.people.prepare("DELETE FROM connections WHERE person = ? AND code IS NOT NULL").bind(s.person.id),
    s.people.prepare("INSERT INTO connections VALUES (?, ?, ?, ?, '', ?, ?, ?)").bind(secret(), s.person.id, await hash(code), request, placed(s.cf) ?? "", t, t + MINUTES),
  ]);
  const to = new URL(s.agents);
  to.searchParams.set("code", code);
  to.searchParams.set("request", request);
  return go(to.toString());
}

/** The part of the account page about apps. */
export async function apps(s) {
  if (!s.agents) return null;
  const rows = await all(s, "SELECT * FROM connections WHERE person = ? AND code IS NULL AND expires > ? ORDER BY made DESC", s.person.id, now());
  return html`<h2>Connected AI apps</h2>${rows.length ? html`<ul class="plain">${rows.map((x) => html`<li>${x.app} <span class="src">connected on ${day(x.made)}, until ${day(x.expires)}</span> <form method="post" action="/wisdom/me/disconnect"><input type="hidden" name="connection" value="${x.id}"><button class="btn">Disconnect</button></form></li>`)}</ul>` : html`<p>None.</p>`}`;
}

export async function disconnect(s, _, form) {
  await run(s, "DELETE FROM connections WHERE id = ? AND person = ?", String(form.get("connection") ?? ""), s.person.id);
  return go("/wisdom/me?note=disconnected");
}

// ---- For the agent server, through worker.js ----

/** Turns a code into a connection, once. */
export async function redeem(db, { code, request, app } = {}) {
  if (!isRequest(code) || !isRequest(request)) return null;
  const t = now(), name = String(app ?? "").replace(/\s+/g, " ").trim().slice(0, 80) || "Unnamed app";
  const x = await db.prepare("UPDATE connections SET code = NULL, app = ?1, expires = ?2 WHERE code = ?3 AND request = ?4 AND expires > ?5 RETURNING id, country, expires").bind(name, t + DAYS, await hash(code), request, t).first();
  return x && { connection: x.id, country: x.country || null, expires: x.expires };
}

/** What a connection may read now, or null if it has ended: the reader disconnected it, deleted the account, or it is too old.
 *  `who` is the same for all connections of one person, for the limit on calls. It doesn't say who that is. */
export async function reads(db, connection) {
  if (!isRequest(connection)) return null;
  const [{ results: levels }, x] = await Promise.all([
    db.prepare("SELECT what, level FROM levels").all(),
    db.prepare("SELECT x.country, p.leave_key FROM connections x JOIN people p ON p.id = x.person WHERE x.id = ? AND x.code IS NULL AND x.expires > ?").bind(connection, now()).first(),
  ]);
  return x && { ...levelsFor(levels, true), country: x.country || null, who: await hash(`agents:${x.leave_key}`) };
}
