import { getStore } from "@netlify/blobs";

// One aggregate in a private store per UTC day. Never log or store request fields.
export async function increment(store, key) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const entry = await store.getWithMetadata(key, { type: "json" });
    const current = entry ? entry.data : 0;
    if (!Number.isSafeInteger(current) || current < 0) return false;
    const result = await store.setJSON(
      key,
      current + 1,
      entry ? { onlyIfMatch: entry.etag } : { onlyIfNew: true },
    );
    if (result.modified) return true;
  }
  return false;
}

export async function handle(request, openStore = getStore) {
  const reply = (status) => new Response(null, { status, headers: { "Cache-Control": "private, no-store" } });
  if (request.method !== "GET") return reply(405);
  if (
    request.headers.get("x-site-count") !== "1" ||
    new URL(request.url).search ||
    !["same-origin", null].includes(request.headers.get("sec-fetch-site"))
  )
    return reply(400);
  try {
    const store = openStore({ name: "site-opens", consistency: "strong" });
    return reply((await increment(store, new Date().toISOString().slice(0, 10))) ? 204 : 503);
  } catch {
    return reply(503);
  }
}
export default (request) => handle(request);
export const config = {
  rateLimit: { windowLimit: 20, windowSize: 60, aggregateBy: ["ip", "domain"] },
};
