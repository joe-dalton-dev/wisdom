// Who is behind the site. PEOPLE is the list to extend when others join: add someone only with their yes.
import { html } from "./html.js";
import { layout } from "./pages.js";

// Joe's own words, 24 December 2026. Change them only with their yes.
const WHY = [
  "I have always been a fan of philosophy, faith, the esoteric and thinking about the true nature of the world. I started this project because I want to show the world’s greatest minds to as many people as possible, regardless of their boundaries. It is through our commonalities we can find a deeper truth to the meaning of life and how we can all find common ground.",
  "So I started collecting the books and found that I simply couldn’t keep it all in my head, and I wanted to create a moral compass that would help both people and agents understand who we are better. It is our philosophies that shape us.",
];
const PEOPLE = [{ name: "Joe Dalton", role: "Started First Scrolls and runs it", link: "https://joedalton.us/" }];

export const about = (s) => layout(s, "Who’s behind First Scrolls", "About", html`<div class="wrap"><h1>Who’s behind First Scrolls</h1><p class="lead">First Scrolls is the work of one person, Joe Dalton, building it with AI tools.</p>
<div class="story"><img src="/wisdom/joe-dalton-1.jpg" alt="Joe Dalton" width="240" height="300"><div class="read"><h2>Why I started this</h2>${WHY.map((x) => html`<p>${x}</p>`)}<p class="src">Joe Dalton</p></div></div>
<div class="read"><h2 class="after">Who does what</h2><p>Joe decides which books are read, how they are read, and what the site shows. AI does the reading: it goes through the original texts, marks the ideas in them, and makes the translations we call our own. AI also helps to write the programs behind the site.</p>
<p>So when this site says “we”, it means one person and a set of AI tools. There is no institute behind it.</p>
<h2 class="after">What that means for you</h2><p>AI makes mistakes, and nobody can check texts in this many languages alone. That is why every finding shows the words it rests on, and why each translation says whether a person has checked it.</p>
<p>Beside each finding you see how sure the labels are. That shows how far the AI readers agreed with each other, not whether scholars would agree.</p></div>
<h2 class="after">More about the site</h2><ul class="cards"><li><a href="/wisdom/credits"><b>Credits</b><span>Who made the texts and data we use, and their licences.</span></a></li><li><a href="/wisdom/progress"><b>Progress</b><span>Which books are done, and how sure the labels are.</span></a></li><li><a href="/wisdom/agents"><b>Working with agents</b><span>Use First Scrolls from Claude, ChatGPT and other AI services.</span></a></li></ul>
<h2 class="after">The team</h2><ul class="cards">${PEOPLE.map((p) => html`<li><a href="${p.link}"><b>${p.name}</b><span>${p.role}</span></a></li>`)}<li><a href="/wisdom/get-involved"><b>You?</b><span>There is room here for people who help. See how to get involved.</span></a></li></ul></div>`);
