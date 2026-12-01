/**
 * Static site / SPA on Cloudflare Workers Static Assets.
 *
 * The Worker runs before the asset lookup (run_worker_first: true in
 * wrangler.jsonc), so every request goes through these steps:
 *   1. Redirect www and any other alias host to the canonical host (301).
 *   2. Apply simple path redirects from REDIRECTS.
 *   3. Serve the file from the ASSETS binding. Unknown paths fall back to
 *      index.html (single-page-application mode), so client-side routes work.
 *   4. Add cache and security headers.
 *
 * ETag and If-None-Match (304) handling comes from the assets binding itself,
 * so the Worker keeps those headers as they are.
 */

export interface AssetFetcher {
  fetch(request: Request): Promise<Response>;
}

export interface Env {
  ASSETS: AssetFetcher;
  /** The one hostname the site should live on, e.g. "example.com". */
  CANONICAL_HOST: string;
}

/** Old path -> new path. Keep it short; use Cloudflare Bulk Redirects for long lists. */
export const REDIRECTS: Record<string, string> = {
  "/cv": "/resume",
  "/home": "/",
};

/** Files whose names change on every build (e.g. Vite's /assets/index-AbC123.js). */
const HASHED_ASSET = /^\/assets\/.+-[A-Za-z0-9_-]{6,}\.(?:js|css|woff2?|png|jpe?g|webp|svg|avif)$/;

const SECURITY_HEADERS: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Frame-Options": "SAMEORIGIN",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
};

export function cacheControlFor(pathname: string, contentType: string | null): string {
  if (HASHED_ASSET.test(pathname)) return "public, max-age=31536000, immutable";
  if (contentType?.includes("text/html")) return "public, max-age=0, must-revalidate";
  return "public, max-age=3600";
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const canonical = env.CANONICAL_HOST;

    // 1. www -> apex (and any other host bound to this Worker). Local dev hosts are left alone.
    const isLocal = url.hostname === "localhost" || url.hostname === "127.0.0.1";
    if (canonical && !isLocal && url.hostname !== canonical) {
      url.hostname = canonical;
      url.protocol = "https:";
      url.port = "";
      return Response.redirect(url.toString(), 301);
    }

    // 2. Path redirects (ignores a trailing slash).
    const path = url.pathname.length > 1 ? url.pathname.replace(/\/$/, "") : url.pathname;
    const target = REDIRECTS[path];
    if (target) {
      url.pathname = target;
      return Response.redirect(url.toString(), 301);
    }

    // 3. Static file or SPA fallback.
    const asset = await env.ASSETS.fetch(request);

    // 4. Headers. Copy them so the response is mutable.
    const headers = new Headers(asset.headers);
    if (asset.ok || asset.status === 304) {
      headers.set("Cache-Control", cacheControlFor(url.pathname, headers.get("Content-Type")));
    }
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) headers.set(name, value);

    return new Response(asset.body, { status: asset.status, statusText: asset.statusText, headers });
  },
};
