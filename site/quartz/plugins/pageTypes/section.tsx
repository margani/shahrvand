import { FullSlug } from "../../util/path"
import { SECTION_TEXT } from "../../util/seo"
import { SectionList } from "../../components/roadmap"
import { defaultProcessedContent } from "../vfile"
import { QuartzPageTypePlugin } from "../types"
import { match } from "./matchers"

/**
 * One list page per section and language. The folder-page plugin made one page for both languages,
 * sorted by the date of the last edit (so it looked random) and with no descriptions, and a Persian
 * reader or search engine had no address of its own for it.
 */
export const SectionPageType: QuartzPageTypePlugin = () => ({
  name: "SectionPage",
  priority: 5,
  match: match.none(),
  generate({ content, ctx }) {
    const slugs = content.map(([, file]) => file.data.slug as string)
    return Object.entries(SECTION_TEXT)
      .filter(([folder]) => slugs.some((s) => s.startsWith(folder + "/")))
      .flatMap(([folder, text]) =>
        (["en", "fa"] as const).map((lang) => {
          const [title, description] = text[lang]
          const slug = `${folder}/index${lang === "fa" ? ".fa" : ""}` as FullSlug
          return { slug, title, description }
        }),
      )
      .filter(({ slug }) => !slugs.includes(slug))
      .map(({ slug, title, description }) => {
        // Head.tsx looks here for the page in the other language (hreflang).
        if (!ctx.allSlugs.includes(slug)) ctx.allSlugs.push(slug)
        const [, vfile] = defaultProcessedContent({
          slug,
          text: description,
          description,
          frontmatter: { title, description, tags: [] },
        })
        return { slug, title, data: vfile.data }
      })
  },
  layout: "folder",
  body: () => SectionList,
})
