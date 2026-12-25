import { html } from "./html.js";
import { allow, apps, connect, disconnect, waiting } from "./connect.js";
import { layout } from "./pages.js";
import { botCheck, isPerson } from "./robots.js";

// Free sign-up by a link in an email, the mailing list, and the owner's page about both. The tables are in site/people.sql.
const HOUR = 3600, DAY = 24 * HOUR;
const ENTER = HOUR / 2, CONFIRM = 7 * DAY, SESSION = 90 * DAY; // how long a sign-in link, a mailing list link and a sign-in last
const PER_EMAIL = 10, PER_PLACE = 20, PER_DAY = 180, FOR_NEW = 140; // emails of one kind to one address in an hour, requests from one place in an hour, emails in a day (Cloudflare allows this account 200), and how many of those may go to new addresses, so that readers can always sign in
const PER_PAGE = 100;
export const WORDING = "Yes, send me the newsletter: new books, who sponsored them, and new findings. I can leave the list at any time.";
const LEVELS = { visitor: "Everyone", member: "Signed up", tester: "Testers only" };
const TEXTS = { free: "Texts free to publish", noncommercial: "Texts free for non-commercial use" }; // the only texts that can be opened. Unchecked and closed ones stay with the testers.
const TRIES = 5; // for one code
const SESSION_COOKIE = "__Secure-wisdom", ASKED_COOKIE = "__Secure-wisdom-asked", VIEW_COOKIE = "__Secure-wisdom-view";
const VIEWS = ["visitor", "europe"]; // what a tester can look as: a visitor elsewhere, or one in Europe (europe.js)

export const now = () => Math.floor(Date.now() / 1000);
export const all = async (s, sql, ...args) => (await s.people.prepare(sql).bind(...args).all()).results;
const first = (s, sql, ...args) => s.people.prepare(sql).bind(...args).first();
export const run = async (s, sql, ...args) => (await s.people.prepare(sql).bind(...args).run()).meta.changes;
export const hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
export const secret = () => hex(crypto.getRandomValues(new Uint8Array(32)));
export const hash = async (x) => hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(x))));
const plural = (n, word) => `${Number(n).toLocaleString("en")} ${word}${n === 1 ? "" : "s"}`;
export const day = (t) => new Date(t * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const minute = (t) => `${day(t)}, ${new Date(t * 1000).toISOString().slice(11, 16)} UTC`;
export const cookie = (request, name) => request.headers.get("cookie")?.split(/;\s*/).find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1);
export const setCookie = (name, value, age) => `${name}=${value}; Path=/wisdom; Max-Age=${age}; HttpOnly; Secure; SameSite=Lax`;
export const go = (to, cookies = []) => {
  const headers = new Headers({ location: to, "cache-control": "no-store" });
  for (const c of cookies) headers.append("set-cookie", c);
  return new Response(null, { status: 303, headers });
};
const address = (x) => {
  const email = String(x ?? "").trim().toLowerCase();
  return email.length <= 254 && /^[^\s@<>()",;:\\[\]]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(email) ? email : null;
};
/** Where someone signs up: the country, and in the United States the state. Nothing closer is kept. */
const from = (cf) => (/^[A-Z]{2}$/.test(cf?.country ?? "") ? [cf.country, cf.country === "US" && /^[A-Z]{2}$/.test(cf.regionCode ?? "") ? cf.regionCode : ""] : ["", ""]);
const COUNTRIES = new Intl.DisplayNames(["en"], { type: "region" });
const country = (p) => (p.country ? `${COUNTRIES.of(p.country)}${p.region && `, ${p.region}`}` : "Not known");
export const says = (s, title, body) => layout(s, title, null, html`<div class="wrap"><h1>${title}</h1>${body}</div>`);

/** The books and the kinds of texts that open for a visitor, or for someone signed up. */
export function levelsFor(levels, member) {
  const reads = (kind) => levels.filter((x) => (x.level === "visitor" || (member && x.level === "member")) && x.what.startsWith(kind)).map((x) => x.what.slice(kind.length));
  return { books: reads("book:"), rights: reads("texts:").filter((x) => Object.hasOwn(TEXTS, x)) };
}

/** Who is asking, and which books and texts they may read. `closed` is true on the private site. */
export async function reader(request, db, closed) {
  const token = cookie(request, SESSION_COOKIE);
  const [{ results: levels }, person] = await Promise.all([
    db.prepare("SELECT what, level FROM levels").all(),
    /^[0-9a-f]{64}$/.test(token ?? "") ? db.prepare("SELECT p.* FROM sessions x JOIN people p ON p.id = x.person WHERE x.hash = ? AND x.expires > ?").bind(await hash(token), now()).first() : null,
  ]);
  const preview = closed ? cookie(request, VIEW_COOKIE) : "";
  if (closed && !VIEWS.includes(preview)) return { person, books: null, rights: null, locked: [] };
  const at = (level, kind) => levels.filter((x) => x.level === level && x.what.startsWith(kind)).map((x) => x.what.slice(kind.length));
  return { person, preview, ...levelsFor(levels, Boolean(person)), opens: levelsFor(levels, true), locked: person ? [] : at("member", "book:"), lockedTexts: !person && at("member", "texts:").some((x) => Object.hasOwn(TEXTS, x)) };
}

/** Notes which book a signed-up reader opened, unless they turned that off. The database is asked again, in case they did so a moment ago. */
export const remember = (db, person, book) => person.track && db.batch([
  db.prepare("UPDATE people SET seen = ? WHERE id = ? AND track = 1").bind(now(), person.id),
  ...(book ? [db.prepare("INSERT INTO visits SELECT id, ?2, ?3, ?3, 1 FROM people WHERE id = ?1 AND track = 1 ON CONFLICT (person, book) DO UPDATE SET last = excluded.last, pages = pages + 1").bind(person.id, book, now())] : []),
]);

/** What someone sees at the address of a book that opens with the free sign-up. */
export const gate = (s, title) => says(s, "Free to read after you sign up", html`<p class="lead">${title} ${title === "This collection" ? "opens" : "opens to you"} once you sign up. It costs nothing.</p><p><a class="btn main" href="/wisdom/join">Sign up free</a> <a class="btn" href="/wisdom/read">See what is open now</a></p>`);

// ---- Sending -------------------------------------------------------------------------------------------------------------

const KINDS = {
  enter: { life: ENTER, path: "/enter", subject: "Your link and code to sign in", line: "Use this link to sign in. It works once, for 30 minutes.", button: "Sign in", none: "If you didn't ask for it, ignore this email and nothing happens." },
  list: { life: CONFIRM, path: "/list", subject: "Please confirm that you want our emails", line: "You asked for our newsletter about new books, who sponsored them, and new findings. Please confirm it with this link, within 7 days.", button: "Confirm", none: "If you don't confirm, you will not be on the list." },
};

/** Sends one link, with a code if there is one. Gives back the link's hash, or false if there have been too many. */
async function send(s, purpose, email, wantsList = false, code = "") {
  const k = KINDS[purpose], key = secret(), t = now(), hashed = await hash(key);
  const made = await run(s, `INSERT INTO links SELECT ?1, ?2, ?3, ?4, ?5, ?6, NULL
    WHERE (SELECT COUNT(*) FROM links WHERE email = ?3 AND purpose = ?2 AND made > ?5 - ${HOUR}) < ${PER_EMAIL} AND (SELECT COUNT(*) FROM links WHERE made > ?5 - ${DAY}) < CASE WHEN EXISTS (SELECT 1 FROM people WHERE email = ?3) THEN ${PER_DAY} ELSE ${FOR_NEW} END`, hashed, purpose, email, wantsList ? 1 : 0, t, t + k.life);
  if (!made) return false;
  const to = `${s.root}${k.path}?key=${key}`;
  const typed = code && `Or type this code into the page where you asked for it: ${code.slice(0, 4)} ${code.slice(4)}`;
  const secretly = "Only type it into First Scrolls, and never give it to anyone.";
  try {
    await s.mail.send({
      to: email, from: { email: s.from, name: "First Scrolls" }, subject: k.subject,
      text: `${k.line}\n\n${to}\n\n${typed && `${typed}\n${secretly}\n\n`}${k.none}\n`,
      html: html`<p>${k.line}</p><p><a href="${to}">${k.button}</a></p><p>Or copy this address into your browser:<br>${to}</p>${typed && html`<p>${typed}<br>${secretly}</p>`}<p>${k.none}</p>`.toString(),
    });
  } catch (e) {
    await run(s, "DELETE FROM links WHERE hash = ?", hashed);
    throw e;
  }
  return hashed;
}

/** Asks someone who is signed in to confirm that they want the emails. */
async function askList(s, person) {
  if (person.list === "yes") return true;
  if (!(await send(s, "list", person.email))) return false;
  await run(s, "UPDATE people SET list = 'asked', list_wording = ?, list_asked = ? WHERE id = ?", WORDING, now(), person.id);
  return true;
}

/** Where a request comes from: the address, or for IPv6 the part that belongs to one connection. `parts` 3 takes in a whole customer of a provider. */
export function placeOf(request, parts = 4) {
  const ip = request.headers.get("cf-connecting-ip") ?? "none";
  return ip.includes(":") ? ip.split(":").slice(0, parts).join(":") : ip;
}

/** Counts a request from one place. Gives back 0, or in how many minutes the next one is possible. The address itself is never kept: only a hash with a salt that is thrown away after a day. */
async function tooMany(s, request) {
  const t = now(), place = placeOf(request, 3);
  const today = `salt:${Math.floor(t / DAY)}`;
  await s.people.batch([
    s.people.prepare("DELETE FROM tries WHERE at < ?").bind(t - DAY),
    s.people.prepare("DELETE FROM links WHERE made < ?1 AND expires < ?2").bind(t - DAY, t),
    s.people.prepare("DELETE FROM codes WHERE link NOT IN (SELECT hash FROM links WHERE expires > ?)").bind(t),
    s.people.prepare("DELETE FROM sessions WHERE expires < ?").bind(t),
    s.people.prepare("INSERT INTO tries SELECT ?1 || ':' || ?2, ?3 WHERE NOT EXISTS (SELECT 1 FROM tries WHERE who LIKE ?1 || ':%')").bind(today, secret(), t),
  ]);
  const { who: salt } = await first(s, "SELECT who FROM tries WHERE who LIKE ? || ':%' ORDER BY who LIMIT 1", today);
  const who = await hash(salt + place);
  if (await run(s, `INSERT INTO tries SELECT ?1, ?2 WHERE (SELECT COUNT(*) FROM tries WHERE who = ?1 AND at > ?2 - ${HOUR}) < ${PER_PLACE}`, who, t)) return 0;
  return minutesTo((await first(s, "SELECT MIN(at) AS at FROM (SELECT at FROM tries WHERE who = ? ORDER BY at DESC LIMIT ?)", who, PER_PLACE)).at);
}

/** The minutes until something is more than an hour old. */
const minutesTo = (at) => Math.max(1, Math.ceil((at + HOUR + 1 - now()) / 60));
const later = (s, minutes, email) => [429, join(s, minutes ? `There were too many requests. You can try again in ${plural(minutes, "minute")}.` : "We can’t send any more emails today. Please try again tomorrow.", email)];

// ---- Pages for visitors --------------------------------------------------------------------------------------------------

const KEY = "There is no password here. Your email account is your key, so protect it with a strong password from a password manager and with two-step sign-in.";
const join = (s, problem = "", email = "") => says(s, problem ? "We did not send a link" : s.app ? "Sign in to connect your AI app" : "Sign up free or sign in", html`${problem ? html`<p class="problem" role="alert">${problem}</p>` : s.app ? html`<p class="lead">${s.app.name ? html`An app that calls itself <b>${s.app.name}</b> is waiting.` : "Your AI app is waiting."} Sign in, and we bring you back to connect it.</p>
<p class="read">Enter your email address and we send you a link and a code. New here? The same form makes your free account.</p>` : html`<p class="lead">Enter your email address and we send you a link. It costs nothing.</p>`}
<form method="post" action="/wisdom/join" class="stack"><label for="email">Email address</label><input id="email" name="email" type="email" autocomplete="email" required maxlength="254" value="${email}">
<label class="tick"><input type="checkbox" name="list" value="yes"> <span>${WORDING} (Optional)</span></label>
<p class="trap" aria-hidden="true"><label>Leave this empty <input name="website" tabindex="-1" autocomplete="off"></label></p>
${botCheck(s.robots)}<button class="btn main">Send me the link</button><p class="src">${KEY}</p></form>
<h2>What we keep</h2><p class="read">Your email address, when and from which country you signed up (in the US also the state), when you last visited, and which books you opened. We use it to see what people read. Only we can see it. On your account page you can turn off the record of your visits and books, or delete everything, at any time. Signing in sets a cookie, which keeps you signed in for 90 days.${s.robots?.key && " A check by Cloudflare keeps robots out of this form."} <a href="${s.imprint?.name ? "/wisdom/privacy" : "https://joedalton.us/privacy"}">Read all of it</a></p>`);

async function askJoin(s, request, form) {
  if (form.get("website")) return says(s, "Look in your inbox", html`<p>The link is on its way.</p>`); // only a program fills in the hidden field
  const email = address(form.get("email"));
  if (!email) return [400, join(s, "That doesn't look like an email address. Please check it.", String(form.get("email") ?? "").slice(0, 254))];
  if (s.onlyTo && email !== (await s.onlyTo()) && !(await s.isOwner())) return [403, join(s, "The site is still closed, so you can only try this with the address you signed in to the private site with.", email)];
  if (!(await isPerson(s.robots, form.get("cf-turnstile-response")))) return [403, join(s, "The check that keeps robots out did not finish. Please wait until it shows a tick, then press the button again.", email)];
  const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1e8).padStart(8, "0"), browser = secret();
  const wait = await tooMany(s, request);
  if (wait) return later(s, wait, email);
  const link = await send(s, "enter", email, form.get("list") === "yes", code);
  if (!link) {
    const { n, at } = await first(s, "SELECT COUNT(*) AS n, MIN(made) AS at FROM (SELECT made FROM links WHERE email = ? AND purpose = 'enter' AND made > ? ORDER BY made DESC LIMIT ?)", email, now() - HOUR, PER_EMAIL);
    return later(s, n >= PER_EMAIL ? minutesTo(at) : 0, email);
  }
  await run(s, "INSERT INTO codes (browser, link, code, app) VALUES (?, ?, ?, ?)", await hash(browser), link, await hash(`${browser} ${code}`), s.app ? 1 : 0);
  return go("/wisdom/join/code", [setCookie(ASKED_COOKIE, browser, ENTER)]); // a page that can be loaded again: phones do that after a look at the mail
}

/** The browser that asked for an email, and what was sent, as long as the link and the code last. */
async function asked(s, request) {
  const browser = cookie(request, ASKED_COOKIE);
  if (!/^[0-9a-f]{64}$/.test(browser ?? "")) return null;
  const row = await first(s, "SELECT c.*, l.email, l.wants_list, l.used FROM codes c JOIN links l ON l.hash = c.link WHERE c.browser = ? AND c.tries < ? AND l.expires > ?", await hash(browser), TRIES, now());
  return row && { ...row, cookie: browser };
}

const inbox = (s, email, problem = "") => says(s, "Look in your inbox", html`${problem && html`<p class="problem" role="alert">${problem}</p>`}<p class="lead">We sent an email to ${email}. Type the code from it here${s.app ? ", and we bring you back to your app" : ", or open the link in it"}.</p>
<form method="post" action="/wisdom/join/code" class="stack"><label for="code">Code from the email</label><input id="code" name="code" inputmode="numeric" autocomplete="one-time-code" required maxlength="20"><button class="btn main">Sign in</button></form>
<p class="read">${s.app && "Keep this page open while you look. "}The code works for 30 minutes. Nothing there after a few minutes? Look in your spam folder, or <a href="/wisdom/join">ask for a new email</a>.</p>`);

async function askCode(s, request, form) {
  const sent = await asked(s, request);
  if (!sent) return [410, says(s, "This code no longer works", html`<p>It was used already, it is too old, or there were too many wrong tries.</p><p><a class="btn main" href="/wisdom/join">Get a new one</a></p>`)];
  // Each try is counted before the code is looked at, so that many at the same moment don't get more.
  if (!(await run(s, "UPDATE codes SET tries = tries + 1 WHERE browser = ? AND tries < ?", sent.browser, TRIES))) return [429, join(s, "There were too many wrong tries. Please ask for a new email.")];
  const code = String(form.get("code") ?? "").replace(/\D/g, "");
  if (!(await run(s, "DELETE FROM codes WHERE browser = ? AND code = ?", sent.browser, await hash(`${sent.cookie} ${code}`)))) return [403, inbox(s, sent.email, "That is not the code from our latest email. Please check it.")];
  await run(s, "UPDATE links SET used = ? WHERE hash = ? AND used IS NULL", now(), sent.link);
  return signIn(s, sent.used ? { ...sent, wants_list: 0 } : sent);
}

const open = async (s, purpose, key) => (/^[0-9a-f]{64}$/.test(key ?? "") ? first(s, "SELECT * FROM links WHERE hash = ? AND purpose = ? AND used IS NULL AND expires > ?", await hash(key), purpose, now()) : null);
const used = async (s, purpose, key) => (/^[0-9a-f]{64}$/.test(key ?? "") ? first(s, "UPDATE links SET used = ?3 WHERE hash = ?1 AND purpose = ?2 AND used IS NULL AND expires > ?3 RETURNING *", await hash(key), purpose, now()) : null);
const stale = (s) => [410, says(s, "This link no longer works", html`<p>It was used already, or it is too old.</p><p><a class="btn main" href="/wisdom/join">Get a new link</a></p>`)];
// Opening a link changes nothing until the button is pressed, because mail programs open links to check them.
const press = (action, key, button) => html`<form method="post" action="${action}"><input type="hidden" name="key" value="${key}"><button class="btn main">${button}</button></form>`;

async function enter(s, request, form) {
  const link = await used(s, "enter", form.get("key"));
  if (!link) return stale(s);
  // Opened in another browser than the one where the app waits: the code still works there.
  const elsewhere = !s.app && (await first(s, "SELECT 1 FROM codes WHERE link = ? AND app = 1", link.hash));
  return signIn(s, link, elsewhere ? "app" : "in");
}

/** Signs in whoever could read the email, and makes the account if it is a new address. */
async function signIn(s, link, note = "in") {
  const t = now(), token = secret();
  await run(s, "INSERT INTO people (email, joined, seen, leave_key, country, region) VALUES (?1, ?2, ?2, ?3, ?4, ?5) ON CONFLICT (email) DO UPDATE SET seen = excluded.seen", link.email, t, secret(), ...from(s.cf));
  const person = await first(s, "SELECT * FROM people WHERE email = ?", link.email);
  await run(s, "INSERT INTO sessions VALUES (?, ?, ?)", await hash(token), person.id, t + SESSION);
  if (link.wants_list) {
    let list = "later";
    try {
      if (await askList(s, person)) list = "list";
    } catch (e) { // the sign-in itself worked
      console.error(JSON.stringify({ message: "list email failed", error: String(e) }));
    }
    if (note === "in") note = list;
  }
  return go(s.app?.to ?? `/wisdom/me?note=${note}`, [setCookie(SESSION_COOKIE, token, SESSION), setCookie(ASKED_COOKIE, "", 0), ...(s.app?.cookies ?? [])]);
}

const NOTES = {
  in: "You are signed in.",
  app: "You are signed in here. To connect your AI app, go back to the page where you asked for this email and type in the code from it.",
  list: "You are signed in. We sent you a second email: please confirm in it that you want to join the mailing list.",
  asked: "We sent you an email. Please confirm in it that you want to join the mailing list.",
  later: "We could not send the email for the mailing list just now. Please ask for it again below, later today.",
  left: "You have left the mailing list.",
  off: "We deleted the list of books you opened, and we no longer note what you read.",
  on: "We note the books you open again.",
  disconnected: "The app is disconnected. It can’t read here any more.",
};
async function me(s) {
  if (!s.person) return go("/wisdom/join");
  const p = s.person, note = NOTES[s.query.get("note")];
  const seen = await named(s, await all(s, "SELECT * FROM visits WHERE person = ? ORDER BY last DESC LIMIT 200", p.id));
  return says(s, "Your account", html`${note && html`<p class="note" role="status">${note}${["in", "list"].includes(s.query.get("note")) && html` <a href="/wisdom/read">Choose a book to read</a>`}</p>`}<p class="lead">${p.email}</p><p class="src">Signed up on ${day(p.joined)}${p.country && ` from ${country(p)}`}.</p>
<p class="read">${KEY}</p>
<h2>Mailing list</h2>${p.list === "yes" ? html`<p>You are on the list since ${day(p.list_confirmed)}.</p><form method="post" action="/wisdom/me/leave"><button class="btn">Leave the list</button></form>` : html`<p>${p.list === "asked" ? "You asked to join, but have not confirmed it yet. Look for our email, or ask for a new one." : "You are not on the list."}</p>
<form method="post" action="/wisdom/me/list" class="stack"><label class="tick"><input type="checkbox" name="list" value="yes" required> <span>${WORDING}</span></label><button class="btn">Send me the email to confirm</button></form>`}
<h2>Books you opened</h2>${seen.length ? html`<ul class="plain">${seen.map((v) => html`<li><a href="${v.to}">${v.name}</a> <span class="src">${plural(v.pages, "page")}, last on ${day(v.last)}</span></li>`)}</ul>` : html`<p>${p.track ? "None yet." : "We don’t note what you read."}</p>`}
${p.track ? html`<p class="read">We note these to see what people read. You can turn that off. It also deletes the list, and you can still read everything.</p><form method="post" action="/wisdom/me/track"><button class="btn" name="track" value="off">Don’t note what I read</button></form>` : html`<form method="post" action="/wisdom/me/track"><button class="btn" name="track" value="on">Note the books I open</button></form>`}
${await apps(s)}
<h2>Leave</h2><form method="post" action="/wisdom/me/out"><button class="btn">Sign out</button></form>
<h2>Delete my account</h2><p class="read">You can delete your account and everything we keep about you yourself, at any time.</p><p><a class="btn" href="/wisdom/me/delete">Delete my account</a></p>`);
}

/** The names of the books in some visits. */
async function named(s, visits) {
  const slugs = visits.filter((v) => v.book.startsWith("text:")).map((v) => v.book.slice(5));
  const [books, texts] = await Promise.all([
    s.db.prepare("SELECT id, title FROM books").all(),
    slugs.length > 0 && s.library ? s.library.prepare("SELECT slug, title FROM texts WHERE slug IN (SELECT value FROM json_each(?))").bind(JSON.stringify([...new Set(slugs)])).all() : { results: [] },
  ]);
  const names = new Map([...books.results.map((b) => [b.id, b.title]), ...texts.results.map((t) => [`text:${t.slug}`, t.title])]);
  return visits.map((v) => ({ ...v, name: names.get(v.book) ?? v.book, to: v.book.startsWith("text:") ? `/wisdom/texts/${v.book.slice(5)}` : `/wisdom/${v.book}/1` }));
}

async function confirmList(s, request, form) {
  const link = await used(s, "list", form.get("key"));
  const t = now();
  if (!link || !(await run(s, "UPDATE people SET list = 'yes', list_confirmed = ?, list_left = NULL WHERE email = ? AND list = 'asked'", t, link.email))) return stale(s);
  return says(s, "You are on the list", html`<p class="lead">Thank you. You can leave the list at any time, from any email we send or on your account page.</p><p><a class="btn main" href="/wisdom">Go to the site</a></p>`);
}

const leave = (s, where, value) => run(s, `UPDATE people SET list = 'left', list_left = ? WHERE ${where} AND list IN ('asked', 'yes')`, now(), value);
const signedIn = (then) => (s, ...rest) => (s.person ? then(s, ...rest) : go("/wisdom/join"));

// ---- The owner's page ----------------------------------------------------------------------------------------------------

const LIST = { "": "No", asked: "Asked, not confirmed", yes: "Yes", left: "Left" };

async function people(s) {
  const t = now();
  const [sum, levels, { results: books }, places] = await Promise.all([
    first(s, "SELECT COUNT(*) n, COALESCE(SUM(seen > ?1), 0) week, COALESCE(SUM(list = 'yes'), 0) list, COALESCE(SUM(list = 'asked'), 0) asked FROM people", t - 7 * DAY),
    all(s, "SELECT what, level FROM levels"),
    s.db.prepare("SELECT id, title FROM books ORDER BY position").all(),
    all(s, "SELECT country, '' region, COUNT(*) n FROM people GROUP BY country ORDER BY n DESC, country"),
  ]);
  const last = Math.max(1, Math.ceil(sum.n / PER_PAGE)), at = Math.min(last, Math.max(1, Number.parseInt(s.query.get("page") ?? "1", 10) || 1));
  const rows = await all(s, `SELECT * FROM people ORDER BY seen DESC, id LIMIT ${PER_PAGE} OFFSET ${(at - 1) * PER_PAGE}`);
  const visits = Map.groupBy(await named(s, await all(s, "SELECT * FROM visits WHERE person IN (SELECT value FROM json_each(?)) ORDER BY last DESC", JSON.stringify(rows.map((p) => p.id)))), (v) => v.person);
  const level = new Map(levels.map((x) => [x.what, x.level]));
  const pick = (what, name, note = "") => html`<tr><td><label for="${what}">${name}</label>${note && html` <span class="src">${note}</span>`}</td><td><select id="${what}" name="${what}">${Object.entries(LEVELS).map(([k, label]) => (k === (level.get(what) ?? "tester") ? html`<option value="${k}" selected>${label}</option>` : html`<option value="${k}">${label}</option>`))}</select></td></tr>`;
  const books_of = (p) => {
    if (!p.track) return "Not noted, by their choice";
    const of = visits.get(p.id) ?? [], line = (v) => html`<li>${v.name} <span class="src">${plural(v.pages, "page")}, ${day(v.last)}</span></li>`;
    return of.length ? html`<details><summary>${plural(of.length, "book")}</summary><ul class="plain">${of.map(line)}</ul></details>` : "None";
  };
  return says(s, "People", html`${s.query.get("note") === "saved" && html`<p class="note" role="status">Saved.</p>`}<p class="lead">${plural(sum.n, "person").replace("persons", "people")} signed up. ${sum.week} visited in the last 7 days. ${sum.list} on the mailing list${sum.asked > 0 && `, ${sum.asked} asked but not confirmed`}.</p>${places.length > 0 && html`<p>${places.map((x) => `${country(x)}: ${x.n}`).join(". ")}.</p>`}
${rows.length > 0 && html`<div class="scroll"><table class="people"><thead><tr><th>Email</th><th>Signed up</th><th>From</th><th>Last visit</th><th>Books opened</th><th>Mailing list</th><th><span class="src">Remove</span></th></tr></thead><tbody>${rows.map((p) => html`<tr><td>${p.email}</td><td>${day(p.joined)}</td><td>${country(p)}</td><td>${minute(p.seen)}</td><td>${books_of(p)}</td><td>${LIST[p.list]}${p.list === "yes" && html` <span class="src">since ${day(p.list_confirmed)}</span>`}</td>
<td><details><summary>Remove</summary><form method="post" action="/wisdom/people/remove"><input type="hidden" name="person" value="${p.id}"><button class="btn">Delete ${p.email} for good</button></form></details></td></tr>`)}</tbody></table></div>`}
${last > 1 && html`<nav class="step" aria-label="Pages">${at > 1 && html`<a class="btn" href="?page=${at - 1}">Page ${at - 1}</a>`}<span class="src">Page ${at} of ${last}</span>${at < last && html`<a class="btn" href="?page=${at + 1}">Page ${at + 1}</a>`}</nav>`}
<h2>Who may read what</h2><p class="read">Everyone: open without signing up. Signed up: opens with the free sign-up. Testers only: seen only by people you let sign in to the private site. A new book starts with testers only.</p>
<form method="post" action="/wisdom/people/levels"><table class="people">${books.map((b) => pick(`book:${b.id}`, b.title))}${Object.entries(TEXTS).map(([k, name]) => pick(`texts:${k}`, name, "not labelled yet"))}</table><p class="src">Texts whose rights are not checked, and texts that may not be shown, always stay with the testers.</p><button class="btn main">Save</button></form>`);
}

async function saveLevels(s, request, form) {
  const { results: books } = await s.db.prepare("SELECT id FROM books").all();
  const rows = [...books.map((b) => `book:${b.id}`), ...Object.keys(TEXTS).map((k) => `texts:${k}`)].map((what) => [what, form.get(what)]).filter(([, level]) => Object.hasOwn(LEVELS, level ?? ""));
  if (rows.length) await s.people.batch(rows.map(([what, level]) => s.people.prepare("INSERT INTO levels VALUES (?, ?) ON CONFLICT (what) DO UPDATE SET level = excluded.level").bind(what, level)));
  return go("/wisdom/people?note=saved");
}

const owner = (then) => async (s, ...rest) => ((await s.isOwner()) ? then(s, ...rest) : null);

const GET = {
  "/join": (s) => (s.person ? go(s.app?.to ?? "/wisdom/me") : join(s)),
  "/enter": async (s) => {
    const key = s.query.get("key"), link = await open(s, "enter", key);
    return link ? says(s, "Sign in", html`<p class="lead">Sign in as ${link.email}?</p>${press("/wisdom/enter", key, "Sign in")}`) : stale(s);
  },
  "/list": async (s) => {
    const key = s.query.get("key"), link = await open(s, "list", key);
    return link ? says(s, "Join the mailing list", html`<p class="lead">${link.email}</p><p>${WORDING}</p>${press("/wisdom/list", key, "Confirm")}`) : stale(s);
  },
  "/list/leave": (s) => says(s, "Leave the mailing list", press("/wisdom/list/leave", s.query.get("key") ?? "", "Leave the list")),
  "/join/code": async (s, request) => { const sent = await asked(s, request); return sent ? inbox(s, sent.email) : go("/wisdom/join"); },
  "/me": me,
  "/connect": connect,
  "/me/delete": signedIn((s) => says(s, "Delete your account?", html`<p class="lead">${s.person.email}</p><p class="read">This deletes your address, the list of books you opened and your place on the mailing list from the site at once. It can’t be undone. Our provider’s backups hold them for up to 30 more days, then they are gone for good.</p><form method="post" action="/wisdom/me/delete"><button class="btn main">Delete everything</button> <a class="btn" href="/wisdom/me">Keep my account</a></form>`)),
  "/me/deleted": (s) => says(s, "Your account is deleted", html`<p class="lead">We no longer have your address or the books you opened, and you are off the mailing list. You can sign up again at any time.</p><p><a class="btn main" href="/wisdom">Go to the site</a></p>`),
  "/people": owner(people),
};
const POST = {
  "/join": askJoin,
  "/join/code": askCode,
  "/enter": enter,
  "/list": confirmList,
  "/list/leave": async (s, request, form) => {
    await leave(s, "leave_key = ?", String(form.get("key") ?? s.query.get("key") ?? "")); // the key stands in the address when a mail program does it
    return says(s, "You have left the mailing list", html`<p>We will not send you any more emails about new books.</p>`);
  },
  "/me/list": signedIn(async (s, request, form) => {
    if (form.get("list") !== "yes") return go("/wisdom/me");
    return go(`/wisdom/me?note=${(await askList(s, s.person)) ? "asked" : "later"}`);
  }),
  "/connect": signedIn(allow),
  "/me/disconnect": signedIn(disconnect),
  "/me/leave": signedIn(async (s) => {
    await leave(s, "id = ?", s.person.id);
    return go("/wisdom/me?note=left");
  }),
  "/me/track": signedIn(async (s, request, form) => {
    const off = form.get("track") === "off";
    await s.people.batch([
      s.people.prepare("UPDATE people SET track = ? WHERE id = ?").bind(off ? 0 : 1, s.person.id),
      ...(off ? [s.people.prepare("DELETE FROM visits WHERE person = ?").bind(s.person.id)] : []),
    ]);
    return go(`/wisdom/me?note=${off ? "off" : "on"}`);
  }),
  // On the private site: ends our own sign-in, then the one from Cloudflare Access, which covers every tester. That happens at an address
  // Cloudflare answers. The page goes there by itself, because our rules for forms don't let a form lead to another host, as Cloudflare does.
  "/out": async (s, request) => {
    if (!s.closed) return null;
    const token = cookie(request, SESSION_COOKIE);
    if (token) await run(s, "DELETE FROM sessions WHERE hash = ?", await hash(token));
    const r = new Response(html`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=/cdn-cgi/access/logout"><title>Signing out | First Scrolls</title></head><body><p>Signing out. <a href="/cdn-cgi/access/logout">Go on if nothing happens</a>.</p></body></html>`.toString(),
      { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "content-security-policy": "default-src 'none'; frame-ancestors 'none'", "x-content-type-options": "nosniff" } });
    for (const c of [SESSION_COOKIE, VIEW_COOKIE]) r.headers.append("set-cookie", setCookie(c, "", 0));
    return r;
  },
  "/me/out": signedIn(async (s, request) => {
    await run(s, "DELETE FROM sessions WHERE hash = ?", await hash(cookie(request, SESSION_COOKIE)));
    return go("/wisdom", [setCookie(SESSION_COOKIE, "", 0)]);
  }),
  "/me/delete": signedIn(async (s) => {
    await erase(s, s.person);
    return go("/wisdom/me/deleted", [setCookie(SESSION_COOKIE, "", 0)]);
  }),
  "/people/remove": owner(async (s, request, form) => {
    const person = await first(s, "SELECT * FROM people WHERE id = ?", Number(form.get("person")) || 0);
    if (person) await erase(s, person);
    return go("/wisdom/people?note=saved");
  }),
  "/people/levels": owner(saveLevels),
  // Lets a tester see the private site as a visitor would, sign-up included.
  "/view": (s, request, form) => (s.closed ? go("/wisdom", [VIEWS.includes(form.get("as")) ? setCookie(VIEW_COOKIE, form.get("as"), DAY) : setCookie(VIEW_COOKIE, "", 0)]) : null),
};
const erase = (s, person) => s.people.batch([
  s.people.prepare("DELETE FROM codes WHERE link IN (SELECT hash FROM links WHERE email = ?)").bind(person.email),
  s.people.prepare("DELETE FROM links WHERE email = ?").bind(person.email),
  s.people.prepare("DELETE FROM people WHERE id = ?").bind(person.id), // sessions and visits go with it
]);

const LARGEST = 20000; // bytes in a form
/** A form that was sent to us, or null if it is too large. It is counted while it comes in, because the sender's own figure can be wrong. */
async function formOf(request) {
  const parts = [];
  let size = 0;
  for await (const part of request.body ?? []) {
    if ((size += part.length) > LARGEST) return null;
    parts.push(part);
  }
  return new Response(new Blob(parts), { headers: { "content-type": request.headers.get("content-type") } }).formData().catch(() => null);
}

/** Answers the addresses above: a page, [status, page], a Response, or null if there is no such page. */
export async function answer(s, request, path) {
  const table = request.method === "POST" ? POST : GET;
  if (!Object.hasOwn(table, path)) return null;
  s.app = waiting(s, request);
  if (request.method !== "POST") return table[path](s, request);
  // A form on another site must not act for our reader. Only a mail program's "unsubscribe" comes without an origin, and it brings a key.
  if (request.headers.get("origin") !== s.origin && path !== "/list/leave") return new Response("This form was sent from another site.", { status: 403, headers: { "cache-control": "no-store" } });
  const form = /^(application\/x-www-form-urlencoded|multipart\/form-data)/.test(request.headers.get("content-type") ?? "") && (await formOf(request));
  return form ? table[path](s, request, form) : new Response("Bad request", { status: 400 });
}
export const takes = (path) => Object.hasOwn(GET, path) || Object.hasOwn(POST, path);
