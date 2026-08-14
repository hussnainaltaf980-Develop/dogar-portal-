import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("clients route supplies every client field and open action in its mobile card layout", async () => {
  const source = await readFile(new URL("../src/routes/_app.clients.index.tsx", import.meta.url), "utf8");
  assert.match(source, /function ClientMobileCard/);
  assert.match(source, /md:hidden/);
  assert.match(source, />City</);
  assert.match(source, />Country</);
  assert.match(source, />Phone</);
  assert.match(source, /Open client profile/);
  assert.match(source, /hidden overflow-x-auto md:block/);
});
