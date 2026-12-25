// The MCP server itself, the same for both addresses: index.js (private) and readers.js.
import { McpServer } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import { z } from "zod";
import { ICON } from "./icon.js";
import { metered } from "./limit.js";
import { call, TOOLS } from "./tools.js";

const INSTRUCTIONS = "First Scrolls: religious and philosophical texts in their original languages, with translations. Some books are labelled passage by passage with themes, rules and commentary (labelled books); thousands more are plain texts. Each result carries its credit and rights.";

/** A handler for one request. `env` decides what may be read; `refused` counts each use of a tool and says why one is refused; `read` hears afterwards how many rows it read, and `keep`
 *  gets the work itself, so that it is counted also when the app hangs up early. */
export const answer = (env, refused, read, keep = () => {}) => createMcpHandler(() => {
  const s = new McpServer({ name: "first-scrolls", title: "First Scrolls", version: "1.0.0", websiteUrl: "https://firstscrolls.com", icons: [{ src: `data:image/svg+xml;base64,${btoa(ICON)}`, mimeType: "image/svg+xml", sizes: ["any"] }] }, { instructions: INSTRUCTIONS });
  for (const [name, t] of Object.entries(TOOLS)) {
    s.registerTool(name, { title: t.title, description: t.description, inputSchema: z.object(t.input), annotations: { title: t.title, readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } }, (args) => {
      const tally = { rows: 0 }, work = call(name, metered(env, tally), args ?? {}, refused).finally(() => read && tally.rows && read(tally.rows));
      keep(work);
      return work;
    });
  }
  return s;
}, { route: "/mcp" });
