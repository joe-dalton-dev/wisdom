// The address agents connect to (MCP, streamable HTTP). The tools only read. Cloudflare Access signs people in before anything here runs.
import { McpServer } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import { z } from "zod";
import { person, refused } from "./limit.js";
import { call, TOOLS } from "./tools.js";

const INSTRUCTIONS = "First Scrolls: religious and philosophical texts in their original languages, with translations. Some books are labelled passage by passage with themes, rules and commentary (labelled books); thousands more are plain texts. Each result carries its credit and rights.";

const server = (env, access) => () => {
  const s = new McpServer({ name: "first-scrolls", title: "First Scrolls", version: "1.0.0", websiteUrl: "https://firstscrolls.com" }, { instructions: INSTRUCTIONS });
  for (const [name, t] of Object.entries(TOOLS)) {
    s.registerTool(name, { title: t.title, description: t.description, inputSchema: z.object(t.input), annotations: { title: t.title, readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } }, async (args) => call(name, env, args ?? {}, async () => refused(env.SEARCH, await person(access))));
  }
  return s;
};

export default {
  async fetch(request, env, ctx) {
    // Without a sign-in the answer is no, also when Access is switched off by mistake.
    if (!ctx.access) return new Response("Sign in needed.", { status: 403, headers: { "cache-control": "no-store" } });
    if (new URL(request.url).pathname !== "/mcp") return new Response("First Scrolls for AI agents. The address to connect to ends in /mcp.", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
    return createMcpHandler(server(env, ctx.access), { route: "/mcp" })(request, env, ctx);
  },
};
