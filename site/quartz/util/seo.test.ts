import test, { describe } from "node:test"
import assert from "node:assert"
import { seo } from "./seo"

const page = (slug: string, title = "T") =>
  seo({
    baseUrl: "example.org",
    siteName: "Site",
    slug,
    title,
    description: "D",
    allSlugs: ["rights/index", "rights/index.fa", "rights/a", "rights/a.fa"],
  })
const graph = (slug: string, title?: string) =>
  JSON.parse(page(slug, title).jsonLd!)["@graph"] as Record<string, any>[]
const trail = (slug: string) =>
  graph(slug, "T")
    .find((n) => n["@type"] === "BreadcrumbList")!
    .itemListElement.map((i: any) => [i.name, i.item])

describe("seo", () => {
  test("a Persian page has a Persian trail to the Persian section list", () => {
    assert.deepEqual(trail("rights/a.fa"), [
      ["شهروند", "https://example.org/index.fa"],
      ["حقوق", "https://example.org/rights/index.fa"],
      ["T", "https://example.org/rights/a.fa"],
    ])
    assert.deepEqual(trail("rights/a")[1], ["Rights", "https://example.org/rights"])
  })

  test("section lists are collections in both languages, linked as twins", () => {
    const fa = page("rights/index.fa")
    assert.equal(fa.canonical, "https://example.org/rights/index.fa")
    assert.match(fa.title, /^حقوق: همهٔ موضوع‌ها/)
    assert.equal(fa.article, false)
    assert.deepEqual(
      fa.alternates.map((a) => a.href),
      [
        "https://example.org/rights",
        "https://example.org/rights/index.fa",
        "https://example.org/rights",
      ],
    )
    for (const slug of ["rights/index", "rights/index.fa"])
      assert.deepEqual(
        graph(slug).map((n) => n["@type"]),
        ["CollectionPage", "BreadcrumbList"],
      )
  })
})
