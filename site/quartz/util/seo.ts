// What a search engine or a link preview is told about one page. Every absolute address is built
// from baseUrl, so moving to the final domain changes one line of quartz.config.yaml.

import sections from "./sections.json"

// Section lists have no file of their own. Their names and descriptions, in both languages, are
// also read by the section pages (plugins/pageTypes/section.tsx) and scripts/postbuild.mjs.
export const SECTION_TEXT = sections as unknown as Record<
  string,
  Record<"en" | "fa", [name: string, description: string]>
>

export interface SeoInput {
  baseUrl: string
  siteName: string
  slug: string
  title: string
  description: string
  modified?: Date
  allSlugs: readonly string[]
}

const SITE_FA = "شهروند"

export function seo({ baseUrl, siteName, slug, title, description, modified, allSlugs }: SeoInput) {
  const base = `https://${baseUrl}`
  // Pages are served without ".html" and without "/index"; anything else redirects.
  const urlOf = (s: string) => `${base}/${s === "index" ? "" : s.replace(/\/index$/, "")}`
  const fa = slug.endsWith(".fa")
  const en = slug.replace(/\.fa$/, "")
  const home = en === "index"
  const folder = en.endsWith("/index") ? en.slice(0, -"/index".length) : undefined
  const noindex = slug === "404" || slug === "tags" || slug.startsWith("tags/")

  const section = folder !== undefined ? SECTION_TEXT[folder]?.[fa ? "fa" : "en"] : undefined
  // "all topics": a section and its first topic can share a name (Political economy).
  const name = section
    ? folder === "paths" || folder === "about"
      ? section[0]
      : fa
        ? `${section[0]}: همهٔ موضوع‌ها`
        : `${section[0]}: all topics`
    : title
  const desc = section?.[1] ?? description
  const brand = fa ? SITE_FA : siteName
  const fullTitle = home
    ? fa
      ? `${SITE_FA} | آموزش سواد سیاسی به فارسی و انگلیسی`
      : `${siteName}: political literacy in English and Persian`
    : `${name} | ${brand}`

  const slugs = new Set(allSlugs)
  const alternates =
    !noindex && slugs.has(en) && slugs.has(`${en}.fa`)
      ? [
          { lang: "en", href: urlOf(en) },
          { lang: "fa", href: urlOf(`${en}.fa`) },
          { lang: "x-default", href: urlOf(en) },
        ]
      : []

  const canonical = urlOf(slug)
  const [sectionSlug, rest] = slug.split("/")
  const article = !home && rest !== undefined && folder === undefined && sectionSlug !== "tags"

  // Search engines show this trail, so a Persian page names its section in Persian and leads to the
  // Persian list.
  const breadcrumbs = (last: [name: string, item: string][]) => ({
    "@type": "BreadcrumbList",
    itemListElement: [[brand, urlOf(fa ? "index.fa" : "index")], ...last].map(([n, item], i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: n,
      item,
    })),
  })

  const graph: object[] = []
  if (home) {
    graph.push({
      "@type": "WebSite",
      name: siteName,
      alternateName: SITE_FA,
      url: `${base}/`,
      description: desc,
      inLanguage: ["en", "fa"],
    })
  } else if (article && sectionSlug !== "about") {
    const org = { "@type": "Organization", name: siteName, url: `${base}/` }
    graph.push({
      "@type": "Article",
      headline: name,
      description: desc,
      url: canonical,
      inLanguage: fa ? "fa" : "en",
      dateModified: modified?.toISOString(),
      author: org,
      publisher: org,
      isAccessibleForFree: true,
      license: "https://creativecommons.org/licenses/by-sa/4.0/",
    })
    graph.push(
      breadcrumbs([
        [
          SECTION_TEXT[sectionSlug]?.[fa ? "fa" : "en"][0] ?? sectionSlug,
          urlOf(`${sectionSlug}/index${fa ? ".fa" : ""}`),
        ],
        [name, canonical],
      ]),
    )
  } else if (section) {
    graph.push(
      {
        "@type": "CollectionPage",
        name,
        description: desc,
        url: canonical,
        inLanguage: fa ? "fa" : "en",
      },
      breadcrumbs([[section[0], canonical]]),
    )
  }

  return {
    title: fullTitle,
    description: desc,
    canonical,
    noindex,
    article,
    locale: fa ? "fa_IR" : "en_US",
    alternates,
    // "<" escaped so that a title can never close the script element.
    jsonLd: graph.length
      ? JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replace(
          /</g,
          "\\u003c",
        )
      : undefined,
  }
}
