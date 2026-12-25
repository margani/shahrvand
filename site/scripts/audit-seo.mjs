// Audit of the built site for what search engines read. Exit 0 = passed, 1 = a check failed,
// 2 = it could not run. These are invisible in a browser, so only a build check notices a
// regression (Persian pages shipped as lang="en" for weeks because a script fixed it on screen).
import { readFileSync, readdirSync, existsSync, statSync } from "node:fs"
import { join, relative, dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import yaml from "js-yaml"

const site = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const pub = process.argv[2] ? resolve(process.argv[2]) : join(site, "public")
const base = "https://" + yaml.load(readFileSync(join(site, "quartz.config.yaml"), "utf8")).configuration.baseUrl
const fails = []
let checks = 0
const check = (cond, msg) => { checks++; if (!cond) fails.push(msg) }

const walk = (dir) => readdirSync(dir).flatMap((n) => {
  const p = join(dir, n)
  return statSync(p).isDirectory() ? walk(p) : [p]
})
const files = walk(pub).filter((p) => p.endsWith(".html")).map((p) => relative(pub, p).replaceAll("\\", "/"))
if (!files.length) { console.error("audit-seo: no pages in", pub); process.exit(2) }

const urlOf = (f) => {
  const s = f.replace(/\.html$/, "")
  return base + "/" + (s === "index" ? "" : s.replace(/\/index$/, ""))
}
const pages = new Map()
for (const f of files) {
  const html = readFileSync(join(pub, f), "utf8")
  // Alias pages are bare redirects.
  if (/http-equiv="refresh"/i.test(html)) continue
  pages.set(urlOf(f), { f, html })
}

let topics = 0
let sections = 0
const titles = new Map()
for (const [url, { f, html }] of pages) {
  const head = html.split("</head>")[0]
  const hidden = /<meta name="robots" content="noindex/.test(head)
  if (f === "404.html" || f.startsWith("tags/")) { check(hidden, `${f}: should be noindex`); continue }
  check(!hidden, `${f}: noindex`)
  const fa = f.endsWith(".fa.html")
  check(new RegExp(`<html lang="${fa ? "fa" : "en"}"`).test(html), `${f}: wrong lang`)
  check(head.includes(`<link rel="canonical" href="${url}"`), `${f}: canonical is not ${url}`)
  const title = /<title>([^<]*)<\/title>/.exec(head)?.[1] ?? ""
  check(title.includes(fa ? "شهروند" : "Shahrvand"), `${f}: title without the site name: ${title}`)
  check(!titles.has(title), `${f}: same title as ${titles.get(title)}`)
  titles.set(title, f)
  const desc = /<meta name="description" content="([^"]*)"/.exec(head)?.[1] ?? ""
  check(desc.length >= 20 && desc !== "No description provided", `${f}: no real description`)
  const alts = [...head.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"/g)]
  const twin = fa ? f.replace(/\.fa\.html$/, ".html") : f.replace(/\.html$/, ".fa.html")
  if (existsSync(join(pub, twin))) {
    check(alts.length === 3, `${f}: needs hreflang en, fa and x-default`)
    for (const [, , href] of alts) check(pages.has(href), `${f}: hreflang to a missing page ${href}`)
  } else check(alts.length === 0, `${f}: hreflang without a twin`)
  const ld = [...head.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)]
  let types = []
  try { types = ld.flatMap((m) => JSON.parse(m[1])["@graph"].map((n) => n["@type"])) } catch {}
  if (/^index(\.fa)?\.html$/.test(f)) check(types.includes("WebSite"), `${f}: no WebSite data`)
  else if (/\/index(\.fa)?\.html$/.test(f)) {
    sections++
    check(existsSync(join(pub, twin)), `${f}: a section list needs both languages`)
    check(types.includes("CollectionPage") && types.includes("BreadcrumbList"), `${f}: no CollectionPage/BreadcrumbList data`)
  } else if (!f.startsWith("about/")) {
    topics++
    check(types.includes("Article") && types.includes("BreadcrumbList"), `${f}: no Article/BreadcrumbList data`)
  }
}
check(topics > 0, "no topic pages were audited")
check(sections > 0, "no section lists were audited")

const map = existsSync(join(pub, "sitemap.xml")) ? readFileSync(join(pub, "sitemap.xml"), "utf8") : ""
const locs = [...map.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])
check(locs.length > 0, "sitemap.xml is empty or missing")
for (const l of locs) check(pages.has(l) && !l.startsWith(base + "/tags"), `sitemap: ${l} is not an indexable page`)
for (const url of pages.keys())
  if (!url.startsWith(base + "/tags") && url !== base + "/404") check(locs.includes(url), `sitemap: ${url} is missing`)
const robots = existsSync(join(pub, "robots.txt")) ? readFileSync(join(pub, "robots.txt"), "utf8") : ""
check(robots.includes(`Sitemap: ${base}/sitemap.xml`), "robots.txt does not name the sitemap")

if (fails.length) console.error(fails.slice(0, 40).join("\n"))
console.log(`audit-seo: ${pages.size} pages, ${checks} checks, ${fails.length} failed`)
process.exit(fails.length ? 1 : 0)
