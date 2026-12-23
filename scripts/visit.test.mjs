import { test } from "node:test";
import assert from "node:assert/strict";
import { handle, increment } from "../netlify/functions/visit.mjs";
test("counter only handles deliberate same-site visits with no parameters", async () => {
  const request = (query = "", headers = {}, method = "GET") =>
    new Request("https://example.test/visit.txt" + query, { method, headers });
  const seen = [];
  const store = () => ({
    getWithMetadata: async () => null,
    setJSON: async (...args) => {
      seen.push(args);
      return { modified: true };
    },
  });
  const header = { "x-site-count": "1" };
  for (const bad of [
    request(),
    request("?id=x", header),
    request("", { ...header, "sec-fetch-site": "cross-site" }),
    request("", header, "POST"),
  ]) {
    assert.ok((await handle(bad, store)).status >= 400);
  }
  assert.equal(seen.length, 0);
  assert.equal((await handle(request("", header), store)).status, 204);
  assert.deepEqual(seen, [[new Date().toISOString().slice(0, 10), 1, { onlyIfNew: true }]]);
  assert.equal(
    (
      await handle(request("", header), () => {
        throw Error();
      })
    ).status,
    503,
  );
});
test("concurrent changes are retried and cannot overwrite a newer total", async () => {
  let n = 8;
  const store = {
    getWithMetadata: async () => ({ data: n, etag: String(n) }),
    setJSON: async (_, value, opts) => {
      if (opts.onlyIfMatch !== String(n)) return { modified: false };
      n = value;
      return { modified: true };
    },
  };
  assert.deepEqual(await Promise.all([increment(store, "day"), increment(store, "day")]), [true, true]);
  assert.equal(n, 10);
});
