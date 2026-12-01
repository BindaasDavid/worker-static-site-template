# worker-static-site-template

A Cloudflare Worker for serving a static site or single-page app (Vite, React, plain HTML) from [Workers Static Assets](https://developers.cloudflare.com/workers/static-assets/). It handles the parts that usually get missed when a site moves off a hosted builder:

- **www to apex:** any other hostname gets a 301 to the canonical host, keeping the path and query string
- **SPA fallback:** unknown paths return `index.html`, so a reload on `/about` works
- **Path redirects:** a small map for old URLs (`/cv` to `/resume`)
- **Caching:** hashed build files (`/assets/app-3f9a1c2b.js`) are cached for a year; HTML always revalidates
- **ETag and 304s:** passed through from the assets binding
- **Security headers:** `nosniff`, referrer policy, frame options, permissions policy

![The demo SPA served by wrangler dev](docs/screenshot.png)

## How a request flows

```mermaid
flowchart TD
    R[Request] --> H{Host is canonical?}
    H -- no --> W[301 to https://canonical-host/same/path]
    H -- yes --> P{Path in REDIRECTS?}
    P -- yes --> P2[301 to new path]
    P -- no --> A[ASSETS binding]
    A -- file exists --> F[File + ETag]
    A -- no such file --> I[index.html<br/>SPA fallback]
    F --> C[Add Cache-Control + security headers]
    I --> C
```

## One setting that matters

`run_worker_first: true` in `wrangler.jsonc`. With the default (`false`), Cloudflare serves any file that exists in `public/` directly and never calls the Worker. Your redirects and headers then apply only to paths that aren't files, and a change you make in the Worker code won't affect `/assets/*` at all. I've seen that cause a fix to look deployed when it wasn't.

## Run it

Requires Node 20 or later.

```bash
npm install
npm run dev        # http://localhost:8787
npm test           # 7 tests against the Worker with a fake ASSETS binding
npm run check      # type check, tests, and a wrangler deploy --dry-run
```

Try these against `wrangler dev`:

```bash
curl -I http://localhost:8787/about                            # 200, index.html, must-revalidate
curl -I http://localhost:8787/cv                               # 301 to /resume
curl -I -H "Host: www.example.com" http://localhost:8787/      # 301 to https://example.com/
```

## Use it for your site

1. Replace `public/` with your build output (for Vite, point `assets.directory` at `./dist`).
2. Set `name` and `CANONICAL_HOST` in `wrangler.jsonc`.
3. Uncomment `routes` and add both your apex and `www` hostnames as custom domains, so the Worker receives www traffic and can redirect it.
4. `npx wrangler login`, then `npm run deploy`.

`wrangler deploy` prints a version id. Keep it: `npx wrangler rollback <version-id>` puts the previous version back.

## License

MIT
