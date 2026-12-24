// Cloudflare Turnstile on the sign-up form: free, usually without anything to click. It runs when the Worker has TURNSTILE_KEY (public)
// and TURNSTILE_SECRET. The browser gets a pass from Cloudflare, and we ask Cloudflare whether the pass is real before sending an email.
import { html } from "./html.js";

const HOST = "https://challenges.cloudflare.com";
export const BOT_CHECK = `script-src ${HOST}; frame-src ${HOST}`; // what the page with the form may load on top

export const botCheck = ({ key } = {}) => key && html`<div class="cf-turnstile" data-sitekey="${key}" data-action="join" data-theme="light"></div><noscript><p class="problem">Signing up needs JavaScript, for a check that keeps robots out.</p></noscript><script src="${HOST}/turnstile/v0/api.js" async defer></script>`;

/** True for a person, as far as Cloudflare can tell. We don't pass on the visitor's address. If Cloudflare doesn't answer, nobody gets through. */
export async function isPerson({ key, secret } = {}, pass) {
  if (!key) return true;
  if (!secret || typeof pass !== "string" || !pass || pass.length > 2048) return false;
  try {
    const r = await fetch(`${HOST}/turnstile/v0/siteverify`, { method: "POST", body: new URLSearchParams({ secret, response: pass }), signal: AbortSignal.timeout(5000) });
    const { success, "error-codes": errors = [] } = await r.json();
    if (errors.some((e) => /secret|internal/.test(e))) console.error(JSON.stringify({ message: "robot check failed", errors }));
    return success === true;
  } catch (e) {
    console.error(JSON.stringify({ message: "robot check failed", error: String(e) }));
    return false;
  }
}
