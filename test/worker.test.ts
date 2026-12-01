import { test } from "node:test";
import assert from "node:assert/strict";
import worker, { cacheControlFor, type Env } from "../src/index.js";

// A fake ASSETS binding: two real files, everything else falls back to index.html
// the way not_found_handling: "single-page-application" does.
const files: Record<string, { body: string; type: string }> = {
  "/": { body: "<!doctype html><title>Home</title>", type: "text/html; charset=utf-8" },
  "/assets/app-3f9a1c2b.js": { body: "console.log('hi')", type: "text/javascript" },
};

const env: Env = {
  CANONICAL_HOST: "example.com",
  ASSETS: {
    async fetch(request: Request) {
      const { pathname } = new URL(request.url);
      const file = files[pathname] ?? files["/"];
      const etag = `"${pathname.length}"`;
      if (request.headers.get("If-None-Match") === etag) return new Response(null, { status: 304, headers: { ETag: etag } });
      return new Response(file.body, { headers: { "Content-Type": file.type, ETag: etag } });
    },
  },
};

const get = (url: string, init?: RequestInit) => worker.fetch(new Request(url, init), env);

test("www redirects to the apex and keeps path and query", async () => {
  const res = await get("https://www.example.com/resume?ref=github");
  assert.equal(res.status, 301);
  assert.equal(res.headers.get("Location"), "https://example.com/resume?ref=github");
});

test("path redirects work with or without a trailing slash", async () => {
  for (const path of ["/cv", "/cv/"]) {
    const res = await get(`https://example.com${path}`);
    assert.equal(res.status, 301);
    assert.equal(res.headers.get("Location"), "https://example.com/resume");
  }
});

test("unknown routes fall back to index.html for the SPA", async () => {
  const res = await get("https://example.com/projects/some-client-route");
  assert.equal(res.status, 200);
  assert.match(await res.text(), /<title>Home<\/title>/);
  assert.equal(res.headers.get("Cache-Control"), "public, max-age=0, must-revalidate");
});

test("hashed assets are cached for a year, and security headers are set", async () => {
  const res = await get("https://example.com/assets/app-3f9a1c2b.js");
  assert.equal(res.headers.get("Cache-Control"), "public, max-age=31536000, immutable");
  assert.equal(res.headers.get("X-Content-Type-Options"), "nosniff");
});

test("ETag passes through and a matching If-None-Match gets a 304", async () => {
  const first = await get("https://example.com/assets/app-3f9a1c2b.js");
  const etag = first.headers.get("ETag");
  assert.ok(etag);
  const second = await get("https://example.com/assets/app-3f9a1c2b.js", { headers: { "If-None-Match": etag } });
  assert.equal(second.status, 304);
});

test("localhost is not redirected during wrangler dev", async () => {
  const res = await get("http://localhost:8787/");
  assert.equal(res.status, 200);
});

test("cacheControlFor treats unhashed files conservatively", () => {
  assert.equal(cacheControlFor("/favicon.svg", "image/svg+xml"), "public, max-age=3600");
});
