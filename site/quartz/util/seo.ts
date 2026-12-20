// What a search engine or a link preview is told about one page. Every absolute address is built
// from baseUrl, so moving to the final domain changes one line of quartz.config.yaml.

// Section and tag lists have no file of their own: Quartz titles them with the folder slug and
// "No description provided".
const SECTIONS: Record<string, [string, string]> = {
  paths: [
    "Learning paths",
    "Ordered reading routes through politics, from the first page to the last.",
  ],
  foundations: [
    "Foundations",
    "The basic ideas and words of politics: power, the state, ideologies, justice and freedom.",
  ],
  institutions: [
    "Institutions",
    "Constitutions, parliaments, courts, parties and elections: how decisions are made and checked.",
  ],
  rights: [
    "Rights",
    "Human rights and civil liberties: what they are, where they come from and how they are contested.",
  ],
  media: [
    "Media literacy",
    "How to read political news critically: sources, propaganda, polls and misinformation.",
  ],
  economy: [
    "Political economy",
    "Money, markets, inequality, welfare and trade, and the political choices behind them.",
  ],
  world: [
    "World politics",
    "States, international organisations, war, peace and the rules between countries.",
  ],
  history: ["History", "The events and movements that shaped the politics of today."],
  about: ["About", "About Shahrvand, a free bilingual site on political literacy."],
}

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
  const folder = slug.endsWith("/index") ? slug.slice(0, -"/index".length) : undefined
  const noindex = slug === "404" || slug === "tags" || slug.startsWith("tags/")

  const section = folder !== undefined ? SECTIONS[folder] : undefined
  // "all topics": a section and its first topic can share a name (Political economy).
  const name = section
    ? folder === "paths" || folder === "about"
      ? section[0]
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
  const article = !home && rest !== undefined && rest !== "index" && sectionSlug !== "tags"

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
    const crumbs = [
      [brand, urlOf(fa ? "index.fa" : "index")],
      [SECTIONS[sectionSlug]?.[0] ?? sectionSlug, `${base}/${sectionSlug}`],
      [name, canonical],
    ]
    graph.push({
      "@type": "BreadcrumbList",
      itemListElement: crumbs.map(([n, item], i) => ({
        "@type": "ListItem",
        position: i + 1,
        name: n,
        item,
      })),
    })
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
