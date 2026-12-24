// How to connect an AI service to the collection. The server itself is in mcp/. The steps follow each service's own help page, which
// changes often: check them again and move CHECKED on.
import { html } from "./html.js";
import { layout } from "./pages.js";

const OPEN = false; // true once readers can sign in to the server
const CHECKED = "24 December 2026";
const ADDRESS = "https://agents.firstscrolls.com/mcp";
const code = (x) => html`<code>${x}</code>`;
const SIGN_IN = "Sign in with your free First Scrolls account when it asks, and allow the connection.";

const SERVICES = [
  { id: "claude", name: "Claude", who: "All plans, on the web, desktop and phone. The free plan allows one custom connector.", help: "https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp",
    steps: ["On claude.ai, open Customize, then Connectors.", "Choose Add, then Add custom connector.", html`Paste ${code(ADDRESS)} and continue. Keep OAuth as the sign-in method.`, SIGN_IN, "In a chat, press the plus button, choose Connectors and switch First Scrolls on."],
    note: "In a Team or Enterprise plan, an owner first adds it under Organization settings, Connectors." },
  { id: "chatgpt", name: "ChatGPT", who: "Pro, Business, Enterprise and Edu, on the web. OpenAI’s help page doesn’t name other plans.", help: "https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt",
    steps: ["Open Plugins, press the plus button and choose Add custom MCP server.", "Enter the name First Scrolls.", html`Under Connection, enter ${code(ADDRESS)}.`, "Choose OAuth for authentication, read the warning, and select Create as a plugin.", SIGN_IN, "Start a new chat, type @ and choose First Scrolls."],
    note: "In a workspace, an admin may have to allow it." },
  { id: "gemini", name: "Gemini", who: "Adults in the United States with a personal Google account, in English. Not for work or school accounts.", help: "https://support.google.com/gemini/answer/17209137?hl=en&co=GENIE.Platform%3DDesktop",
    steps: ["On a computer, open gemini.google.com, then Settings, then Connected Apps. If it isn’t there, look under Personal Intelligence.", "Under Custom apps, choose Add a custom app.", html`Enter ${code(ADDRESS)} and choose Next.`, SIGN_IN, "In a chat, type @ and choose First Scrolls."],
    note: "Your Gemini history has to be on." },
  { id: "perplexity", name: "Perplexity", who: "On the web. Its help page doesn’t say which plans.", help: "https://www.perplexity.ai/help-center/en/articles/13915507-adding-custom-remote-connectors",
    steps: ["Open Plugins, choose Add custom, then Add MCP connector, then Remote.", html`Enter the name First Scrolls and the address ${code(ADDRESS)}.`, "Under Advanced, choose OAuth.", "Tick the box and choose Add as plugin.", SIGN_IN] },
  { id: "mistral", name: "Mistral Vibe", who: "Free, Pro and Max. In an organization, only an administrator can add it.", help: "https://docs.mistral.ai/le-chat/knowledge-integrations/connectors/mcp-connectors",
    steps: ["Open Connectors, choose Add Connector, then the tab Custom MCP Connector.", html`Enter a name without spaces, such as FirstScrolls, and the address ${code(ADDRESS)}.`, "Choose Connect.", SIGN_IN] },
  { id: "grok", name: "Grok", who: "Business and Enterprise teams, added by a team admin. Its help page doesn’t cover other plans.", help: "https://docs.grok.com/grok/connector-management",
    steps: ["On the connectors page, choose Add Connector, then Other.", html`Enter ${code(ADDRESS)}.`, SIGN_IN] },
];
const PROGRAMS = [
  { id: "claude-code", name: "Claude Code", help: "https://code.claude.com/docs/en/mcp", steps: [html`Run ${code(`claude mcp add --transport http first-scrolls ${ADDRESS}`)}`, html`Start Claude Code, type ${code("/mcp")}, choose first-scrolls and sign in.`] },
  { id: "gemini-cli", name: "Gemini CLI", help: "https://geminicli.com/docs/tools/mcp-server/", steps: [html`Run ${code(`gemini mcp add --transport http first-scrolls ${ADDRESS}`)}`, html`Start Gemini CLI and type ${code("/mcp auth first-scrolls")} to sign in.`] },
  { id: "vs-code", name: "VS Code", help: "https://code.visualstudio.com/docs/agent-customization/mcp-servers", steps: [html`Open the Command Palette and run ${code("MCP: Add Server")}.`, html`Choose HTTP and enter ${code(ADDRESS)}.`, "Give it the name first-scrolls, and sign in when it asks."] },
  { id: "grok-build", name: "Grok Build (Cursor)", help: "https://docs.grok.com/build/agents-window/mcp", steps: [html`Put this in the file ${code("~/.cursor/mcp.json")}: ${code(`{"mcpServers": {"first-scrolls": {"url": "${ADDRESS}"}}}`)}`, "Open Customize in the sidebar, find first-scrolls and sign in."] },
];
const how = (x) => html`<details class="service" id="${x.id}"><summary>${x.name}</summary>${x.who && html`<p class="src">${x.who}</p>`}<ol>${x.steps.map((step) => html`<li>${step}</li>`)}</ol>${x.note && html`<p>${x.note}</p>`}<p><a href="${x.help}">Help page for ${x.name}</a></p></details>`;

export const agents = (s) => layout(s, "Working with agents", null, html`<div class="wrap"><h1>Working with agents</h1><p class="lead">Connect the AI service you already use to First Scrolls. It can then search the collection for you, read the texts, and show you where each answer comes from.</p>
${!OPEN && html`<p class="note" role="status">This is not open to readers yet. The steps below show how it will work. We will say so here when you can connect.</p>`}
<h2>What you need</h2><ul class="read"><li>A free First Scrolls account.</li><li>An AI service that can connect to a custom MCP server. MCP is the common way for AI services to use outside sources.</li><li>This address: ${code(ADDRESS)}</li></ul>
<h2>AI services</h2>${SERVICES.map(how)}
<h2>Programs on your computer</h2>${PROGRAMS.map(how)}
<p class="src">We took these steps from each service’s own help page on ${CHECKED}. They change often, so the help page is right where it differs. Any other service that connects to remote MCP servers with an OAuth sign-in may work too.</p>
<h2>What to ask</h2><ul class="read"><li>What do the Stoics and the New Testament each say about anger? Quote the passages.</li><li>Show me John 1:1 in Greek, word by word, and what older writers said about it.</li><li>Which texts do you have in Sanskrit, and which of them come with a translation?</li></ul>
<div class="read"><h2>Good to know</h2><ul><li>Your agent can only read. It can’t change anything here.</li><li>It sees the same books and texts as you do when you are signed in. Texts that are blocked in Europe stay blocked there.</li><li>The themes and other findings are made with AI and are marked as such. Ask your agent to quote the passage, and open the link it gives to check.</li><li>Each text comes with its credit line and its terms. Keep them when you use the words elsewhere.</li><li>A connection lasts 30 days, then you sign in again. You can end it at any time on your account page.</li><li>One person can make 30 requests a minute and 500 a day. That keeps the service free.</li><li>Your AI service sees your questions and the passages it reads for you. Its own privacy rules apply to them.</li></ul></div></div>`);
