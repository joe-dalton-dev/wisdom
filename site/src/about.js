// Who is behind the site. PEOPLE is the list to extend when others join: add someone only with their yes.
import { html } from "./html.js";
import { layout } from "./pages.js";

const WHY = ""; // Joe's own words on why they started this. Until they are here, the page shows a marked gap.
const PEOPLE = [{ name: "Joe Dalton", role: "Started First Scrolls and runs it", link: "https://joedalton.us/" }];

export const about = (s) => layout(s, "Who’s behind First Scrolls", null, html`<div class="wrap"><h1>Who’s behind First Scrolls</h1><p class="lead">First Scrolls is the work of one person, Joe Dalton, building it with AI tools.</p>
<div class="read"><h2>Why it exists</h2>${WHY ? WHY.split("\n").map((line) => html`<p>${line}</p>`) : html`<p class="problem">[Joe’s own words go here: why I started this]</p>`}</div>
<div class="read"><h2 class="after">Who does what</h2><p>Joe decides which books are read, how they are read, and what the site shows. AI does the reading: it goes through the original texts, marks the ideas in them, and makes the translations we call our own. AI also helps to write the programs behind the site.</p>
<p>So when this site says “we”, it means one person and a set of AI tools. There is no institute behind it.</p>
<h2 class="after">What that means for you</h2><p>AI makes mistakes, and nobody can check texts in this many languages alone. That is why every finding shows the words it rests on, and why each translation says whether a person has checked it.</p></div>
<h2 class="after">The team</h2><ul class="cards">${PEOPLE.map((p) => html`<li><a href="${p.link}"><b>${p.name}</b><span>${p.role}</span></a></li>`)}<li><a href="/wisdom/get-involved"><b>You?</b><span>There is room here for people who help. See how to get involved.</span></a></li></ul></div>`);
