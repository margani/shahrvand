// Runs after `quartz build`: writes public/version.json, public/sw.js and public/_headers.
//
// Two different hashes, on purpose:
//  - the DOCUMENTS version hashes site/content (the topics), so it moves exactly when a
//    document is added, edited or removed. That is what the footer shows.
//  - the CACHE key hashes every file the service worker precaches (pages, CSS, JS, the
//    topic index), but not the build date. A rebuild that changes nothing therefore yields a
//    byte-identical sw.js and the browser installs nothing; any real change yields a new
//    one. Hashing the build date in would reinstall the whole site on every deploy.
import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs"
import { join, relative, sep } from "node:path"
import { fileURLToPath } from "node:url"
import yaml from "js-yaml"

const root = join(fileURLToPath(import.meta.url), "..", "..")
const contentDir = join(root, "..", "content")
const publicDir = join(root, "public")

function walk(dir) {
  const out = []
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) out.push(...walk(p))
    else out.push(p)
  }
  return out
}
const rel = (base, p) => relative(base, p).split(sep).join("/")
const sha = (h) => h.digest("hex")

// Obsidian metadata and OS junk are not documents.
const isDocument = (r) =>
  !r
    .split("/")
    .some((s) => s.startsWith("_") || s === ".obsidian" || s === ".git" || s === ".DS_Store")
const docs = walk(contentDir)
  .map((p) => rel(contentDir, p))
  .filter(isDocument)
if (docs.length === 0) {
  console.error("postbuild: no documents found in", contentDir)
  process.exit(2)
}
// Topics-v4.zip shipped five 0-byte files that went live as blank pages; refuse to build that again.
const empty = docs.filter((r) => statSync(join(contentDir, r)).size === 0)
if (empty.length) {
  console.error("postbuild: empty topic files:\n  " + empty.join("\n  "))
  process.exit(1)
}
const contentHash = createHash("sha256")
for (const r of docs)
  contentHash
    .update(r + "\0")
    .update(readFileSync(join(contentDir, r)))
    .update("\0")
const content = sha(contentHash).slice(0, 8)

// What search engines read. The plugin's sitemap lists tag pages (noindex) and /index
// addresses (which redirect), and nothing told a crawler where the sitemap is.
const base =
  "https://" +
  yaml.load(readFileSync(join(root, "quartz.config.yaml"), "utf8")).configuration.baseUrl
const sitemapFile = join(publicDir, "sitemap.xml")
const sitemap = readFileSync(sitemapFile, "utf8").replace(
  /<url>\s*<loc>([^<]*)<\/loc>[\s\S]*?<\/url>/g,
  (entry, loc) => {
    const path = loc.slice(base.length)
    if (path === "/404" || path === "/tags" || path.startsWith("/tags/")) return ""
    return entry.replace(loc, base + (path.replace(/\/(index)?$/, "") || "/"))
  },
)
writeFileSync(sitemapFile, sitemap)
writeFileSync(
  join(publicDir, "robots.txt"),
  `User-agent: *\nAllow: /\n\nSitemap: ${base}/sitemap.xml\n`,
)

// sitemap and RSS carry build dates, sw.js and version.json are generated here, _headers is
// not content. Everything else is part of the offline copy.
const SKIP = new Set([
  "sw.js",
  "version.json",
  "_headers",
  "sitemap.xml",
  "index.xml",
  "robots.txt",
])
const files = walk(publicDir)
  .map((p) => rel(publicDir, p))
  .filter((r) => !SKIP.has(r))
if (files.length === 0) {
  console.error("postbuild: public/ is empty; run `quartz build` first")
  process.exit(2)
}

// The search plugin indexed the full text of every page on every page view: about 6 s of blocked
// main thread on a phone (Lighthouse, 2026-12-20). Index when the search box is first opened.
const scriptDir = join(publicDir, "static", "scripts")
const searchPatches = [
  [
    "async function Si(){Rt||(Z=await bi(),await ki(),Rt=!0)}",
    "var Sp;function Si(){return Sp||(Sp=(async()=>{Z=await bi(),await ki(),Rt=!0})())}",
  ],
  ["await Si(),await wi()", "await wi()"],
  ["W=_=>{Me=_,", "W=_=>{Si(),Me=_,"],
  [
    "nt=async _=>{let A=_.target.value;bt=A;",
    "nt=async _=>{let A=_.target.value;bt=A;await Si();if(A!==_.target.value)return;",
  ],
]
const searchScript = readdirSync(scriptDir)
  .map((n) => join(scriptDir, n))
  .find((p) => readFileSync(p, "utf8").includes(searchPatches[0][0]))
let patched = searchScript ? readFileSync(searchScript, "utf8") : ""
for (const [from, to] of searchPatches) {
  if (patched.split(from).length !== 2) {
    console.error("postbuild: the search patch no longer matches (plugin upgraded?):", from)
    process.exit(1)
  }
  patched = patched.replace(from, () => to)
}
writeFileSync(searchScript, patched)

// The heading-link plugin writes role="anchor" (not a role) and an empty aria-hidden (which hides
// nothing), so screen readers met a nameless link after every heading (#41).
let anchors = 0
for (const file of walk(publicDir).filter((f) => f.endsWith(".html"))) {
  const html = readFileSync(file, "utf8")
  const fixed = html.replace(/<a role="anchor" aria-hidden(?:="")? tabindex="-1"/g, () => {
    anchors++
    return '<a aria-hidden="true" tabindex="-1"'
  })
  if (fixed !== html) writeFileSync(file, fixed)
}
if (!anchors) {
  console.error("postbuild: no heading anchors matched, recheck the heading-link markup")
  process.exit(1)
}

// A reference written only in English, inside a right-to-left page, had its full stop and numbers
// moved to the wrong end (#42). Isolate it; the bullet and alignment stay with the Persian page.
let isolated = 0
for (const file of walk(publicDir).filter((f) => f.endsWith(".fa.html"))) {
  const html = readFileSync(file, "utf8")
  const fixed = html.replace(/<article[\s\S]*?<\/article>/g, (article) =>
    // Loose lists put the text in a <p> inside the item, so both are matched.
    article.replace(
      /<(li|p)>((?:(?!<\/?(?:li|ul|ol|p)[\s>])[\s\S])*)<\/\1>/g,
      (block, tag, inner) => {
        const text = inner.replace(/<[^>]*>/g, "")
        if (!/[A-Za-z]/.test(text) || /[\u0600-\u06FF]/.test(text)) return block
        isolated++
        return `<${tag}><bdi dir="ltr">${inner}</bdi></${tag}>`
      },
    ),
  )
  if (fixed !== html) writeFileSync(file, fixed)
}
if (!isolated) {
  console.error("postbuild: no English list items found on Persian pages, recheck the markup")
  process.exit(1)
}

// URL a browser asks for: pages are served without ".html" (html_handling: drop-trailing-slash).
const urlFor = (r) => {
  if (r === "index.html") return "/"
  if (r.endsWith("/index.html")) return "/" + r.slice(0, -"/index.html".length)
  if (r.endsWith(".html")) return "/" + r.slice(0, -".html".length)
  return "/" + r
}
const manifest = files.map((r) => [
  urlFor(r),
  sha(createHash("sha256").update(readFileSync(join(publicDir, r)))).slice(0, 12),
])
const cacheKey = sha(createHash("sha256").update(JSON.stringify(manifest))).slice(0, 10)

const built = new Date().toISOString()
// Which commit is live: the content hash above does not move for a code-only merge, so it
// cannot show whether a merge was deployed. Workers Builds sets the variable.
const commit =
  process.env.WORKERS_CI_COMMIT_SHA || execFileSync("git", ["rev-parse", "HEAD"]).toString().trim()
const version = {
  version: content,
  commit,
  built,
  // about/ holds site pages (what's new), not topics.
  documents: docs.filter(
    (d) => d.endsWith(".md") && !d.endsWith(".fa.md") && !d.startsWith("about/"),
  ).length,
  persian: docs.filter((d) => d.endsWith(".fa.md") && !d.startsWith("about/")).length,
  cache: cacheKey,
}
writeFileSync(join(publicDir, "version.json"), JSON.stringify(version) + "\n")

const urls = ["/version.json", ...manifest.map(([u]) => u)]
const sw = `// Generated by scripts/postbuild.mjs. Do not edit.
// On the old address this worker only removes itself, so that the next load reaches the redirect.
const MOVED = self.location.hostname === "shahrvand.whosane.dev"
if (MOVED) {
  self.addEventListener("install", () => self.skipWaiting())
  self.addEventListener("activate", (event) => {
    event.waitUntil((async () => {
      for (const k of await caches.keys()) await caches.delete(k)
      await self.registration.unregister()
      for (const c of await self.clients.matchAll({ type: "window" })) c.navigate(c.url)
    })())
  })
}

const CACHE = ${JSON.stringify("shahrvand-" + cacheKey)}
const FONTS = "shahrvand-fonts"
const PRECACHE = ${JSON.stringify(urls)}

if (!MOVED) {
self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE)
    // A few at a time: ~350 files at once makes a slow connection time out.
    for (let i = 0; i < PRECACHE.length; i += 12) {
      await Promise.all(PRECACHE.slice(i, i + 12).map(async (url) => {
        const res = await fetch(url, { cache: "reload" })
        if (!res.ok) throw new Error("precache " + url + " " + res.status)
        await cache.put(url, res)
      }))
    }
    // Never wait: waiting for an Update button left readers on the old site through any number of
    // refreshes. Only a new sw.js can rescue them, since their pages still run the old offline.js.
    await self.skipWaiting()
  })())
})

// Pages from the earlier build still show an "Update" button that sends this and then waits for a
// takeover that has already happened. Reload the page that asked, or the button hangs for ever.
self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING" && event.source) event.source.navigate(event.source.url)
})

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE && k !== FONTS) await caches.delete(k)
    await self.clients.claim()
  })())
})

self.addEventListener("fetch", (event) => {
  const req = event.request
  if (req.method !== "GET") return
  const url = new URL(req.url)

  // Web fonts come from Google: keep the last copy, refresh in the background.
  if (url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com") {
    event.respondWith((async () => {
      const cache = await caches.open(FONTS)
      const hit = await cache.match(req)
      const fresh = fetch(req).then((res) => { if (res.ok || res.type === "opaque") cache.put(req, res.clone()); return res }).catch(() => hit)
      return hit || fresh
    })())
    return
  }

  if (url.origin !== location.origin) return

  // Account endpoints are live Worker routes, never documents: without this, the navigation to
  // /api/export would be answered with the cached 404 page.
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/auth/")) return

  // The documents: the installed copy first, so reading never waits on the network.
  event.respondWith((async () => {
    const hit = await caches.match(url.pathname, { cacheName: CACHE })
    if (hit) return hit
    if (req.mode === "navigate") {
      const miss = await caches.match("/404", { cacheName: CACHE })
      if (miss) return new Response(await miss.blob(), { status: 404, headers: miss.headers })
    }
    return fetch(req)
  })())
})
}
`
writeFileSync(join(publicDir, "sw.js"), sw)

// The browser must always ask for a fresh sw.js, or it would never notice an update.
writeFileSync(
  join(publicDir, "_headers"),
  "/sw.js\n  Cache-Control: no-cache\n/version.json\n  Cache-Control: no-cache\n",
)

console.log(
  `postbuild: documents ${content} (${version.documents} topics, ${version.persian} in Persian), cache ${cacheKey}, ${urls.length} files precached`,
)
