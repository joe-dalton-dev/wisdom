// The map of ideas in the browser: its stylesheet and its script. The script is written as a function and sent as text, so it may use nothing
// from outside itself. Its data is /atlas.json (atlas.js). Everything that comes from the data is escaped before it becomes markup.

/** All of it stands under #atlas, so nothing reaches the rest of the page. */
export const CSS = `#atlas{--bg:#14283d;--up:#1c3550;--edge:#34506d;--ink:#eef4fa;--soft:#b3c6d9;--syn:#e57048;--sem:#4a98e0;color-scheme:dark;background:var(--bg);color:var(--ink);
& [hidden]{display:none!important}
& .head{padding:28px max(5vw,16px) 16px;display:grid;gap:14px}
& h2{margin:0;font-size:clamp(28px,3.6vw,46px);line-height:1.1}
& select{font:inherit;color:var(--ink);background:none;border:0;border-bottom:2px solid var(--syn);max-width:100%;cursor:pointer;padding:0}
& option,& optgroup{font-size:16px;background:var(--bg);color:var(--ink)}
& .bar{display:flex;flex-wrap:wrap;gap:10px 26px;align-items:center}& .set{display:flex;border:1px solid var(--edge);border-radius:4px;overflow:hidden}
& button{font:inherit;color:inherit;background:none;border:0;cursor:pointer;text-align:left}
& .set button{padding:0 16px;min-height:44px}& .set button[aria-pressed=true]{background:var(--ink);color:var(--bg)}
& .set i,& .ring{display:inline-block;width:11px;height:11px;border-radius:50%;margin-right:7px;background:var(--syn)}& i.sem,& .ring{background:var(--sem)!important}& .ring{outline:1px solid #a5d3ff}
& input{margin:0;font:inherit;font-size:16px;min-height:44px;padding:0 12px;background:var(--up);color:var(--ink);border:1px solid var(--edge);border-radius:4px;width:250px}& input::placeholder{color:var(--soft);opacity:1}
& .find{position:relative}& .find input{display:block}& .find ul{position:absolute;z-index:5;top:46px;left:0;width:min(420px,88vw);margin:0;padding:4px 0;list-style:none;background:#fff;color:#14283d;border-radius:4px;box-shadow:0 8px 30px #0008}
& .find li{margin:0}& .find li button,& .find li p{width:100%;margin:0;padding:8px 14px}& .find li button:is(:hover,:focus){background:#e6edf3}& .find small{display:block;color:#3d5a78}
&.safe{--syn:#d6c24e}&.safe :is(.sem,.ring,td i){border-radius:1px}
& :focus-visible{outline:3px solid #ffd97a;outline-offset:2px}
& .two-parts{display:grid;grid-template-columns:minmax(0,1fr) 400px;border-top:1px solid var(--edge)}
& .two-parts>div{position:relative;min-width:0}& .area{position:relative;height:clamp(560px,calc(100vh - 60px),900px)}& canvas{display:block;width:100%;height:100%}
& .tools{position:absolute;left:16px;top:14px;display:flex;gap:8px;flex-wrap:wrap}& .tools button{background:var(--up);border:1px solid var(--edge);border-radius:4px;min-height:44px;min-width:44px;padding:0 14px;text-align:center}
& .tip{position:absolute;pointer-events:none;background:#fff;color:#14283d;padding:7px 12px;border-radius:4px;max-width:270px;line-height:1.3;z-index:3}& .tip small{color:#3d5a78;font-size:14px}
& .legend{position:absolute;left:16px;bottom:12px;right:16px;font-size:14.5px;color:var(--soft);display:flex;flex-wrap:wrap;gap:4px 20px;pointer-events:none}
& .legend>span{background:#14283dd9;padding:2px 8px;border-radius:4px;margin-left:-8px}& .legend s{display:inline-block;width:18px;height:11px;text-decoration:none}
& .side{background:var(--up);padding:22px 24px 30px;overflow:auto;height:clamp(560px,calc(100vh - 60px),900px)}
& .side h3{font-weight:400;font-size:27px;line-height:1.15;margin:0 0 6px}& h4{font-weight:500;font-size:17px;margin:24px 0 6px}& p{margin:0 0 8px;color:var(--soft)}& .small{font-size:15px;margin-top:6px}& a{color:var(--ink)}
& .row{display:grid;grid-template-columns:minmax(0,1fr) auto;width:100%;padding:5px 0;gap:0 10px;line-height:1.3}& button.row:hover span:first-child{text-decoration:underline}
& .row b{font-weight:400;text-align:right;color:var(--soft)}& .row small{display:block;color:var(--soft)}
& .fill{grid-column:1/-1;height:6px;margin-top:3px;border-radius:0 3px 3px 0;background:var(--syn)}& .fill.sem{background:var(--sem)}
& a.pair{grid-column:1/-1;display:grid;grid-template-columns:minmax(0,1fr) 46px;align-items:center;min-height:24px;text-decoration:none}& a.pair .fill{grid-column:1;margin:0}& a.pair:hover b{text-decoration:underline}
& .grid{overflow:auto;max-height:clamp(560px,calc(100vh - 60px),900px);border-top:1px solid var(--edge)}
& table{width:auto;border-collapse:separate;border-spacing:2px;margin:0 auto;padding:0 12px 30px}& th,& td{border:0}
& thead th{position:sticky;top:0;background:var(--bg);z-index:2;height:215px;vertical-align:bottom;padding:0 0 8px}& thead button{writing-mode:vertical-rl;transform:rotate(180deg);line-height:1.1;max-height:200px;padding:2px 0}
& thead td{position:sticky;top:0;left:0;z-index:3;background:var(--bg);cursor:auto}& thead td:hover{outline:0}& thead :is(th,td){box-shadow:2px 0 var(--bg)}
& tbody th{position:sticky;left:0;background:var(--bg);font-weight:400;white-space:nowrap;padding:0 10px 0 4px;z-index:1}& tbody th button{padding:3px 0}& .on th button{font-weight:500;color:#ffd97a}& .fam th{color:var(--soft);padding-top:14px;font-size:15px}
& td{width:34px;height:27px;padding:0;text-align:center;cursor:pointer;border-radius:2px}& td:hover{outline:2px solid #fff}& td i{display:inline-block;width:11px;height:11px;border-radius:50%;background:var(--sem);border:2px solid #fff;vertical-align:middle}
& .notes{padding:16px max(5vw,16px) 34px;font-size:15px}& .notes p{max-width:110ch}
@media(max-width:900px){& .two-parts{grid-template-columns:minmax(0,1fr)}& .area{height:112vw;max-height:80vh}& .side{height:auto}& .legend{position:static;padding:8px 16px}& .set button{padding:0 11px}& input{width:100%}& .find{flex:1 1 220px}& td{width:26px;min-width:26px}& tbody th{white-space:normal;width:34vw;min-width:120px;font-size:15px}& thead th{font-size:15px}}
}`;

function client() {
  const own = new URL(".", document.currentScript.src).pathname; // "/" on a domain of its own, "/wisdom/" elsewhere
  const root = document.getElementById("atlas"), shelf = root.dataset.shelf, $ = (id) => root.querySelector(`#atlas-${id}`);
  const SEM = ["#24425f", "#2b5c8c", "#4a98e0", "#a5d3ff"], KEEP = "atlas-colorblind";
  // The colors for the words: orange, or for colorblind readers yellow, whose steps differ in lightness by about the same each time, so they
  // hold in every kind of color blindness and in gray. Labelled books are squares then. `dark` are the colors that need dark letters.
  const ORANGE = { word: "Orange", syn: ["#3a546f", "#4d5a6c", "#6d5c63", "#a35f4c", "#e57048", "#ffbd9c"], dark: ["#e57048", "#ffbd9c", "#a5d3ff"] };
  const YELLOW = { word: "Yellow", syn: ["#33506e", "#4a6076", "#75786f", "#a39a66", "#d6c24e", "#fff3a0"], dark: ["#a39a66", "#d6c24e", "#fff3a0", "#4a98e0", "#a5d3ff"] };
  let safe = false, { word: WORD, syn: SYN, dark: DARK } = ORANGE;
  const FREE = " (with a free account)";
  const LEVEL = ["None of its words", "Fewer of its words than average", "About as many of its words as average", "More of its words than average", "Far more of its words than average", "Among the texts richest in its words"];
  const SHORT = { bible: "Bible", christian: "Christian", asian: "Japan & Asia", "ancient-east": "Egypt & Mesopotamia", european: "European legends", modern: "Modern philosophy", "new-movements": "New movements", esoteric: "Esoteric", hindu: "Hindu, Jain, Sikh", pacific: "Pacific", gnostic: "Gnostic" };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`), num = (n) => n.toLocaleString("en");
  const times = (x) => `${x < 10 ? x.toFixed(1) : Math.round(x)} ×`, pc = (x) => (x > 0 && x < 0.01 ? "<1%" : `${Math.round(x * 100)}%`);
  const canvas = $("canvas"), g = canvas.getContext("2d"), still = matchMedia("(prefers-reduced-motion:reduce)").matches;
  // idea = place in themes; at = the tradition we are in; picked = {text} or {book}; eye = the middle of the picture and how far we are in
  let D, idea = 0, mode = "both", view = "map", at = null, picked = null, eye, W = 0, H = 0, hover = null, usual, moving;

  function colors(on) {
    safe = on;
    ({ word: WORD, syn: SYN, dark: DARK } = on ? YELLOW : ORANGE);
    root.classList.toggle("safe", on);
    $("safe").setAttribute("aria-pressed", on);
    $("word").textContent = WORD;
    $("squares").hidden = !on;
  }
  // The choice stays in this browser. Without storage (some private windows) it lasts until the page is left.
  try { colors(localStorage.getItem(KEEP) === "1"); } catch { colors(false); }
  $("safe").onclick = () => {
    colors(!safe);
    try { localStorage.setItem(KEEP, safe ? "1" : "0"); } catch {}
    if (D) show();
  };

  fetch(`${own}atlas.json`).then((r) => { if (!r.ok) throw new Error(`atlas.json ${r.status}`); return r.json(); }).then((d) => { D = ready(d); start(); })
    .catch((e) => { console.error(e); $("side").innerHTML = "<p>The map did not load. Please reload the page.</p>"; });

  /** The stored map, with what the site counts afresh each time: the labels of the books, and the comments of the early writers. */
  function ready({ map, live }) {
    const place = new Map(map.themes.map((t, i) => [t.id, i])), zeros = () => map.themes.map(() => 0), alone = map.shelves[shelf];
    const texts = map.texts.map((t, text) => t && [text, ...t]).filter(Boolean).map(([text, title, by, genre, words, language, slug, levels, x, y, r]) => ({ text, title, by, genre, words, language, slug, levels, x, y, r }));
    const books = map.books.filter((b) => live.books[b.id]).map((b, book) => {
      const labelled = zeros();
      for (const [id, n] of Object.entries(live.books[b.id].themes)) if (place.has(id)) labelled[place.get(id)] = n;
      return { book, id: b.id, title: b.title, genre: b.g, x: b.at[0], y: b.at[1], r: b.at[2], n: live.books[b.id].n, labelled, said: b.said, both: b.both };
    });
    for (const o of [...texts, ...books]) o.d = map.genres[o.genre].d;
    // Visitors get fewer texts than testers, so the numbers are counted from what is here.
    map.traditions.forEach((t, d) => { const own = texts.filter((o) => o.d === d); t.texts = own.length; t.words = own.reduce((a, o) => a + o.words, 0); });
    const read = texts.filter((t) => t.levels), found = map.themes.map((_, i) => read.filter((t) => t.levels[i] !== "0").length), byPlace = new Map(texts.map((t) => [t.text, t]));
    const richest = map.richest.map((l) => l.filter(([i]) => byPlace.has(i)));
    // On the page of one shelf its traditions stand closer together, and the others are left out.
    map.traditions.forEach((t, d) => {
      if (!alone) return;
      const to = alone.at[d];
      if (!to) { t.away = true; return; }
      const x = 500 + to[0] - t.x, y = 500 + to[1] - t.y;
      for (const o of [t, ...map.genres.filter((n) => n.d === d), ...texts.filter((n) => n.d === d), ...books.filter((n) => n.d === d)]) { o.x += x; o.y += y; }
    });
    const writers = new Map();
    for (const [name, theme, sem, syn] of live.writers) {
      if (!place.has(theme)) continue;
      if (!writers.has(name)) writers.set(name, { name, sem: zeros(), syn: zeros() });
      writers.get(name).sem[place.get(theme)] = sem;
      writers.get(name).syn[place.get(theme)] = syn;
    }
    return { ...map, texts, byPlace, richest, found, read: read.length, sign: live.sign, books, dots: [...texts, ...books].filter((o) => !map.traditions[o.d].away), here: map.traditions.map((_, d) => d).filter((d) => !map.traditions[d].away), writers: [...writers.values()], home: { x: 500, y: 500, k: alone ? 500 / alone.r : 1 } };
  }

  function start() {
    const all = D.books.reduce((a, b) => a + b.n, 0), mean = (k) => D.themes.map((_, i) => D.books.reduce((a, b) => a + b[k][i], 0) / all);
    usual = { labelled: mean("labelled"), said: mean("said") };
    eye = { ...D.home };
    $("total").textContent = num(D.dots.length);
    $("idea").innerHTML = [...new Set(D.themes.map((t) => t.family))].map((f) => `<optgroup label="${esc(f)}">${D.themes.map((t, i) => (t.family === f ? `<option value="${i}">${esc(t.name)}</option>` : "")).join("")}</optgroup>`).join("");
    idea = Math.max(0, D.themes.findIndex((t) => t.name === root.dataset.idea));
    $("idea").onchange = (e) => { idea = +e.target.value; picked = null; show(); };
    $("view").onclick = (e) => { const v = e.target.closest("button")?.dataset.v; if (v) { view = v; show(); } };
    $("mode").onclick = (e) => { const m = e.target.closest("button")?.dataset.m; if (m) { mode = m; show(); } };
    $("back").onclick = () => go(null);
    $("in").onclick = () => fly({ ...eye, k: Math.min(40, eye.k * 1.7) });
    $("out").onclick = () => (inside(eye.k / 1.7) ? fly({ ...eye, k: eye.k / 1.7 }) : go(null));
    $("side").onclick = (e) => {
      const b = e.target.closest("[data-text],[data-book],[data-d],[data-i]")?.dataset;
      if (!b) return;
      if (b.i) { idea = +b.i; picked = null; show(); } else if (b.d) go(+b.d); else pick(b.book ? D.books[b.book] : D.byPlace.get(+b.text));
    };
    $("grid").onclick = (e) => {
      const b = e.target.closest("[data-i],[data-d]")?.dataset;
      if (!b) return;
      if (b.i) { idea = +b.i; picked = null; }
      view = "map";
      go(b.d ? +b.d : null);
    };
    $("find").oninput = search;
    $("found").onclick = (e) => { const b = e.target.closest("button")?.dataset; if (b) { $("found").hidden = true; view = "map"; pick(b.book ? D.books[b.book] : D.byPlace.get(+b.text)); } };
    document.addEventListener("click", (e) => { if (!e.target.closest("#atlas .find")) $("found").hidden = true; });
    root.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      if (!$("found").hidden) $("found").hidden = true; else if (picked) { picked = null; show(); } else if (view === "map") go(null);
    });
    pointer();
    const size = new ResizeObserver(() => {
      const box = canvas.getBoundingClientRect(), dense = Math.min(2, devicePixelRatio || 1);
      if (!box.width) return;
      [W, H] = [box.width, box.height];
      canvas.width = W * dense;
      canvas.height = H * dense;
      g.setTransform(dense, 0, 0, dense, 0, 0);
      draw();
    });
    size.observe(canvas);
    document.fonts?.ready.then(draw);
    show();
  }

  function search() {
    const s = $("find").value.trim().toLowerCase(), hits = [];
    if (s.length > 1) for (const o of [...D.books, ...D.texts]) {
      if (hits.length === 9) break;
      if (!D.traditions[o.d].away && `${o.title} ${o.by ?? ""}`.toLowerCase().includes(s)) hits.push(`<li><button ${name(o)}>${esc(o.title)}<small>${o.book === undefined ? esc([o.by, o.language].filter(Boolean).join(", ")) : "Labelled book"}</small></button></li>`);
    }
    $("found").hidden = s.length < 2;
    $("found").innerHTML = hits.join("") || "<li><p>Nothing found</p></li>";
  }

  // ---- the picture
  const name = (o) => (o.book === undefined ? `data-text="${o.text}"` : `data-book="${o.book}"`);
  const inside = (k) => k > D.home.k * 1.05; // further in than the whole collection
  const near = () => eye.k > D.home.k * 1.5; // far enough in for the names of texts instead of traditions
  const unit = () => (Math.min(W, H) / 1010) * eye.k, sx = (x) => (x - eye.x) * unit() + W / 2, sy = (y) => (y - eye.y) * unit() + H / 2;
  const share = (b, k = "labelled") => b[k][idea] / b.n, step = (v, steps) => (v === 0 ? 0 : 1 + steps.filter((s) => v >= s).length);
  const color = (o) => {
    if (o.book === undefined) return mode === "sem" ? SYN[0] : SYN[+(o.levels[idea] ?? 0)];
    if (mode === "syn") return SYN[step(share(o, "said") / (usual.said[idea] || 1), [0.6, 1.3, 2, 3.5])];
    return SEM[step(share(o) / (usual.labelled[idea] || 1), [0.6, 1.6])];
  };
  function wrap(s, width) {
    const lines = [""];
    for (const word of s.split(" ")) { const last = lines.at(-1), next = last ? `${last} ${word}` : word; if (last && g.measureText(next).width > width) lines.push(word); else lines[lines.length - 1] = next; }
    return lines;
  }
  const disc = (x, y, r, fill) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = fill; g.fill(); };
  const square = (x, y, r, fill) => { g.beginPath(); g.rect(x - r * 0.86, y - r * 0.86, r * 1.72, r * 1.72); g.fillStyle = fill; g.fill(); };
  const line = (width, stroke) => { g.lineWidth = width; g.strokeStyle = stroke; g.stroke(); };
  function draw() {
    if (!D || !W) return;
    const s = unit();
    g.clearRect(0, 0, W, H);
    for (const d of D.here) { const t = D.traditions[d]; disc(sx(t.x), sy(t.y), t.r * s, at === null || at === d ? "#1c3550" : "#182f48"); if (hover?.d === d && !near()) line(1.5, "#b3c6d9"); }
    if (near()) for (const n of D.genres) if (!D.traditions[n.d].away && n.r * s >= 14 && n.n > 1) disc(sx(n.x), sy(n.y), n.r * s, "#223f5d");
    for (const o of D.dots) {
      const x = sx(o.x), y = sy(o.y), r = Math.max(0.8, o.r * s * 0.94);
      if (x < -r || y < -r || x > W + r || y > H + r) continue;
      (safe && o.book !== undefined ? square : disc)(x, y, r, color(o));
      if (o.book !== undefined && mode !== "syn") line(Math.max(1, r * 0.12), "#a5d3ff");
      if (o === picked || o === hover?.o) line(2.5, "#fff");
    }
    g.textAlign = "center";
    g.lineJoin = "round";
    if (near()) namesInside(s); else namesOutside(s);
  }
  function say(text, x, y, fill = "#eef4fa") { g.lineWidth = 4; g.strokeStyle = "#14283dee"; g.strokeText(text, x, y); g.fillStyle = fill; g.fillText(text, x, y); }
  function namesOutside(s) {
    const size = W < 560 ? 12 : 16, taken = [];
    g.font = `500 ${size}px Jost,sans-serif`;
    for (const t of D.here.map((d) => D.traditions[d]).sort((a, b) => b.r - a.r)) {
      const r = t.r * s;
      if (W < 560 && r < 20) continue;
      const lines = wrap(SHORT[t.id] ?? t.name, Math.max(r * 1.8, 60)), w = Math.max(...lines.map((l) => g.measureText(l).width)), x = Math.min(W - w / 2 - 4, Math.max(w / 2 + 4, sx(t.x))), y = sy(t.y) - (lines.length - 1) * size * 0.55 + size * 0.35;
      const box = [x - w / 2, y - size, x + w / 2, y + lines.length * size * 1.1 - size];
      if (taken.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) continue;
      taken.push(box);
      lines.forEach((l, i) => say(l, x, y + i * size * 1.1));
    }
  }
  function namesInside(s) {
    g.font = "500 15px Jost,sans-serif";
    for (const n of D.genres) {
      const r = n.r * s, x = sx(n.x), y = sy(n.y) - r;
      if (r >= 34 && x > 0 && x < W && y > -20 && y < H && !D.traditions[n.d].away && (at === null || n.d === at)) say(n.name, x, Math.max(14, y - 3), "#ffe3a6");
    }
    for (const o of D.dots) {
      const r = o.r * s, x = sx(o.x), y = sy(o.y);
      if (r < 19 || x < 0 || y < 0 || x > W || y > H) continue;
      const size = Math.min(14, Math.max(10.5, r / 3));
      g.font = `400 ${size}px Jost,sans-serif`;
      const boxed = safe && o.book !== undefined, all = wrap(o.title, r * (boxed ? 1.45 : 1.75)), lines = all.slice(0, Math.max(1, Math.floor((r * 1.4) / size))), cut = lines.length < all.length;
      if ((cut && r < 34) || lines.some((l) => g.measureText(l).width > r * (boxed ? 1.66 : 2.05))) continue; // half a name in a small dot says nothing
      if (cut) lines[lines.length - 1] += "…";
      g.fillStyle = DARK.includes(color(o)) ? "#14283d" : "#eef4fa";
      lines.forEach((l, i) => g.fillText(l, x, y + (i - (lines.length - 1) / 2) * size * 1.05 + size * 0.35));
    }
  }

  // ---- moving about
  function fly(to) {
    cancelAnimationFrame(moving);
    const from = { ...eye }, begun = performance.now();
    if (still) { eye = to; draw(); return; }
    const frame = (now) => {
      const u = Math.min(1, Math.max(0, (now - begun) / 550)), e = u < 0.5 ? 4 * u ** 3 : 1 - (-2 * u + 2) ** 3 / 2;
      eye = { x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, k: from.k * (to.k / from.k) ** e };
      draw();
      if (u < 1) moving = requestAnimationFrame(frame);
    };
    moving = requestAnimationFrame(frame);
  }
  function go(d) { at = d; picked = hover = null; show(); const t = D.traditions[d]; fly(t ? { x: t.x, y: t.y, k: 480 / t.r } : D.home); }
  function pick(o) { picked = o; at = o.d; show(); fly({ x: o.x, y: o.y, k: Math.min(40, Math.max(eye.k, Math.min(768 / D.traditions[o.d].r, 60 / o.r))) }); }
  function under(e) {
    const box = canvas.getBoundingClientRect(), s = unit(), x = (e.clientX - box.left - W / 2) / s + eye.x, y = (e.clientY - box.top - H / 2) / s + eye.y;
    const d = D.here.find((i) => Math.hypot(D.traditions[i].x - x, D.traditions[i].y - y) < D.traditions[i].r);
    if (d === undefined) return null;
    let o = null, best = 4 / s;
    for (const q of D.dots) if (q.d === d) { const far = Math.hypot(q.x - x, q.y - y) - q.r; if (far < best) [o, best] = [q, far]; }
    return { d, o };
  }
  function pointer() {
    let held = null, moved = false;
    canvas.onpointerdown = (e) => { held = { x: e.clientX, y: e.clientY, eye: { ...eye } }; moved = false; };
    canvas.onpointermove = (e) => {
      if (held && inside(eye.k)) {
        const dx = e.clientX - held.x, dy = e.clientY - held.y;
        if (moved || Math.hypot(dx, dy) > 5) {
          moved = true;
          canvas.setPointerCapture(e.pointerId);
          cancelAnimationFrame(moving);
          eye = { ...eye, x: held.eye.x - dx / unit(), y: held.eye.y - dy / unit() };
          $("tip").hidden = true;
          draw();
          return;
        }
      }
      if (e.pointerType === "touch") return;
      const h = under(e);
      if (h?.d !== hover?.d || h?.o !== hover?.o) { hover = h; draw(); }
      canvas.style.cursor = h ? "pointer" : inside(eye.k) ? "grab" : "default";
      tip(h, e);
    };
    canvas.onpointerup = (e) => {
      held = null;
      if (moved) return;
      const h = under(e);
      if (!h) { if (inside(eye.k)) go(null); } else if (!near() || !h.o) { if (h.d !== at || !near()) go(h.d); } else pick(h.o);
    };
    canvas.onpointercancel = () => { held = null; };
    canvas.onpointerleave = () => { hover = null; $("tip").hidden = true; draw(); };
  }
  function tip(h, e) {
    const t = $("tip");
    t.hidden = !h;
    if (!h) return;
    const { o } = h, land = D.traditions[h.d];
    if (!near()) t.innerHTML = `${esc(land.name)}<br><small>${num(land.texts)} texts. Click to go in.</small>`;
    else if (!o) t.textContent = land.name;
    else if (o.book !== undefined) t.innerHTML = `${esc(o.title)}<br><small>Labelled book: ${num(o.labelled[idea])} of ${num(o.n)} passages carry this idea</small>`;
    else t.innerHTML = `${esc(o.title)}<br><small>${esc([o.by, o.language].filter(Boolean).join(", "))}. ${LEVEL[o.levels[idea]] ?? "No word list for this language"}</small>`;
    const box = canvas.getBoundingClientRect(), x = e.clientX - box.left, y = e.clientY - box.top;
    t.style.left = `${Math.min(x + 14, W - 280)}px`;
    t.style.top = `${y > H - 110 ? y - 80 : y + 14}px`;
  }

  // ---- the words beside it
  const fill = (width, kind) => `<span class="fill ${kind}" style="width:${Math.max(1, Math.min(100, width))}%"></span>`;
  const row = (data, title, value, width, kind = "syn", sub = "") => `<button class="row" ${data}><span>${esc(title)}${sub && `<small>${esc(sub)}</small>`}</span><b>${value}</b>${fill(width, kind)}</button>`;
  const byShare = (books) => books.filter((b) => share(b) > 0).sort((a, b) => share(b) - share(a));
  const shares = (books) => books.map((b) => row(name(b), b.title, pc(share(b)), (100 * share(b)) / share(books[0]), "sem")).join("");
  function aboutText(t, theme) {
    const strong = [...t.levels].map((l, i) => [+l, i]).filter(([l]) => l > 3).sort((a, b) => b[0] - a[0]).slice(0, 16), said = LEVEL[t.levels[idea]];
    return `<h3>${esc(t.title)}</h3><p>${esc([t.by, D.traditions[t.d].name, t.language].filter(Boolean).join(". "))}. ${num(t.words)} words.</p><p>${said ? `${esc(theme.name)}: ${said.toLowerCase()}.` : "We have no list of words for every idea in this language yet."}</p><p><a href="${own}texts/${encodeURIComponent(t.slug)}">Read the text</a>${D.sign.texts ? FREE : ""}</p>${strong.length ? `<h4>Ideas whose words stand out here</h4>${strong.map(([l, i]) => row(`data-i="${i}"`, D.themes[i].name, l === 5 ? "richest" : "far more", l === 5 ? 100 : 62)).join("")}` : ""}`;
  }
  function aboutBook(b, theme) {
    const strong = D.themes.map((_, i) => i).filter((i) => b.labelled[i]).sort((x, y) => b.labelled[y] - b.labelled[x]).slice(0, 12);
    return `<h3>${esc(b.title)}</h3><p>Labelled book. AI read all ${num(b.n)} passages for all ideas.</p><p>${esc(theme.name)}: ${num(b.labelled[idea])} passages carry the label, ${num(b.said[idea])} use a related word, and ${num(b.both[idea])} do both.</p><p><a href="${own}${encodeURIComponent(b.id)}/1">Read the book</a>${D.sign.books.includes(b.id) ? FREE : ""}</p><h4>Its strongest ideas, by label</h4>${strong.map((i) => row(`data-i="${i}"`, D.themes[i].name, num(b.labelled[i]), (100 * b.labelled[i]) / b.labelled[strong[0]], "sem")).join("")}`;
  }
  function aboutTradition(d, theme) {
    const t = D.traditions[d], v = D.grid[d][idea], books = byShare(D.books.filter((b) => b.d === d)).slice(0, 8), strong = D.grid[d].map((x, i) => [x, i]).filter(([x]) => x > 1.15).sort((a, b) => b[0] - a[0]).slice(0, 12);
    return `<h3>${esc(t.name)}</h3><p>${num(t.texts)} texts, ${num(Math.round(t.words / 1e4) / 100)} million words. ${v && mode !== "sem" ? `Words for ${esc(theme.name)} are ${v >= 1 ? `${times(v)} as common` : `only ${v.toFixed(1)} × as common`} here as across the collection.` : ""}</p>${mode !== "syn" && books.length ? `<h4>${esc(theme.name)} in its labelled books</h4>${shares(books)}` : ""}${mode !== "sem" && strong.length ? `<h4>Ideas whose words stand out here</h4>${strong.map(([x, i]) => row(`data-i="${i}"`, D.themes[i].name, times(x), 100 * Math.sqrt(x / strong[0][0]))).join("")}` : ""}`;
  }
  function aboutIdea(theme) {
    const sem = mode !== "syn", syn = mode !== "sem", lands = D.here.map((d) => [D.grid[d][idea], d]).filter(([v]) => v).sort((a, b) => b[0] - a[0]).slice(0, 7), rich = D.richest[idea].filter(([i]) => !D.traditions[D.byPlace.get(i).d].away).slice(0, 6);
    const books = byShare(D.books.filter((b) => !D.traditions[b.d].away)).slice(0, 6), of = (w) => (sem ? w.sem[idea] : 0) + (syn ? w.syn[idea] : 0), writers = D.writers.filter(of).sort((a, b) => of(b) - of(a)).slice(0, 6), most = Math.max(1, ...writers.flatMap((w) => [sem ? w.sem[idea] : 0, syn ? w.syn[idea] : 0]));
    const pair = (w, kind, param) => (w[kind][idea] ? `<a class="pair" href="${own}writers?name=${encodeURIComponent(w.name)}&amp;${param}=${encodeURIComponent(theme.id)}" aria-label="${num(w[kind][idea])} comments by ${esc(w.name)}, ${kind === "sem" ? "on passages with the label" : "using its words"}">${fill((100 * w[kind][idea]) / most, kind)}<b>${num(w[kind][idea])}</b></a>` : "");
    return `<h3>${esc(theme.name)}</h3><p>${esc(theme.about)} <a href="${own}ideas/${encodeURIComponent(theme.id)}">See the labelled passages</a></p>${syn ? `<p>Its words appear in ${num(D.found[idea])} of the ${num(D.read)} texts in English, Greek or Latin.</p>${lands.length ? `<h4>Where its words are most common</h4>${lands.map(([v, d]) => row(`data-d="${d}"`, D.traditions[d].name, times(v), 100 * Math.sqrt(v / lands[0][0]))).join("")}<p class="small">Compared with the whole collection.</p>` : ""}${rich.length ? `<h4>Texts richest in its words</h4>${rich.map(([i, v]) => row(`data-text="${i}"`, D.byPlace.get(i).title, times(v), 100 * Math.sqrt(v / rich[0][1]), "syn", D.byPlace.get(i).by)).join("")}` : ""}` : ""}${sem ? `<h4>Labelled books with the largest share</h4>${shares(books) || "<p>No labelled book carries it yet.</p>"}` : ""}${writers.length ? `<h4>Early writers and their comments</h4>${writers.map((w) => `<div class="row"><span>${esc(w.name)}</span>${sem ? pair(w, "sem", "theme") : ""}${syn ? pair(w, "syn", "words") : ""}</div>`).join("")}<p class="small">${sem ? "Blue: comments on passages with the label. " : ""}${syn ? `${WORD}: comments that use its words.` : ""}</p>` : ""}`;
  }
  function table() {
    let family = "";
    const labelled = (i, d) => { const books = D.books.filter((b) => b.d === d); return books.length ? books.reduce((a, b) => a + b.labelled[i], 0) / books.reduce((a, b) => a + b.n, 0) : 0; };
    const cell = (t, i, d) => {
      const v = D.grid[d][i], l = mode === "syn" ? 0 : labelled(i, d);
      return `<td data-i="${i}" data-d="${d}" title="${esc(t.name)}, ${esc(D.traditions[d].name)}: ${v === null ? "too few words to say" : `words ${times(v)} as common as average`}${l ? `, ${pc(l)} of labelled passages` : ""}" style="background:${mode === "sem" || v === null ? "#1c3550" : SYN[1 + [0.75, 1.25, 1.8, 3].filter((s) => v >= s).length]}">${l >= 0.02 ? `<i style="opacity:${Math.min(1, 0.7 + l * 3)}"></i>` : ""}</td>`;
    };
    $("grid").innerHTML = `<table><thead><tr><td></td>${D.here.map((d) => `<th scope="col"><button data-d="${d}">${esc(SHORT[D.traditions[d].id] ?? D.traditions[d].name)}</button></th>`).join("")}</tr></thead><tbody>${D.themes.map((t, i) => `${t.family === family ? "" : `<tr class="fam"><th colspan="4">${esc((family = t.family))}</th></tr>`}<tr${i === idea ? ' class="on"' : ""}><th scope="row"><button data-i="${i}">${esc(t.name)}</button></th>${D.here.map((d) => cell(t, i, d)).join("")}</tr>`).join("")}</tbody></table>`;
  }

  function show() {
    const theme = D.themes[idea];
    $("idea").value = idea;
    for (const b of $("mode").children) b.setAttribute("aria-pressed", b.dataset.m === mode);
    for (const b of $("view").children) b.setAttribute("aria-pressed", b.dataset.v === view);
    $("map").hidden = view !== "map";
    $("grid").hidden = view !== "grid";
    $("back").hidden = at === null;
    canvas.style.touchAction = at === null ? "pan-y" : "none"; // the whole map must not hold up a finger that scrolls the page
    $("legend").innerHTML = `${mode === "sem" ? "" : `<span>Fewer ${SYN.slice(1).map((c) => `<s style="background:${c}"></s>`).join("")} more of its words</span>`}${mode === "syn" ? "" : `<span><i class="ring"></i>Labelled book</span>`}`;
    if (view === "grid") { table(); return; }
    $("side").innerHTML = picked ? (picked.book === undefined ? aboutText : aboutBook)(picked, theme) : at === null ? aboutIdea(theme) : aboutTradition(at, theme);
    $("side").scrollTop = 0;
    draw();
  }
}

// The build may wrap functions in a helper of its own called __name, which the browser doesn't have.
export const SCRIPT = `(() => { const __name = (f) => f; (${client})(); })();`;
let sum = 5381;
for (const c of SCRIPT) sum = (sum * 33 + c.codePointAt(0)) >>> 0;
/** The script's address changes with its content, so browsers may keep it for good. */
export const SCRIPT_AT = `/wisdom/atlas.js?v=${sum.toString(36)}`;
