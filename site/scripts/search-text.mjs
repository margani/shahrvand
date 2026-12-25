// How the search box compares text. postbuild.mjs puts these functions into the search plugin's
// script (with toString(), so each may use only the others and globals); search-text.test.mjs tests
// them here.
//
// The plugin compared raw words, so an ordinary Persian query found nothing: همه‌پرسی typed joined
// or with a space, an Arabic ي or ك from another keyboard, رای for رأی, a word next to a «.

// One spelling for all of these. NFKD splits أ into ا and a mark, ۀ into ه and a mark, é into e
// and a mark; the marks then go. ZWNJ stays, because it separates the parts of a word.
export function shFold(text) {
  return text
    .normalize("NFKD")
    .replace(/[\p{M}\u0640\u0621]/gu, "")
    .replace(/[يى]/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/[ةە]/g, "ه")
    .replace(/[۰-۹٠-٩]/g, (d) => String(d.charCodeAt(0) & 15))
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\u200c]+/gu, " ")
}

// Words of the index: a word written with a ZWNJ counts both as its parts and joined.
export function shEncode(text) {
  const out = []
  for (const word of shFold(text).split(" ")) {
    const parts = word.split("\u200c").filter(Boolean)
    if (parts.length > 1) out.push(parts.join(""))
    for (const part of parts) {
      // Chinese, Japanese and Korean have no spaces, so every character is a word.
      const chars = part.match(
        /[\u3040-\u30ff\u4e00-\u9fff\uac00-\ud7af]|[^\u3040-\u30ff\u4e00-\u9fff\uac00-\ud7af]+/g,
      )
      if (chars) out.push(...chars)
    }
  }
  return out
}

// Words of a query. A ZWNJ becomes a space, so the text matches whether it was written with
// a ZWNJ or a space there.
export function shWords(query) {
  return shFold(query)
    .replace(/\u200c/g, " ")
    .split(" ")
    .filter(Boolean)
}

// The words again, longest run first: whole phrases are marked before single words.
export function shTerms(query) {
  const words = shWords(query)
  const out = [...words]
  for (let i = 2; i <= words.length; i++) out.push(words.slice(0, i).join(" "))
  return out.sort((a, b) => b.length - a.length)
}

// Source of a pattern that finds a folded term in the text as it was written.
export function shPattern(term) {
  const same = {
    ا: "[اأإآٱ]",
    ی: "[یيىئ]",
    ک: "[کك]",
    ه: "[هةۀە]",
    و: "[وؤ]",
    " ": "[\\s\\u200c]+",
  }
  return [...term]
    .map((c) =>
      /[0-9]/.test(c)
        ? `[${c}${"۰۱۲۳۴۵۶۷۸۹"[c]}${"٠١٢٣٤٥٦٧٨٩"[c]}]`
        : (same[c] ?? c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")),
    )
    .join("[\\u200c\\u0640\\u0300-\\u036f\\u064b-\\u065f\\u0670]*")
}

// Higher is better: the title says it, then the page is in the reader's language. An exact title
// in the other language still beats a passing mention in this one.
export function shRank(title, slug, query, fa) {
  const words = shWords(query)
  const have = shEncode(title)
  const flat = shWords(title).join("")
  const wanted = words.join("")
  let score = 0
  if (words.length) {
    if (flat === wanted) score = 6
    else if (flat.startsWith(wanted)) score = 5
    else if (words.every((w) => have.some((h) => h.startsWith(w)))) score = 4
  }
  return score + (slug.endsWith(".fa") === fa ? 3 : 0)
}

// HTML of a title or an excerpt with the matches marked. The index stores escaped text and the
// plugin escaped it again, so readers saw "&amp;".
export function shMark(query, text, excerpt) {
  const plain = text
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&#039;", "'")
    .replaceAll("&#39;", "'")
    .replaceAll("&amp;", "&")
  let words = plain.split(/\s+/).filter(Boolean)
  const terms = shTerms(query)
  let before = ""
  let after = ""
  if (excerpt) {
    const size = 30
    const single = shWords(query)
    const hits = words.map((w) => shEncode(w).some((x) => single.some((s) => x.startsWith(s))))
    let best = 0
    let at = 0
    let now = 0
    for (let i = 0; i < hits.length; i++) {
      now += hits[i] ? 1 : 0
      if (i >= size) now -= hits[i - size] ? 1 : 0
      if (now > best) {
        best = now
        at = Math.max(0, i - size + 1)
      }
    }
    // Start a little before the first match in the best stretch, so that it is on screen.
    while (at < hits.length - 1 && best && !hits[at]) at++
    const from = Math.max(0, at - 6)
    before = from > 0 ? "… " : ""
    after = from + 2 * size < words.length ? " …" : ""
    words = words.slice(from, from + 2 * size)
  }
  const esc = (s) =>
    s
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
  const line = words.join(" ")
  let html = ""
  let last = 0
  if (terms.length)
    for (const m of line.matchAll(new RegExp(terms.map(shPattern).join("|"), "gi"))) {
      html += esc(line.slice(last, m.index)) + `<span class="highlight">${esc(m[0])}</span>`
      last = m.index + m[0].length
    }
  return before + html + esc(line.slice(last)) + after
}
