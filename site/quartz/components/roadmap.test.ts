import test, { describe } from "node:test"
import assert from "node:assert"
import type { Root } from "hast"
import { render } from "preact-render-to-string"
import { TopicHead, cardSections, pathsOf, sectionsOf } from "./roadmap"

const page = (slug: string, title: string, links: string[] = []) =>
  ({ slug, links, frontmatter: { title, description: title + " d" } }) as any

const files = [
  page("paths/politics-from-zero", "Zero", ["foundations/b", "foundations/a", "foundations/gone"]),
  page("paths/politics-from-zero.fa", "صفر", ["foundations/b", "foundations/a"]),
  page("foundations/a", "A"),
  page("foundations/a.fa", "الف"),
  page("foundations/b", "B"),
  page("foundations/index", "Index"),
]

describe("roadmap", () => {
  test("steps follow the order of the path page and skip links with no page", () => {
    const [path] = pathsOf(files, false)
    assert.deepStrictEqual(
      path.steps.map((s) => s.slug),
      ["foundations/b", "foundations/a"],
    )
  })

  test("Persian takes the twin where there is one", () => {
    const [path] = pathsOf(files, true)
    assert.strictEqual(path.slug, "paths/politics-from-zero.fa")
    assert.deepStrictEqual(
      path.steps.map((s) => s.slug),
      ["foundations/b", "foundations/a.fa"],
    )
  })

  test("a section counts topics once, without twins or index pages", () => {
    const sections = sectionsOf(files, false)
    assert.deepStrictEqual(
      sections.map((s) => [s.folder, s.topics.length]),
      [["foundations", 2]],
    )
  })

  test("each h2 starts a card that keeps the heading", () => {
    const el = (tagName: string) => ({ type: "element", tagName, properties: {}, children: [] })
    const tree = { type: "root", children: [el("p"), el("h2"), el("p"), el("h2"), el("section")] }
    const out = cardSections(tree as unknown as Root).children as any[]
    assert.deepStrictEqual(
      out.map((n) => n.tagName),
      ["p", "section", "section", "section"],
    )
    assert.deepStrictEqual(
      out[1].children.map((n: any) => n.tagName),
      ["h2", "p"],
    )
  })

  test("every topic says it is unreviewed machine text, in its own language", () => {
    const head = (slug: string) => {
      const out = TopicHead({ fileData: page(slug, "T"), allFiles: files } as any)
      return out ? render(out) : ""
    }
    assert.match(head("foundations/a"), /no person has reviewed it/)
    assert.match(head("foundations/a.fa"), /هیچ انسانی/)
    assert.strictEqual(head("about/updates"), "")
  })
})
