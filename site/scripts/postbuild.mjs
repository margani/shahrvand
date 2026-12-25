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
import * as searchText from "./search-text.mjs"

const root = join(fileURLToPath(import.meta.url), "..", "..")
const contentDir = join(root, "..", "content")
const publicDir = join(root, "public")
// Section names in both languages.
const SECTIONS = JSON.parse(readFileSync(join(root, "quartz", "util", "sections.json"), "utf8"))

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

// The titles alone, for the scripts that only ask which pages exist. They used to load the whole
// index (660 KB compressed) on every first page view.
const indexFile = JSON.parse(readFileSync(join(publicDir, "static", "contentIndex.json"), "utf8"))
const indexed = Object.entries(indexFile.content ?? indexFile)
if (!indexed.length) {
  console.error("postbuild: static/contentIndex.json lists no pages")
  process.exit(1)
}
writeFileSync(
  join(publicDir, "static", "pages.json"),
  JSON.stringify(Object.fromEntries(indexed.map(([slug, page]) => [slug, page.title]))),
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
// Social previews are fetched by other sites, never by a reader; they were most of the files of the
// offline copy.
const isPreview = (r) => /(^|\/|-)og-image\.(webp|png)$/.test(r)
const files = walk(publicDir)
  .map((p) => rel(publicDir, p))
  .filter((r) => !SKIP.has(r) && !isPreview(r))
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
    // A failed start is forgotten, so that the next key press tries again.
    "var Sp;function Si(){return Sp||(Sp=(async()=>{Z=await bi();if(!Object.keys(Z).length)throw Z=null,Error(`no index`);await ki(),Rt=!0})().catch(e=>{Sp=null;throw e}))}" +
      Object.values(searchText).map(String).join("") +
      // Words for the reader's language, and what a screen reader is told about the box.
      "function shT(e,f){return document.documentElement.lang===`fa`?f:e}" +
      "function shSay(n,t){let e=n.querySelector(`.search-status`);e||(e=document.createElement(`p`),e.className=`search-status`,e.setAttribute(`role`,`status`),n.querySelector(`.search-layout`).before(e));e.textContent=t}" +
      "function shName(n,i,f){n.setAttribute(`role`,`dialog`),n.setAttribute(`aria-modal`,`true`),n.setAttribute(`aria-label`,shT(`Search`,`جستجو`));f.id=`search-results`,f.setAttribute(`aria-label`,shT(`Search results`,`نتیجه‌های جستجو`));for(let[k,v]of Object.entries({role:`combobox`,[`aria-controls`]:f.id,[`aria-expanded`]:`false`,[`aria-autocomplete`]:`list`,[`aria-label`]:shT(`Search for something`,`جستجو در سایت`)}))i.setAttribute(k,v)}",
  ],
  ["await Si(),await wi()", "await wi()"],
  ["W=_=>{Me=_,", "W=_=>{Si().catch(()=>{}),shName(n,i,f),shSay(n,``),Me=_,"],
  [
    "nt=async _=>{let A=_.target.value;bt=A;",
    "nt=async _=>{let A=_.target.value;bt=A;if(!Rt)shSay(n,A.trim()?shT(`Searching…`,`در حال جستجو…`):``);" +
      "try{await Si()}catch{shSay(n,A.trim()?shT(`Search could not load. Check your connection and try again.`,`جستجو بار نشد. اتصال اینترنت را بررسی کنید و دوباره بنویسید.`):``);return}if(A!==_.target.value)return;",
  ],
  // Everything below: Persian spelling, ranking, and names for screen readers (search-text.mjs).
  [
    /Ci=t=>\{let e=\[\],n=-1,r=-1,i=t\.toLowerCase\(\).*?e\.push\(i\.slice\(n\)\),e\},le=/,
    "Ci=t=>shEncode(t),le=",
  ],
  [/function Ln\(t\)\{.*?\}function vi\(/, "function Ln(t){return shTerms(t)}function vi("],
  [
    'i=n.map(h=>h.replace(/[.*+?^${}()|[\\]\\\\]/g,"\\\\$&")).join("|")',
    'i=n.map(shPattern).join("|")',
  ],
  [
    /function Sn\(t,e,n\)\{.*?\}function xi\(/,
    "function Sn(t,e,n){return shMark(t,e,n)}function xi(",
  ],
  // Eight arbitrary matches were kept and shown in the index's order; rank them all, then cut.
  [
    "{query:L.query,limit:L.tags.length>0?1e4:kn,index:",
    "{query:shWords(L.query).join(` `),limit:1e4,index:",
  ],
  [
    "he=Nt.map(at=>Bi(ft,at));",
    "sc=at=>shRank(Z[Ht[at]]?.title||``,Ht[at],L.query,shT(!1,!0)),he=(L.query?Nt.map(at=>[sc(at),at]).sort((a,b)=>b[0]-a[0]).map(at=>at[1]):Nt).slice(0,kn).map(at=>Bi(ft,at));",
  ],
  // The message goes to the status line: a list of results may only hold results.
  [
    /if\(tt\(f\),_\.length===0\)\{let A=document\.createElement\("a"\);A\.className="result-card no-match";.*?f\.appendChild\(A\),y=null,/,
    "if(tt(f),i.setAttribute(`aria-expanded`,String(_.length>0)),s.classList.toggle(`display-results`,_.length>0),shSay(n,_.length?``:shT(`No results. Try another word.`,`نتیجه‌ای پیدا نشد. واژهٔ دیگری را امتحان کنید.`)),_.length===0){y=null,",
  ],
  [
    "!Y){tt(f),",
    "!Y){shSay(n,``),i.setAttribute(`aria-expanded`,`false`),i.removeAttribute(`aria-activedescendant`),tt(f),",
  ],
  [
    'M.className="result-card",M.id=A.slug,',
    'M.className="result-card",M.setAttribute("role","option"),M.setAttribute("aria-selected","false"),M.tabIndex=-1,M.lang=M.dir="",/\\.fa$/.test(A.slug)?(M.lang="fa",M.dir="rtl"):(M.lang="en",M.dir="ltr"),M.id=A.slug,',
  ],
  [
    'y&&y.classList.remove("focus"),y=_,y&&(y.classList.add("focus"),',
    'y&&(y.classList.remove("focus"),y.setAttribute("aria-selected","false")),y=_,y?i.setAttribute("aria-activedescendant",y.id):i.removeAttribute("aria-activedescendant"),y&&(y.classList.add("focus"),y.setAttribute("aria-selected","true"),',
  ],
  // On the opened page: find the words as they are written there, not as they were typed.
  [
    'l=(u.textContent??"").toLowerCase().indexOf(t.toLowerCase());',
    'l=(()=>{let w=shWords(t).join(" "),q=w&&new RegExp(shPattern(w),"i").exec(u.textContent??"");return q?(t=q[0],q.index):-1})();',
  ],
]
const searchScript = readdirSync(scriptDir)
  .map((n) => join(scriptDir, n))
  .find((p) => readFileSync(p, "utf8").includes(searchPatches[0][0]))
let patched = searchScript ? readFileSync(searchScript, "utf8") : ""
for (const [from, to] of searchPatches) {
  // A pattern stands for a long stretch of plugin code; it must match once too.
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

// Fixes to the markup of npm plugins and of the build, page by page. Each names what it is for, and
// the build stops when one no longer matches anything.
const pageFixes = {
  // The button named a list that does not exist (toc-N; the list is list-0), and the backlinks list
  // had the same id as the contents.
  "contents button": (html) =>
    html.replace(
      /aria-controls="toc-\d+"([\s\S]*?)<ul id="list-0"/,
      'aria-controls="toc-list"$1<ul id="toc-list"',
    ),
  // The brand was a level-two heading before the page's own first heading.
  "brand heading": (html) =>
    html.replace(/<h2 class="page-title"([\s\S]*?)<\/h2>/, '<div class="page-title"$1</div>'),
  // Folder names came out raw ("foundations"), in English on Persian pages too, and led there to the
  // English list.
  breadcrumbs: (html, file) =>
    html.replace(
      /<nav class="breadcrumb-container" aria-label="breadcrumbs"[\s\S]*?<\/nav>/,
      (nav) => {
        const fa = file.endsWith(".fa.html")
        return (
          nav
            .replace('aria-label="breadcrumbs"', `aria-label="${fa ? "مسیر صفحه" : "Breadcrumbs"}"`)
            .replace(
              /<a href="[^"]*">Home<\/a>/,
              `<a href="${fa ? "/index.fa" : "/"}">${fa ? "خانه" : "Home"}</a>`,
            )
            .replace(
              /<a href="[./]*\/([a-z]+)\/(?:index(?:\.fa)?)?">[^<]*<\/a>/g,
              (link, folder) => {
                const names = SECTIONS[folder]
                return names
                  ? `<a href="/${folder}${fa ? "/index.fa" : ""}">${names[fa ? "fa" : "en"][0]}</a>`
                  : link
              },
            )
            // The last item on a section list is the section itself.
            .replace(/<a href>([a-z]+)<\/a>/, (link, folder) =>
              SECTIONS[folder] ? `<a href>${SECTIONS[folder][fa ? "fa" : "en"][0]}</a>` : link,
            )
        )
      },
    ),
  // The 404 page answers at any address, where "." is some other folder.
  "404 home link": (html, file) =>
    rel(publicDir, file) === "404.html"
      ? html.replace(/(<div class="page-title"[^>]*><a href=)"\."/, '$1"/"')
      : html,
  // "(#37)" at the end of a Persian line was shown as "37#", with the brackets swapped.
  "pull request numbers": (html, file) =>
    file.endsWith(".fa.html")
      ? html.replace(
          /\(<a [^>]*>#\d+(?:(?!<\/a>)[\s\S])*<\/a>\)/g,
          (m) => `<bdi dir="ltr">${m}</bdi>`,
        )
      : html,
}
const fixedPages = Object.fromEntries(Object.keys(pageFixes).map((k) => [k, 0]))
for (const file of walk(publicDir).filter((f) => f.endsWith(".html"))) {
  const before = readFileSync(file, "utf8")
  let html = before
  for (const [name, fix] of Object.entries(pageFixes)) {
    const next = fix(html, file)
    if (next !== html) fixedPages[name]++
    html = next
  }
  if (html !== before) writeFileSync(file, html)
}
for (const [name, count] of Object.entries(fixedPages))
  if (!count) {
    console.error("postbuild: nothing matched for:", name)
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
const HEADERS = `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  X-Frame-Options: DENY
  Permissions-Policy: camera=(), microphone=(), geolocation=()
  Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self' https://fonts.googleapis.com https://fonts.gstatic.com; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'
/sw.js
  Cache-Control: no-cache
/version.json
  Cache-Control: no-cache
`
// The worker keeps each page with its headers, so new headers must make a new offline copy.
const cacheKey = sha(createHash("sha256").update(JSON.stringify(manifest) + HEADERS)).slice(0, 10)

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
// For a reader who asked the browser to save data: enough to start offline. Pages are kept as they
// are read.
const essential = urls.filter(
  (u) =>
    ["/", "/index.fa", "/404", "/version.json", "/static/pages.json"].includes(u) ||
    /\.(css|js)$/.test(u),
)
if (essential.length < 6) {
  console.error("postbuild: the small offline copy is incomplete:", essential.join(" "))
  process.exit(1)
}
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
const ESSENTIAL = ${JSON.stringify(essential)}
const saveData = () => !!(self.navigator.connection && self.navigator.connection.saveData)

if (!MOVED) {
self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE)
    // A few at a time: ~350 files at once makes a slow connection time out.
    const list = saveData() ? ESSENTIAL : PRECACHE
    for (let i = 0; i < list.length; i += 12) {
      await Promise.all(list.slice(i, i + 12).map(async (url) => {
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
    // Kept without the last slash, which the server only redirects away.
    const key = url.pathname.replace(/(.)\\/$/, "$1")
    const hit = await caches.match(key, { cacheName: CACHE })
    if (hit) return hit
    // Not in the copy: a small copy (saveData) lacks most pages, so ask the server before saying 404.
    try {
      const res = await fetch(req)
      if (res.ok && !res.redirected && PRECACHE.includes(key)) {
        const cache = await caches.open(CACHE)
        event.waitUntil(cache.put(key, res.clone()))
      }
      return res
    } catch (error) {
      const miss = req.mode === "navigate" && (await caches.match("/404", { cacheName: CACHE }))
      if (miss) return new Response(await miss.blob(), { status: 404, headers: miss.headers })
      throw error
    }
  })())
})
}
`
writeFileSync(join(publicDir, "sw.js"), sw)

// The browser must always ask for a fresh sw.js, or it would never notice an update.
writeFileSync(join(publicDir, "_headers"), HEADERS)

console.log(
  `postbuild: documents ${content} (${version.documents} topics, ${version.persian} in Persian), cache ${cacheKey}, ${urls.length} files precached (${essential.length} when saving data)`,
)
