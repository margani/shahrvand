// The path-first design (#20): the top bar links, the home page roadmap, and a topic's place in its
// path. All of it is rendered at build time from the content itself, so a step, a description or a
// count is never typed by hand and never flashes in late. Read marks are painted by personal.js.
import type { Element, Root, RootContent } from "hast"
import { QuartzComponentProps } from "./types"
import { QuartzPluginData } from "../plugins/vfile"
import { SECTION_TEXT } from "../util/seo"

const MAIN_PATH = "paths/politics-from-zero"

export const SECTIONS: [folder: string, en: string, fa: string][] = [
  ["foundations", "Foundations", "مبانی"],
  ["institutions", "Institutions", "نهادها"],
  ["rights", "Rights", "حقوق"],
  ["media", "Media literacy", "سواد رسانه‌ای"],
  ["economy", "Political economy", "اقتصاد سیاسی"],
  ["world", "World politics", "سیاست جهانی"],
  ["history", "History", "تاریخ"],
]

export const isFa = (slug: string) => slug.endsWith(".fa")
const base = (slug: string) => slug.replace(/\.fa$/, "")
export const num = (n: number, fa: boolean) => (fa ? n.toLocaleString("fa-IR") : String(n))

type Files = Map<string, QuartzPluginData>
const bySlug = (all: QuartzPluginData[]): Files => new Map(all.map((f) => [f.slug as string, f]))
const twin = (files: Files, slug: string, fa: boolean) =>
  fa && files.has(slug + ".fa") ? slug + ".fa" : slug
const title = (f: QuartzPluginData) => (f.frontmatter?.title ?? f.slug) as string
const blurb = (f: QuartzPluginData) => (f.frontmatter?.description ?? "") as string

export type Step = { key: string; slug: string; title: string; description: string }
export type Path = { key: string; slug: string; title: string; steps: Step[] }

// A path is a page under paths/ whose links, in order, are its steps.
export function pathsOf(all: QuartzPluginData[], fa: boolean): Path[] {
  const files = bySlug(all)
  return [...files.keys()]
    .filter((k) => k.startsWith("paths/") && !isFa(k) && !k.endsWith("index"))
    .sort((a, b) => Number(b === MAIN_PATH) - Number(a === MAIN_PATH) || a.localeCompare(b))
    .map((key) => {
      const slug = twin(files, key, fa)
      const page = files.get(slug)!
      const keys = [...new Set(((page.links ?? []) as string[]).map(base))].filter((k) =>
        files.has(k),
      )
      const steps = keys.map((k) => {
        const s = twin(files, k, fa)
        const f = files.get(s)!
        return { key: k, slug: s, title: title(f), description: blurb(f) }
      })
      return { key, slug, title: title(page), steps }
    })
    .filter((p) => p.steps.length > 0)
}

export function sectionsOf(all: QuartzPluginData[], fa: boolean) {
  const files = bySlug(all)
  return SECTIONS.map(([folder, en, faName]) => {
    const topics = [...files.keys()]
      .filter((k) => k.startsWith(folder + "/") && !isFa(k) && !k.endsWith("/index"))
      .map((k) => {
        const slug = twin(files, k, fa)
        const f = files.get(slug)!
        return { key: k, slug, title: title(f), description: blurb(f) }
      })
      .sort((a, b) => a.title.localeCompare(b.title, fa ? "fa" : "en"))
    return { folder, name: fa ? faName : en, topics }
  }).filter((s) => s.topics.length > 0)
}

function A({ slug, children, ...rest }: { slug: string; children: any; [k: string]: any }) {
  const cls = rest.class ? rest.class + " internal" : "internal"
  return (
    <a {...rest} class={cls} href={"/" + slug.replace(/(^|\/)index$/, "")} data-slug={slug}>
      {children}
    </a>
  )
}

// Paths and Topics. lang.js swaps the words on pages that have no twin, hence the data attributes.
export function TopNav({ fileData }: QuartzComponentProps) {
  const fa = isFa(fileData.slug as string)
  const home = fa ? "index.fa" : "index"
  const link = (hash: string, en: string, faText: string) => (
    <a
      class="rm-nav-link"
      href={(fa ? "/index.fa" : "/") + "#" + hash}
      data-home={home}
      data-en={en}
      data-fa={faText}
    >
      {fa ? faText : en}
    </a>
  )
  return (
    <nav
      class="rm-nav"
      aria-label={fa ? "بخش‌های سایت" : "Site"}
      data-en="Site"
      data-fa="بخش‌های سایت"
    >
      {link("path", "Paths", "مسیرها")}
      {link("topics", "Topics", "موضوع‌ها")}
    </nav>
  )
}

export const isHome = (slug: string) => slug === "index" || slug === "index.fa"

export function Home({ fileData, allFiles }: QuartzComponentProps) {
  const fa = isFa(fileData.slug as string)
  const t = (en: string, faText: string) => (fa ? faText : en)
  const [path, ...more] = pathsOf(allFiles, fa)
  if (!path) throw new Error("roadmap: no learning path under content/paths/")
  const sections = sectionsOf(allFiles, fa)
  const n = num(path.steps.length, fa)
  return (
    <div class="rm-home popover-hint" dir={fa ? "rtl" : "ltr"}>
      <div class="rm-side">
        <h1>{t("Understand politics, one step at a time", "سیاست را قدم به قدم بفهمید")}</h1>
        <p class="rm-intro">
          {t(
            `Political literacy in English and Persian. The path “${path.title}” has ${n} stations. Read them in order, or step in wherever you like.`,
            `سواد سیاسی به فارسی و انگلیسی. مسیر «${path.title}» ${n} ایستگاه دارد. به ترتیب بخوانید، یا از هر ایستگاهی که خواستید وارد شوید.`,
          )}
        </p>
        <div class="rm-progress">
          <div class="rm-progress-head">
            <span>{t("Your progress", "پیشرفت شما")}</span>
            <span class="rm-count">{t(`0 of ${n}`, `۰ از ${n}`)}</span>
          </div>
          <div class="rm-bar">
            <div class="rm-bar-fill" style="width:0%"></div>
          </div>
          <A slug={path.steps[0].slug} class="rm-continue rm-btn">
            {t("Start: ", "شروع: ") + path.steps[0].title}
          </A>
        </div>
        <ul class="rm-chips">
          {sections.map((s) => (
            <li>
              <a href={"#topics-" + s.folder}>
                {s.name} <span>{num(s.topics.length, fa)}</span>
              </a>
            </li>
          ))}
        </ul>
        {more.length > 0 && (
          <div class="rm-more">
            <h2>{t("More paths", "مسیرهای دیگر")}</h2>
            <ul>
              {more.map((p) => (
                <li>
                  <A slug={p.slug}>{p.title}</A>
                  <span>
                    {t(`${p.steps.length} stations`, `${num(p.steps.length, true)} ایستگاه`)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      <section class="rm-card rm-road" id="path">
        <h2>
          <A slug={path.slug}>{path.title}</A>
        </h2>
        <ol class="rm-stations">
          {path.steps.map((s, i) => (
            <li data-step={s.key} data-title={s.title} class={i === 0 ? "current" : ""}>
              <span class="rm-dot" aria-hidden="true">
                {num(i + 1, fa)}
              </span>
              <div>
                <A slug={s.slug} class="rm-station-title">
                  {s.title}
                </A>
                <p>{s.description}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>
      <section class="rm-topics" id="topics">
        {sections.map((s) => (
          <div class="rm-card" id={"topics-" + s.folder}>
            <h2>{s.name}</h2>
            <ul>
              {s.topics.map((topic) => (
                <li>
                  <A slug={topic.slug}>{topic.title}</A>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>
    </div>
  )
}

// The list page of one section: by title, or in the home page's order for the paths.
export function SectionList({ fileData, allFiles }: QuartzComponentProps) {
  const slug = fileData.slug as string
  const fa = isFa(slug)
  const folder = slug.split("/")[0]
  const files = bySlug(allFiles)
  const items =
    folder === "paths"
      ? pathsOf(allFiles, fa).map((p) => ({ ...p, description: blurb(files.get(p.slug)!) }))
      : (sectionsOf(allFiles, fa).find((s) => s.folder === folder)?.topics ??
        [...files.values()]
          .filter((f) => {
            const s = f.slug as string
            return s.startsWith(folder + "/") && isFa(s) === fa && !base(s).endsWith("/index")
          })
          .map((f) => ({ slug: f.slug as string, title: title(f), description: blurb(f) })))
  if (items.length === 0) throw new Error(`roadmap: no pages to list on ${slug}`)
  return (
    <article class="popover-hint rm-section" dir={fa ? "rtl" : "ltr"}>
      <p class="rm-section-intro">{SECTION_TEXT[folder]?.[fa ? "fa" : "en"][1]}</p>
      <ul class="rm-list">
        {items.map((i) => (
          <li>
            <A slug={i.slug}>{i.title}</A>
            {i.description && <p>{i.description}</p>}
          </li>
        ))}
      </ul>
    </article>
  )
}

const placesOf = ({ fileData, allFiles }: QuartzComponentProps) => {
  const slug = fileData.slug as string
  return pathsOf(allFiles, isFa(slug))
    .map((path) => ({ path, i: path.steps.findIndex((s) => s.key === base(slug)) }))
    .filter((p) => p.i >= 0)
}

// Above the article: the page's place in each of its paths, then its one-sentence summary.
export function TopicHead(props: QuartzComponentProps) {
  const slug = props.fileData.slug as string
  if (!SECTIONS.some(([folder]) => slug.startsWith(folder + "/")) || base(slug).endsWith("/index"))
    return null
  const fa = isFa(slug)
  const summary = props.fileData.frontmatter?.description as string | undefined
  return (
    <div class="rm-topic-head" dir={fa ? "rtl" : "ltr"}>
      {placesOf(props).map(({ path, i }) => (
        <div class="rm-strip">
          <div class="rm-strip-head">
            <A slug={path.slug}>{path.title}</A>
            <span class="rm-pos">
              {num(i + 1, fa)} {fa ? "از" : "of"} {num(path.steps.length, fa)}
            </span>
          </div>
          <div class="rm-segments" aria-hidden="true">
            {path.steps.map((s, j) => (
              <span data-step={s.key} class={j === i ? "here" : ""}></span>
            ))}
          </div>
        </div>
      ))}
      {summary && (
        <div class="rm-card rm-summary">
          <h2>{fa ? "در یک جمله" : "In one sentence"}</h2>
          <p>{summary}</p>
        </div>
      )}
      {/* The owner's choice (#30): a reader must not take unchecked machine text for reviewed text. */}
      <p class="rm-unreviewed">
        {fa
          ? "این متن را ماشین نوشته و هنوز هیچ انسانی بازبینی‌اش نکرده است. نکته‌های مهم را با منبع‌ها تطبیق دهید."
          : "This text is machine-written and no person has reviewed it yet. Check important points against the sources."}
      </p>
    </div>
  )
}

// A topic on no path ended without a way on. The next topics of its section, in the order of the
// section's list, starting over after the last.
function MoreInSection({ fileData, allFiles }: QuartzComponentProps) {
  const slug = fileData.slug as string
  const fa = isFa(slug)
  const section = sectionsOf(allFiles, fa).find((s) => slug.startsWith(s.folder + "/"))
  const at = section ? section.topics.findIndex((t) => t.key === base(slug)) : -1
  if (!section || at < 0) return null
  const more = [...section.topics.slice(at + 1), ...section.topics.slice(0, at)].slice(0, 4)
  return (
    <nav class="rm-card rm-more-section" dir={fa ? "rtl" : "ltr"} aria-labelledby="rm-more-h">
      <h2 id="rm-more-h">{fa ? "بیشتر در این بخش" : "More in this section"}</h2>
      <ul class="rm-list">
        {more.map((t) => (
          <li>
            <A slug={t.slug}>{t.title}</A>
            {t.description && <p>{t.description}</p>}
          </li>
        ))}
      </ul>
      <p>
        <A slug={`${section.folder}/index${fa ? ".fa" : ""}`}>
          {fa ? `همهٔ موضوع‌های «${section.name}»` : `All topics in ${section.name}`}
        </A>
      </p>
    </nav>
  )
}

// Below the article: previous and next in the first path that holds the page.
export function TopicNav(props: QuartzComponentProps) {
  const place = placesOf(props)[0]
  const fa = isFa(props.fileData.slug as string)
  if (!place) return <MoreInSection {...props} />
  const { path, i } = place
  const prev = path.steps[i - 1]
  const next = path.steps[i + 1]
  return (
    <nav class="rm-pager" dir={fa ? "rtl" : "ltr"} aria-label={fa ? "گام‌های مسیر" : "Path steps"}>
      {prev && (
        <A slug={prev.slug} class="rm-btn rm-btn-quiet rm-prev">
          {fa ? "قبلی" : "Previous"}
        </A>
      )}
      <A slug={next ? next.slug : path.slug} class="rm-btn rm-next" data-ps-done="1">
        {next
          ? (fa ? "خواندم، بعدی: " : "Read it, next: ") + next.title
          : fa
            ? "خواندم، پایان مسیر"
            : "Read it, finish the path"}
      </A>
    </nav>
  )
}

// Each h2 and what follows it becomes one card. Heading ids stay where they were, so anchors,
// the table of contents and saved highlights are unaffected.
export function cardSections(tree: Root): Root {
  const out: RootContent[] = []
  let card: Element | null = null
  for (const node of tree.children) {
    if (node.type === "element" && node.tagName === "h2") {
      card = {
        type: "element",
        tagName: "section",
        properties: { className: ["rm-card"] },
        children: [],
      }
      out.push(card)
    }
    // The footnote list is already a section of its own.
    if (node.type === "element" && node.tagName === "section" && node !== card) card = null
    if (card && node.type !== "doctype") card.children.push(node)
    else out.push(node)
  }
  return { ...tree, children: out }
}
