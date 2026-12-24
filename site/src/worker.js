// What Cloudflare runs: the site, and a door for our own agent server, which no address on the internet leads to.
import { WorkerEntrypoint } from "cloudflare:workers";
import { reads, redeem } from "./connect.js";

export { default } from "./index.js";

export class Readers extends WorkerEntrypoint {
  redeem(asked) { return redeem(this.env.PEOPLE, asked); }
  reads(connection) { return reads(this.env.PEOPLE, connection); }
}
