// What the reader sends to the browser: its stylesheet and its only script. They are kept as text here so that the site stays one
// file to deploy. Neither may hold a backtick or a dollar sign before a brace.
export const CSS = String.raw`
:root{color-scheme:light;--ink:#33261a;--soft:#6d5a45;--page:#f6ecd6;--bar:#ead9b8;--line:rgba(51,38,26,.22);--hit:#efd38f;--red:#a02318;--fs:20px;--lh:1.62;--pad:max(22px,calc((100vw - 38rem)/2));--serif:"Gentium Book Plus","Iowan Old Style","Palatino Linotype",Palatino,"Noto Serif",Georgia,serif;--ui:Jost,"Segoe UI",system-ui,sans-serif;--face:var(--serif)}
html:has(#colour-white:checked){--ink:#1F3A57;--soft:#4b657f;--page:#fff;--bar:#E6EDF3;--line:rgba(31,58,87,.2);--hit:#ffe9ae;--red:#a02318}
html:has(#colour-night:checked){color-scheme:dark;--ink:#d5dde6;--soft:#93a5b8;--page:#0f1a26;--bar:#182635;--line:rgba(213,221,230,.18);--hit:#33465a;--red:#f0a078}
html:has(#size-1:checked){--fs:17px}html:has(#size-3:checked){--fs:23px}html:has(#size-4:checked){--fs:27px}html:has(#size-5:checked){--fs:33px}
html:has(#gap-1:checked){--lh:1.42}html:has(#gap-3:checked){--lh:1.9}html:has(#face-sans:checked){--face:var(--ui)}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%;scroll-padding:72px 0 60px}body{margin:0;background:var(--page);color:var(--ink);font:400 17px/1.5 var(--ui)}a{color:inherit}
:focus-visible{outline:3px solid var(--red);outline-offset:2px}.skip{position:absolute;left:-999px}.skip:focus{left:8px;top:8px;background:var(--page);padding:8px;z-index:9}
.flow{--rule:calc(var(--pad) - 13px)}@media(min-width:700px){.flow{--rule:calc(var(--pad) - 34px)}}html:not(.paged) .flow{background:linear-gradient(color-mix(in srgb,var(--red) 38%,transparent) 0 0) var(--rule) 0/1px 100% no-repeat}
.bar{position:sticky;top:0;z-index:3;display:flex;align-items:center;gap:4px;min-height:54px;padding:env(safe-area-inset-top) max(8px,env(safe-area-inset-right)) 0 max(8px,env(safe-area-inset-left));background:var(--bar);transition:transform .2s}
.away .bar:not(:has([open])){transform:translateY(-100%)}.back{display:grid;place-items:center;flex:none;width:44px;height:48px;font-size:32px;text-decoration:none}
.where{flex:1;min-width:0;margin:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.where b{font-weight:500}.where span{color:var(--soft)}
summary{cursor:pointer;list-style:none}summary::-webkit-details-marker{display:none}.pop>summary{display:grid;place-items:center;min-width:48px;height:48px;padding:0 10px;font-weight:500}.pop[open]>summary{text-decoration:underline;text-underline-offset:6px}
.sheet{position:absolute;right:0;top:100%;width:min(400px,100vw);max-height:calc(100dvh - 54px);overflow:auto;overscroll-behavior:contain;margin:0;padding:16px 20px 28px;background:var(--bar);border-top:1px solid var(--line);box-shadow:0 18px 30px rgba(0,0,0,.18)}
.sheet ol,.sheet ul{list-style:none;margin:0;padding:0}.sheet ol a,.sheet ul a{display:block;padding:11px 8px;text-decoration:none;border-bottom:1px solid var(--line);overflow-wrap:anywhere}.sheet .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(54px,1fr));gap:6px}.sheet .grid a{display:grid;place-items:center;height:48px;padding:0;border:0;background:var(--page)}.sheet [aria-current]{font-weight:500}.sheet .grid [aria-current]{background:var(--ink);color:var(--page)}
.ways{margin-top:14px!important}.account{margin-top:14px}.account>summary{padding:11px 8px;font-weight:500}.account>summary::after{content:" ▾"}.account p{margin:0;padding:4px 8px;font-size:15px;color:var(--soft)}.account form{margin:0}.account div>a,.account button{display:block;width:100%;padding:11px 8px;font:inherit;text-align:left;color:inherit;background:none;border:0;cursor:pointer}
fieldset{border:0;margin:0 0 14px;padding:0;display:flex;flex-wrap:wrap;gap:6px}legend{padding:0 0 4px;font-size:15px;color:var(--soft)}fieldset ul{width:100%}
fieldset label{position:relative;flex:1 1 auto}fieldset input{position:absolute;opacity:0;inset:0;width:100%;height:100%;margin:0;cursor:pointer}fieldset label span{display:grid;place-items:center;min-height:46px;padding:4px 12px;background:var(--page);text-align:center;line-height:1.2}fieldset input:checked+span{background:var(--ink);color:var(--page)}fieldset input:focus-visible+span{outline:3px solid var(--red);outline-offset:2px}
label:has([name=size])>span{font-family:var(--serif)}label:has(#size-1)>span{font-size:15px}label:has(#size-2)>span{font-size:18px}label:has(#size-3)>span{font-size:22px}label:has(#size-4)>span{font-size:26px}label:has(#size-5)>span{font-size:31px}
.tick{display:flex;align-items:center;gap:12px;min-height:46px;cursor:pointer}.tick input{width:22px;height:22px;margin:0;accent-color:var(--ink)}
html:not(.js) fieldset:has(#mode-pages),html:not(.js) .foot{display:none}
/* The page */
.unit{padding:clamp(22px,6vh,72px) var(--pad) 10px}h1,h2{font-weight:400;line-height:1.15;margin:0}h1{font:400 clamp(32px,8vw,48px)/1.12 var(--serif);color:var(--red);overflow-wrap:anywhere}
.before{margin:0 0 20px}.before a{display:inline-block;padding:10px 0;color:var(--soft)}.unit+.unit .before{display:none}
.by{color:var(--soft);font:italic 16px/1.5 var(--serif);margin:12px 0 26px}.by p{margin:0;max-width:60ch}.by .c{--as:block}.end{color:var(--soft);font-size:14px;margin-top:34px;overflow-wrap:anywhere}.end p{margin:4px 0}.after{margin:26px 0 90px}.after:has(+*),.unit:has(+.unit) .after{display:none}
.btn{display:inline-grid;place-items:center;min-height:50px;padding:0 24px;background:var(--ink);color:var(--page);text-decoration:none;font-weight:500}
.hear summary{display:inline-block;padding:10px 0;font-weight:500;text-decoration:underline;text-underline-offset:4px}.hear h2{display:none}.hear audio{width:100%}.hear .src{margin:6px 0}
.body{font:var(--fs)/var(--lh) var(--face);hanging-punctuation:first;overflow-wrap:break-word}.c{display:none}.row{display:inline;scroll-margin:72px}
.para{margin:0;text-indent:1.4em}.para:first-child,.body h2+.para{text-indent:0}.para.verse{text-indent:0;padding-left:1.4em}.para:not(.verse)+.verse,.verse+.para:not(.verse){margin-top:.6em}
.body h2{font:500 calc(var(--fs)*.95)/1.3 var(--ui);margin:1.7em 0 .5em;break-after:avoid}.body h2:first-child{margin-top:0}
.body [lang|=zh],.body [lang|=ja]{line-height:1.95}.body [lang=he],.body [lang=ar],.body [lang=fa]{font-family:"Noto Naskh Arabic","SBL Hebrew","Noto Serif Hebrew","Times New Roman",serif;font-size:1.2em}
.opens .para:first-child .row:first-child .n{display:none}.opens .para:first-child::first-letter{float:left;font-size:3.5em;line-height:.86;padding:.04em .09em 0 0;color:var(--red)}
.n{font:500 .62em/1 var(--ui);color:var(--red);text-decoration:none;vertical-align:.5em;padding:.7em .32em .7em 0;margin:-.7em 0;text-indent:0}html:has(#nums:not(:checked)) .n{display:none}
.lines .row{display:block;position:relative;text-indent:0;padding-left:2.2em}.lines .l{display:block;padding-left:1.4em;text-indent:-1.4em}.lines .para{text-indent:0;margin-bottom:.8em}.lines .long{padding-left:0;text-indent:0}.l[data-n]::before{content:attr(data-n);position:absolute;left:0;font:500 .62em/calc(var(--lh)*1.6) var(--ui);color:var(--red);text-indent:0}html:has(#nums:not(:checked)) .l::before{display:none}
.h{font:500 .95em/1.3 var(--ui);display:block;margin:1em 0 .4em;text-indent:0}.s{font-variant-caps:small-caps;color:var(--soft)}.f{font-size:.78em;color:var(--soft)}
.row.on{background:var(--hit);box-shadow:0 0 0 .18em var(--hit)}
/* The original beside the English */
html:has(#both:checked) .opens .para:first-child .row:first-child .n{display:block}html:has(#nums:not(:checked)) .opens .n{display:none!important}
html:has(#both:checked) .row{display:grid;grid-template-columns:2.1em minmax(0,1fr);padding:.5em 0;text-indent:0}
html:has(#both:checked) :is(.para,.lines .row){padding-left:0;margin:0}
html:has(#both:checked) .n{position:static;grid-row:1/3;padding:.55em 0;margin:0;overflow-wrap:anywhere}
html:has(#both:checked) .lines .row{padding:.12em 0}html:has(#both:checked) .row{--as:block}html:has(#both:checked) .row .c{grid-column:2;grid-row:1}
html:has(#both:checked) .row .k-or{display:block;grid-row:2;color:var(--soft);font-size:.92em}html:has(#both:checked) .by .k-or{display:block}
@media(max-width:899px){html:has(#both:checked) .k-pub .l::before{display:none}}
@media(min-width:900px){html:has(#both:checked){--pad:max(32px,calc((100vw - 68rem)/2))}html:has(#both:checked) .row{grid-template-columns:2.4em minmax(0,1fr) minmax(0,1fr);column-gap:1.6em}html:has(#both:checked) .n{grid-row:1}html:has(#both:checked) .row .c{grid-column:3}html:has(#both:checked) .row .k-or{grid-column:2;grid-row:1;color:inherit;font-size:1em}}
/* The foot, the turned pages and the sheet for one passage */
.foot{position:fixed;inset:auto 0 0;z-index:2;display:flex;align-items:center;background:var(--bar);padding:0 8px env(safe-area-inset-bottom);font-size:14px;color:var(--soft)}.foot p{flex:1;margin:0;display:flex;align-items:center;gap:14px;min-height:34px;padding:0 10px;white-space:nowrap}.foot p>i{flex:1;height:3px;background:var(--line)}.foot i i{display:block;height:3px;width:0;background:var(--red)}.foot button{display:none;width:52px;height:46px;font:30px/1 var(--ui);color:var(--ink);background:none;border:0;cursor:pointer}
.js.paged,.paged body{height:100dvh;overflow:hidden}.paged body{display:flex;flex-direction:column}.paged .foot{position:static}.paged .foot button{display:block}.paged main{flex:1;min-height:0;position:relative}.paged .bar{position:relative;transform:none}
.paged .flow{position:absolute;inset:0;overflow:hidden;columns:1;column-gap:calc(var(--side)*2);column-fill:auto;padding:26px var(--side) 18px;--side:max(22px,calc((100vw - 38rem)/2));touch-action:pan-y pinch-zoom;user-select:none;-webkit-user-select:none}.paged .unit{padding:0}.paged .unit+.unit{break-before:column}.paged .after{margin:20px 0 0}.paged .hear,.paged .before{display:none}
@media(min-width:1000px){.paged .flow{columns:2;--side:max(48px,calc((100vw - 76rem)/4))}html.paged:has(#both:checked) .flow{columns:1}}
dialog{position:fixed;inset:auto 0 0;width:100%;max-width:640px;max-height:76dvh;margin:auto auto 0;overflow:auto;border:0;padding:18px 22px calc(26px + env(safe-area-inset-bottom));background:var(--bar);color:var(--ink);box-shadow:0 -10px 34px rgba(0,0,0,.22)}dialog::backdrop{background:rgba(0,0,0,.18)}dialog form{float:right;margin:-8px -12px 0 8px}dialog form button{width:48px;height:48px;font:28px/1 var(--ui);color:inherit;background:none;border:0;cursor:pointer}
dialog h2{font:400 26px/1.2 var(--serif);color:var(--red);margin-bottom:12px}dialog h3{font:500 15px/1.3 var(--ui);color:var(--soft);margin:16px 0 2px}dialog div div{font:calc(var(--fs)*.96)/1.55 var(--face)}dialog .btn{margin-top:20px}
.carry{position:fixed;z-index:4;inset:auto 12px calc(46px + env(safe-area-inset-bottom));max-width:420px;margin:auto;display:flex;align-items:center;gap:8px;background:var(--ink);color:var(--page)}.carry a{flex:1;padding:14px 16px;font-weight:500}.carry button{width:48px;height:48px;font:24px/1 var(--ui);color:inherit;background:none;border:0;cursor:pointer}
@media(prefers-reduced-motion:reduce){.bar{transition:none}}
@media print{.bar,.foot,.after,.before,.hear{display:none}}
`;

export const SCRIPT = String.raw`(() => {
const doc = document, root = doc.documentElement, one = (q, e = doc) => e.querySelector(q), every = (q, e = doc) => [...e.querySelectorAll(q)];
const store = { get(k) { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch { return {}; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
const PLACES = "fs-places", SETTINGS = "fs-reader";
const link = (to, text) => { const a = doc.createElement("a"); a.href = to; a.textContent = text; return a; };
const recent = () => Object.entries(store.get(PLACES)).filter(([k, x]) => /^\/(?!\/)/.test(k) && x && /^\/(?!\/)/.test(x.at)).sort((a, b) => b[1].when - a[1].when);

// The list of books: the last few that were open on this device.
const list = one("#carry-on");
if (list) {
  for (const [, x] of recent().slice(0, 4)) { const li = doc.createElement("li"); li.append(link(x.at, x.title + ", " + x.part)); one("ul", list).append(li); }
  list.hidden = !one("li", list);
  return;
}

// Settings. This runs before the text is drawn, so that it never jumps.
root.classList.add("js");
const form = one("#set"), saved = store.get(SETTINGS);
for (const [k, v] of Object.entries(saved)) {
  if (typeof v === "boolean") { const box = one("#" + CSS.escape(k), form); if (box) box.checked = v; }
  else { const field = one("#" + CSS.escape(k + "-" + v), form); if (field) field.checked = true; }
}
const paged = () => root.classList.contains("paged");
const setMode = () => root.classList.toggle("paged", Boolean(one("#mode-pages:checked", form)));
setMode();

addEventListener("DOMContentLoaded", () => {
  const flow = one(".flow"), sheet = one("#verse"), calm = matchMedia("(prefers-reduced-motion: reduce)");
  const book = location.pathname.replace(/\/read\/([^/]+)\/\d+$/, "/read/$1").replace(/\/\d+\/read$/, "");
  const units = () => every(".unit", flow);
  const width = () => flow.clientWidth;
  let here = null, loading = false, stopped = false, turning = null, pin = null;

  // Where the reader is: the first passage that is still on the page.
  const seen = (r) => { const b = r.getClientRects(); if (!b.length) return true; const x = b[b.length - 1]; return paged() ? x.right > 4 : x.bottom > 70; };
  const spot = () => paged() ? flow.scrollLeft : scrollY;
  function look() {
    if (pin && pin.row.isConnected && Math.abs(pin.at - spot()) < 4) return pin.row; // put there by us: a line can hold the end of the passage before
    const rows = every(".row[id]", flow);
    let a = 0, b = rows.length - 1;
    while (a < b) { const m = (a + b) >> 1; if (seen(rows[m])) b = m; else a = m + 1; }
    return rows[a] || null;
  }
  const go = (r) => {
    if (!r) return;
    if (!paged()) r.scrollIntoView({ block: "start" });
    else {
      const box = r.getClientRects()[0] || r.getBoundingClientRect();
      flow.scrollLeft = Math.floor((flow.scrollLeft + box.left + 2) / width()) * width();
    }
    pin = { row: r, at: spot() };
  };
  function mark() {
    const u = units().filter((x) => { const b = x.getClientRects()[0]; return b && (paged() ? b.left < width() - 4 : b.top < innerHeight / 2); }).pop() || units()[0];
    const b = u.getBoundingClientRect(), of = +one("#count").dataset.of;
    const part = paged() ? (flow.scrollLeft + width() - (flow.scrollLeft + u.getClientRects()[0].left)) / (u.getClientRects().length * width() || 1) : (innerHeight - b.top) / b.height;
    const done = Math.min(1, Math.max(0, (u.dataset.n - 1 + Math.min(1, Math.max(0, part))) / of));
    one("#now").textContent = u.dataset.title;
    one("#count").textContent = u.dataset.n + " of " + of;
    one("#done").style.width = 100 * done + "%";
    here = look();
    const at = u.dataset.at + (here ? "#" + here.id : "");
    if (u.dataset.at !== location.pathname + location.search) history.replaceState(null, "", u.dataset.at);
    const places = Object.fromEntries(recent().slice(0, 30));
    places[book] = { at, title: one(".where b").textContent, part: u.dataset.title, when: Date.now() };
    store.set(PLACES, places);
    more();
  }
  // The next stretch, fetched a little before it is needed.
  async function more() {
    const next = one(".unit:last-of-type a[rel=next]", flow);
    const near = paged() ? flow.scrollWidth - flow.scrollLeft < width() * 4 : root.scrollHeight - scrollY < innerHeight * 3;
    if (!next || loading || stopped || !near) return;
    loading = true;
    try {
      const r = await fetch(next.href, { credentials: "same-origin" });
      const unit = r.ok && !r.redirected && one(".unit", new DOMParser().parseFromString(await r.text(), "text/html"));
      if (!unit) throw 0;
      const to = new URL(next.href);
      unit.dataset.at = to.pathname + to.search;
      flow.append(doc.importNode(unit, true));
    } catch { stopped = true; } // the link stays and still works
    loading = false;
    if (!stopped) requestAnimationFrame(more);
  }
  const own = new URL(one("link[rel=canonical]").href), first = own.pathname + own.search, bare = location.pathname !== own.pathname;
  units()[0].dataset.at = first;

  let waiting = 0;
  const soon = () => { clearTimeout(waiting); waiting = setTimeout(mark, 120); };
  let was = scrollY;
  addEventListener("scroll", () => { if (!paged()) { if (Math.abs(scrollY - was) > 8) { root.classList.toggle("away", scrollY > was && scrollY > 90); was = scrollY; } soon(); } }, { passive: true });
  flow.addEventListener("scroll", soon, { passive: true });
  let wide = innerWidth;
  addEventListener("resize", () => { if (innerWidth !== wide || paged()) { wide = innerWidth; go(here); } soon(); });

  form.addEventListener("submit", (e) => e.preventDefault());
  form.addEventListener("change", (e) => {
    const x = e.target, keep = here || look(), now = store.get(SETTINGS);
    if (x.type === "radio") now[x.name] = x.value; else now[x.id] = x.checked;
    store.set(SETTINGS, now);
    setMode();
    root.classList.remove("away");
    go(keep);
    here = keep;
    soon();
  });
  const pops = every(".pop");
  doc.addEventListener("click", (e) => { for (const p of pops) if (p.open && !p.contains(e.target)) p.open = false; });

  // Turning pages.
  function turn(by) {
    const w = width(), from = turning ?? flow.scrollLeft, to = (Math.round(from / w) + by) * w, last = flow.scrollWidth - w;
    if (to < -4) { const a = one(".unit a[rel=prev]", flow); if (a) location.href = a.href.split("#")[0] + "#end"; return; }
    if (to > last + 4) { const a = one(".unit:last-of-type a[rel=next]", flow); if (a && stopped) location.href = a.href; return; }
    turning = Math.min(last, Math.max(0, to));
    flow.scrollTo({ left: turning, behavior: calm.matches ? "auto" : "smooth" });
    setTimeout(() => { turning = null; }, 350);
  }
  one("#prev").onclick = () => turn(-1);
  one("#next").onclick = () => turn(1);
  doc.addEventListener("keydown", (e) => {
    if (e.key === "Escape") for (const p of pops) p.open = false;
    if (!paged() || sheet.open || pops.some((p) => p.open) || e.ctrlKey || e.metaKey || e.altKey) return;
    const by = { ArrowRight: 1, PageDown: 1, ArrowLeft: -1, PageUp: -1 }[e.key] || (e.key === " " && !/BUTTON|A|SUMMARY/.test(e.target.tagName) ? (e.shiftKey ? -1 : 1) : 0);
    if (by) { e.preventDefault(); turn(by); }
  });
  let rolled = 0;
  flow.addEventListener("wheel", (e) => {
    if (!paged() || e.ctrlKey) return;
    e.preventDefault();
    const by = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    if (Math.abs(by) > 12 && Date.now() - rolled > 450) { rolled = Date.now(); turn(Math.sign(by)); }
  }, { passive: false });
  let down = null, moved = false;
  flow.addEventListener("touchstart", (e) => { moved = false; down = paged() && e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY, left: flow.scrollLeft, when: Date.now() } : null; }, { passive: true });
  flow.addEventListener("touchmove", (e) => {
    if (!down) return;
    const x = e.touches[0].clientX - down.x;
    if (!moved && Math.abs(x) < 8) return;
    moved = true;
    flow.scrollLeft = down.left - x;
  }, { passive: true });
  const lift = (e) => {
    if (!down || !moved) return void (down = null);
    const x = (e.changedTouches[0] || {}).clientX - down.x, w = width(), quick = Date.now() - down.when < 300;
    const by = e.type === "touchend" && Math.abs(x) > (quick ? 24 : w * 0.3) ? -Math.sign(x) : 0;
    turning = down.left;
    down = null;
    turn(by);
  };
  flow.addEventListener("touchend", lift);
  flow.addEventListener("touchcancel", lift);

  // One passage in every version.
  function open(row) {
    const box = one("div", sheet), parts = every(".c", row), to = one("a.n", row);
    const head = doc.createElement("h2");
    head.textContent = one(".where b").textContent + (one(".n", row) ? " " + (/^\d+$/.test(one(".n", row).textContent) && to ? row.closest(".unit").dataset.title.replace(/\D+/, "") + ":" : "") + one(".n", row).textContent : "");
    box.replaceChildren(head);
    for (const c of parts) {
      const kind = [...c.classList].find((k) => k.startsWith("k-")).slice(2), h = doc.createElement("h3"), copy = doc.createElement("div");
      h.textContent = one("#v-" + kind + "+span", form)?.textContent || "";
      copy.lang = c.lang; copy.dir = c.dir;
      copy.append(...[...c.childNodes].map((x) => x.cloneNode(true)));
      box.append(h, copy);
    }
    if (to) { const a = link(to.href, "Ideas, notes and comments"); a.className = "btn"; box.append(a); }
    for (const r of every(".row.on")) r.classList.remove("on");
    row.classList.add("on");
    sheet.showModal();
    sheet.scrollTop = 0;
  }
  sheet.addEventListener("close", () => { for (const r of every(".row.on")) r.classList.remove("on"); });
  sheet.addEventListener("click", (e) => { if (e.target === sheet) sheet.close(); });
  flow.addEventListener("click", (e) => {
    if (moved) { moved = false; return; }
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.button) return;
    const a = e.target.closest("a, summary, audio, button"), row = e.target.closest(".row");
    if (a && !a.matches("a.n")) return;
    if (paged() && !a) { const x = e.clientX / innerWidth; if (x < 0.22) return turn(-1); if (x > 0.78) return turn(1); }
    if (!row || String(getSelection())) return;
    if (every(".c", row).length < 2 && !one("a.n", row)) return;
    e.preventDefault();
    open(row);
  });

  // Back to where the reader stopped.
  const hash = decodeURIComponent(location.hash.slice(1)), last = store.get(PLACES)[book];
  if (hash === "end") { if (paged()) flow.scrollLeft = flow.scrollWidth; else go(every(".row", flow).pop()); }
  else if (hash) go(doc.getElementById(hash));
  else if (last && last.at) {
    const to = new URL(last.at, location.origin), id = to.hash.slice(1);
    if (to.pathname + to.search === first) go(doc.getElementById(id));
    else if (bare || units()[0].dataset.n === "1") {
      const note = doc.createElement("div"), x = doc.createElement("button");
      note.className = "carry"; x.textContent = "×"; x.setAttribute("aria-label", "Close"); x.onclick = () => note.remove();
      note.append(link(last.at, "Carry on at " + last.part), x);
      doc.body.append(note);
      setTimeout(() => note.remove(), 12000);
    }
  }
  mark();
});
})();`;

let sum = 5381;
for (const c of SCRIPT) sum = (sum * 33 + c.codePointAt(0)) >>> 0;
/** The script's address changes with its content, so browsers may keep it for good. */
export const SCRIPT_AT = `/wisdom/reader.js?v=${sum.toString(36)}`;
