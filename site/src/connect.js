// Lets a signed-up reader connect an AI app to their account. The agent server (mcp/) runs the sign-in for apps and shows which app is asking.
// It sends the reader here to find out who they are, and gets a code back that works once. After that it knows only the number of the
// connection, never the person, and asks before every answer what that connection may read. Functions, not constants: people.js uses them while it loads.
import { html } from "./html.js";
import { placed } from "./europe.js";
import { all, day, go, hash, hex, levelsFor, now, run, says, secret, setCookie, cookie } from "./people.js";

const MINUTES = 5 * 60, DAYS = 30 * 86400; // how long a code and a connection last
const COOKIE = "__Secure-wisdom-connect"; // the request, while someone signs up on the way
const isRequest = (x) => /^[0-9a-f]{64}$/.test(x ?? "");
/** What the agent server says about the app that asks: the name it gave itself, without invisible signs, and the host that gets access. */
const asker = (app, to) => ({ app: [...String(app ?? "").replace(/[\p{C}\s]+/gu, " ").trim()].slice(0, 80).join(""), to: /^[\w.:+[\]-]{1,253}$/.test(to ?? "") ? to : "" });

/** The page an app's sign-in leads to. Someone without an account signs up first and comes back. */
export function connect(s) {
  const request = s.query.get("request");
  if (!s.agents || !isRequest(request)) return null;
  const { app, to } = asker(s.query.get("app"), s.query.get("to"));
  if (!s.person) return go("/wisdom/join", [setCookie(COOKIE, [request, app, to].map(encodeURIComponent).join("|"), 3600)]);
  return says(s, "Connect your AI app?", html`<p class="lead">${s.person.email}</p>
${(app || to) && html`<p class="note">${app && html`The app calls itself <b>${app}</b>. This app gave its own name, and we have not checked it. `}${to && html`Access goes to <b>${to}</b>.`}</p>`}
<p class="read">Your app can then search and read what your free account opens here, for 30 days. It can’t change anything, and it doesn’t learn your email address or which books you opened here. Go on only if you have just started this in your own app.</p>
<form method="post" action="/wisdom/connect"><input type="hidden" name="request" value="${request}"><button class="btn main">Connect</button> <a class="btn" href="/wisdom">Cancel</a></form>`);
}

/** The app that was waiting before the sign-in, if there is one: what it calls itself, and where to go on. */
export function waiting(s, request) {
  const [id, app, to] = (cookie(request, COOKIE) ?? "").split("|");
  const about = [["app", app], ["to", to]].filter(([, x]) => /^[\w.!~*'()%-]+$/.test(x ?? "")).map(([k, x]) => `&${k}=${x}`).join("");
  if (!s.agents || !isRequest(id)) return null;
  let name = "";
  try { name = asker(decodeURIComponent(app ?? "")).app; } catch { /* not our cookie: no name */ }
  return { name, to: `/wisdom/connect?request=${id}${about}`, cookies: [setCookie(COOKIE, "", 0)] };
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

/** Apps get answers only while the site itself is open, or where AGENTS_TEST is set for a private test. */
const answers = (env) => env.SITE_MODE === "public" || env.AGENTS_TEST === "on";

async function sealed(key, text) {
  const bytes = (x) => new TextEncoder().encode(x);
  const k = await crypto.subtle.importKey("raw", bytes(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(new Uint8Array(await crypto.subtle.sign("HMAC", k, bytes(text))));
}

/** Turns a code into a connection, once. */
export async function redeem(env, { code, request, app } = {}) {
  if (!answers(env) || !isRequest(code) || !isRequest(request)) return null;
  const t = now(), name = String(app ?? "").replace(/\s+/g, " ").trim().slice(0, 80) || "Unnamed app";
  const x = await env.PEOPLE.prepare("UPDATE connections SET code = NULL, app = ?1, expires = ?2 WHERE code = ?3 AND request = ?4 AND expires > ?5 RETURNING id, country, expires").bind(name, t + DAYS, await hash(code), request, t).first();
  return x && { connection: x.id, country: x.country || null, expires: x.expires };
}

/** What a connection may read now, or null if it has ended: the reader disconnected it, deleted the account, or it is too old.
 *  { closed: true } means not now, for anyone: the app keeps its connection and can try again later.
 *  `who` is for the limit on calls: the same for one address all day, also after deleting the account and signing up again. The next day
 *  it is another one, and only this Worker's WHO_KEY could tell whose it is. */
export async function reads(env, connection) {
  if (!isRequest(connection)) return null;
  if (!answers(env) || !env.WHO_KEY) return { closed: true };
  const db = env.PEOPLE;
  const [{ results: levels }, x] = await Promise.all([
    db.prepare("SELECT what, level FROM levels").all(),
    db.prepare("SELECT x.country, p.email FROM connections x JOIN people p ON p.id = x.person WHERE x.id = ? AND x.code IS NULL AND x.expires > ?").bind(connection, now()).first(),
  ]);
  return x && { ...levelsFor(levels, true), country: x.country || null, who: await sealed(env.WHO_KEY, `${x.email.toLowerCase()} ${Math.floor(now() / 86400)}`) };
}
