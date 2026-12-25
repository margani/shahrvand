import test from "node:test"
import assert from "node:assert"
import { shEncode, shMark, shPattern, shRank, shWords } from "./search-text.mjs"

// What the index does: every word of the query must start some word of the text.
const finds = (query, text) => {
  const have = shEncode(text)
  const words = shWords(query)
  return words.length > 0 && words.every((w) => have.some((h) => h.startsWith(w)))
}

test("the usual ways to type a Persian word find it", () => {
  const cases = [
    ["همهپرسی", "همه‌پرسی"],
    ["همه پرسی", "همه‌پرسی"],
    ["همه‌پرسی", "همه‌پرسی"],
    ["همه‌پرسی", "یک همه پرسی"],
    ["جامعه مدنی", "جامعهٔ مدنی"],
    ["جامعهٔ مدنی", "جامعه‌ی مدنی"],
    ["جامعۀ مدنی", "جامعه مدنی"],
    ["رای", "رأی"],
    ["رأی", "حق رای"],
    ["آزادي", "آزادی"],
    ["ازادی", "آزادی"],
    ["ليبراليسم", "لیبرالیسم"],
    ["كشور", "کشور"],
    ["مسئولیت", "مسؤولیت و مسئولیت"],
    ["دموکراسی", "«دموکراسی»"],
    ["1357", "انقلاب ۱۳۵۷"],
    ["۱۳۵۷", "1357"],
    ["cafe", "Café"],
  ]
  for (const [q, text] of cases) assert.ok(finds(q, text), `${q} in ${text}`)
  assert.ok(!finds("سوسیالیسم", "لیبرالیسم"))
  assert.deepEqual(shWords("؟ !"), [])
})

test("matches are marked in the text as it was written", () => {
  assert.equal(
    shMark("جامعه مدنی", "کتاب جامعهٔ مدنی"),
    'کتاب <span class="highlight">جامعهٔ مدنی</span>',
  )
  assert.equal(shMark("همه پرسی", "همه‌پرسی"), '<span class="highlight">همه‌پرسی</span>')
  assert.equal(shMark("راي", "رأی"), '<span class="highlight">رأی</span>')
})

test("escaped text is shown once, and stays escaped", () => {
  assert.equal(
    shMark("law", "law &amp; order &lt;b&gt;"),
    '<span class="highlight">law</span> &amp; order &lt;b&gt;',
  )
  assert.equal(shMark("?", "a & b"), "a &amp; b")
})

test("an excerpt contains the match", () => {
  const text = "x ".repeat(500) + "target " + "y ".repeat(500)
  const html = shMark("target", text, true)
  assert.match(html, /<span class="highlight">target<\/span>/)
  assert.ok(html.startsWith("… ") && html.endsWith(" …"))
})

test("titles first, then the reader's language", () => {
  const r = (title, slug, fa) => shRank(title, slug, "democracy", fa)
  assert.ok(r("Democracy", "a", false) > r("Democracy in crisis", "b", false))
  assert.ok(r("Democracy in crisis", "b", false) > r("Social democracy", "c", false))
  assert.ok(r("Social democracy", "c", false) > r("Law", "d", false))
  assert.ok(r("Law", "d", false) > r("Law", "d.fa", false))
  assert.ok(r("Democracy", "a", true) > r("قانون", "d.fa", true))
})

test("a pattern never matches the empty string", () => {
  for (const t of ["a", "ا", "1", "a b"]) assert.ok(!new RegExp(shPattern(t)).test(""))
})
