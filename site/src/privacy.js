// What the site knows about its visitors, in plain words. Change it whenever that changes: a new column in people.sql, a new cookie, another
// host in the content-security-policy of index.js, or new settings for the logs in wrangler.jsonc.
import { html } from "./html.js";
import { layout } from "./pages.js";

const KEPT = [
  ["Your email address", "To send you the link and recognise your account", "Until you delete your account"],
  ["The day you signed up, the country, and in the United States the state", "To see where our readers are", "Until you delete your account"],
  ["Your last visit, which books you opened, when you first and last opened each, and how many pages", "To see what people read and decide which books come next", "Until you turn it off or delete your account"],
  ["Your sign-in", "So that you stay signed in", "90 days, or until you sign out"],
  ["The name of each AI app you connect, a random number for it, and if you were in Europe then, the country", "So that you can disconnect it, and to know which texts it may read", "Up to 30 days, or until you disconnect it or delete your account"],
  ["Your request for a link and a code, and whether an AI app was waiting", "To make each one work only once", "Deleted with the next sign-up request once it has expired and is over a day old"],
  ["A scrambled form of your IP address when you ask for a link", "To stop mass requests. We don’t store the address itself", "Deleted with the next sign-up request once it is over a day old"],
];

export async function privacy(s) {
  const { name, email } = s.imprint ?? {};
  if (!name) return null;
  return layout(s, "Privacy", null, html`<div class="wrap"><h1>Privacy</h1><p class="lead">You can read the open books without telling us who you are. If you sign up, we keep your email address and which books you open, and you can delete both yourself.</p>
<h2>Who is responsible</h2><p>${name}${email && html`, <a href="mailto:${email}">${email}</a>`}. See also the <a href="/wisdom/impressum">Impressum</a>.</p>
<div class="read"><h2>Reading without signing up</h2><p>We use no advertising, no analytics service and no tracking across other websites. We set no cookie of our own.</p>
<p>The site runs on Cloudflare. When you open a page, Cloudflare processes technical data such as your IP address and browser type, to deliver the page and protect the site from attacks. To limit how many pages one visitor can open in a minute, it counts requests per IP address for that minute. Our own logs hold errors, not visits, and are kept for up to 7 days.</p>
<p>When you open a page we look at the country your connection comes from, because some texts are not cleared for reading in Europe. We don’t store it with your visit.</p>
<p>The book reader keeps your settings and the last place you read in your own browser, and the map of ideas keeps your choice of colors there. They are not sent to us.</p>
${!s.audio && html`<p>Recordings are played from eBible.org and the Internet Archive (archive.org). Only when you press play does your browser connect to them, and they then see your IP address.</p>`}</div>
<h2 id="account">Signing up</h2><p class="read">Signing up is free. You enter your email address and we send you a link. There is no password. We keep this:</p>
<div class="scroll"><table class="people"><thead><tr><th>What we keep</th><th>Why</th><th>How long</th></tr></thead><tbody>${KEPT.map((row) => html`<tr>${row.map((x) => html`<td>${x}</td>`)}</tr>`)}</tbody></table></div>
<div class="read"><p>This is linked to your email address, so we can see which books you, as a person, have opened. Only we can see it. We don’t sell it or pass it on for advertising.</p>
<p>You can opt out of the record of visits and books on your account page. We then stop noting them and delete the list we have. You can still read everything.</p>
<p>The sign-up form uses Cloudflare Turnstile to keep robots out. It loads a script from Cloudflare, which checks technical signs from your browser and your IP address. It runs only on that form.</p>
<h2>Connecting an AI app</h2><p>You can let an AI app read First Scrolls with your account. We never give it your email address. We count its calls per person, per minute and per day, to keep our costs down. That count is kept under a scrambled number that changes every day, and is deleted shortly after midnight UTC, also if you delete your account during the day. We don’t store its questions or which texts it read.</p>
<p>Cloudflare keeps the keys of the connection for us, in scrambled form and without your email address. That storage is not limited to the European Union. The maker of the app sees your questions and the passages it reads, and its own privacy rules apply.</p>
<h2>Cookies</h2><p>We set one cookie when you sign in. It keeps you signed in for up to 90 days and does nothing else. While you sign in, another one remembers for up to 30 minutes that you asked for our email in this browser. If you are connecting an AI app, one more remembers that for up to an hour.</p>
<h2>Newsletter</h2><p>The newsletter is optional. The box starts empty, and you can use the site without it. If you tick it, we send a second email, and you join only after you confirm there. We then write to you about new books, who sponsored them, and what we found in them.</p>
<p>We keep the wording you agreed to and the dates you asked, confirmed and left, so that we can prove your consent. You can leave at any time, with the link in every email or on your account page.</p>
${s.contact && html`<h2>Writing to us</h2><p>Mail to <a href="mailto:${s.contact}">${s.contact}</a> is forwarded by Cloudflare to a mailbox at Google (Gmail). A person reads it, and an AI assistant (Claude, made by Anthropic) helps to go through it, so both companies process what you write. Please leave out anything you don’t want them to see. We use it to answer you and to work with what you sent. Ask us if you want it deleted.</p>
`}<h2>Who else handles the data</h2><p>Cloudflare hosts the site, stores the account data in a database set to stay inside the European Union, and sends our emails. Cloudflare is a company in the United States.${s.contact && " So are Google and Anthropic, who handle the mail you write to us."}</p>
<h2 id="delete">Deleting your account</h2><p>Open <a href="/wisdom/me/delete">Delete my account</a> while you are signed in. It removes your address, your visits and your place on the mailing list from the site at once. Backups at Cloudflare hold them for up to 30 more days.</p>
<h2>Your rights</h2><p>You can see your data on your account page. You can also ask us for a copy, a correction, deletion or a limit on its use. You can object to how we use it, withdraw your consent at any time, and complain to a data protection authority.</p></div></div>`, s.alone ? html`` : undefined);
}
