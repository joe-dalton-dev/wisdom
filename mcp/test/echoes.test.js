import assert from "node:assert/strict";
import { test } from "node:test";
import { finder } from "../echoes.js";

test("a related word is found with its place in the text as written", () => {
  const text = "He was, as they say, BRAVE to the end.", at = finder(["T0101"])(text).get("T0101");
  assert.equal(text.slice(at.start, at.start + at.length), "BRAVE");
  assert.equal(finder(["T0101"])("Nothing of the kind.").size, 0);
});
