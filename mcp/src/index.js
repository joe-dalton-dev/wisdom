// The private address (MCP, streamable HTTP), for the people Cloudflare Access lets in. It shows everything the private site shows. The tools only read.
import { person, refused } from "./limit.js";
import { answer } from "./server.js";

export default {
  async fetch(request, env, ctx) {
    // Without a sign-in the answer is no, also when Access is switched off by mistake.
    if (!ctx.access) return new Response("Sign in needed.", { status: 403, headers: { "cache-control": "no-store" } });
    if (new URL(request.url).pathname !== "/mcp") return new Response("First Scrolls for AI agents. The address to connect to ends in /mcp.", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
    return answer(env, async () => refused(env.SEARCH, await person(ctx.access)))(request, env, ctx);
  },
};
