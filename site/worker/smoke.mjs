// Run from site/ against `wrangler dev -c wrangler.dev.jsonc` (see CLAUDE.md). Exit 1 on a failed check,
// 2 if it could not run, never 0 with nothing tested. LOCAL ONLY: it seeds rows in the local database,
// in .wrangler/state or the directory that wrangler dev got as --persist-to. A second run within an
// hour on the same state meets the rate limits of the first, so give each run a new state directory.
import { execFileSync } from "node:child_process"
import { request as httpRequest } from "node:http"
const base = process.argv[2],
  stateDir = process.argv[3] ?? ".wrangler/state"
if (!base) {
  console.error("usage: node worker/smoke.mjs <base-url> [state-dir]")
  process.exit(2)
}
if (!["localhost", "127.0.0.1"].includes(new URL(base).hostname)) {
  console.error("smoke: local servers only")
  process.exit(2)
}
const sql = (command) => {
  try {
    return JSON.parse(
      execFileSync(
        "npx",
        [
          "wrangler",
          "d1",
          "execute",
          "shahrvand",
          "--local",
          "-c",
          "wrangler.dev.jsonc",
          "--persist-to",
          stateDir,
          "--json",
          "--command",
          command,
        ],
        { encoding: "utf8" },
      ),
    )[0].results
  } catch (e) {
    console.error("smoke: cannot reach the local database in", stateDir, e.stdout || e.message)
    process.exit(2)
  }
}
let ran = 0,
  failed = 0
const check = (name, ok, extra = "") => {
  ran++
  if (!ok) failed++
  console.log(`${ok ? "ok  " : "FAIL"} ${name} ${ok ? "" : extra}`)
}
const origin = new URL(base).origin
const jar = {}
const client =
  (id) =>
  async (method, path, body, o = true) => {
    const res = await fetch(base + path, {
      method,
      headers: {
        ...(body ? { "content-type": "application/json" } : {}),
        ...(o ? { origin } : {}),
        ...(jar[id] ? { cookie: jar[id] } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      redirect: "manual",
    })
    const sc = res.headers.get("set-cookie")
    if (sc) jar[id] = sc.split(";")[0].endsWith("=") ? "" : sc.split(";")[0]
    return { status: res.status, headers: res.headers, data: await res.json().catch(() => null) }
  }
const A = client("a"),
  B = client("b"),
  anon = client("anon")
const login = async (c, email) => {
  const r = await c("POST", "/auth/request", { email })
  const v = await c("POST", "/auth/verify", { email, code: r.data.devCode, request: r.data.request })
  return { r, v }
}

// A server started with Turnstile's test keys gets only the bot check tests:
//   --var TURNSTILE_SITEKEY:1x00000000000000000000AA --var TURNSTILE_SECRET:1x0000000000000000000000000000000AA
// (TURNSTILE_SECRET 2x0000000000000000000000000000000AA always refuses.) It needs the network.
let r = await anon("GET", "/auth/config")
if (r.data?.turnstile) {
  const email = "bot@example.com"
  r = await anon("POST", "/auth/request", { email })
  check("a code request without a token is refused", r.status === 403, String(r.status))
  r = await anon("POST", "/auth/request", { email, turnstile: "x".repeat(3000) })
  check("an oversized token is refused", r.status === 403, String(r.status))
  r = await anon("POST", "/auth/request", { email, turnstile: "XXXX.DUMMY.TOKEN.XXXX" })
  const expected = Number(process.env.EXPECT_STATUS ?? 200)
  check(`a code request with a token answers ${expected}`, r.status === expected, String(r.status))
  const n = sql(`SELECT COUNT(*) AS n FROM login_codes WHERE email = '${email}'`)[0].n
  check("only a passed check issues a code", n === (expected === 200 ? 1 : 0), String(n))
  console.log(`${ran - failed}/${ran} passed (bot check)`)
  process.exit(failed ? 1 : 0)
}
check("no bot check without keys", r.status === 200 && r.data.turnstile === null)

r = await anon("GET", "/api/state")
check("anonymous state is 401", r.status === 401, JSON.stringify(r.data))
r = await anon("POST", "/auth/request", { email: "not-an-email" })
check("bad email rejected", r.status === 400)
r = await anon("POST", "/auth/verify", { email: "x@example.com", code: "123456" })
check("verify with no code issued fails", r.status === 400)

const a = await login(A, "Alice@Example.com")
check(
  "sign in A",
  a.v.status === 200 && a.v.data.email === "alice@example.com",
  JSON.stringify(a.v),
)
const ck = a.v.headers.get("set-cookie") || ""
check(
  "cookie is HttpOnly Secure SameSite",
  /HttpOnly/.test(ck) && /Secure/.test(ck) && /SameSite=Lax/.test(ck) && ck.startsWith("__Host-"),
  ck,
)
const req2 = await anon("POST", "/auth/request", { email: "carol@example.com" })
await anon("POST", "/auth/verify", { email: "carol@example.com", code: req2.data.devCode, request: req2.data.request })
r = await anon("POST", "/auth/verify", { email: "carol@example.com", code: req2.data.devCode, request: req2.data.request })
check("a code works once", r.status === 400)
const bad = await anon("POST", "/auth/request", { email: "dave@example.com" })
const wrong = bad.data.devCode === "000000" ? "111111" : "000000"
for (let i = 0; i < 5; i++)
  await anon("POST", "/auth/verify", { email: "dave@example.com", code: wrong, request: bad.data.request })
r = await anon("POST", "/auth/verify", {
  email: "dave@example.com",
  code: bad.data.devCode,
  request: bad.data.request,
})
check("5 wrong tries lock the code", r.status === 400)

r = await A("PUT", "/api/read", { slug: "foundations/the-state", value: true })
check("A marks read", r.status === 200)
await A("PUT", "/api/favorite", { slug: "foundations/the-state", value: true })
r = await A("POST", "/api/annotations", {
  slug: "foundations/the-state",
  quote: "Sovereignty",
  prefix: "",
  suffix: "",
  note: "mine",
  color: "green",
})
const id = r.data?.id
check("A creates annotation", r.status === 201 && id)
r = await A("GET", "/api/state")
check(
  "A state read back",
  r.data.read.includes("foundations/the-state") &&
    r.data.favorites.includes("foundations/the-state") &&
    r.data.email === "alice@example.com",
  JSON.stringify(r.data),
)

await login(B, "bob@example.com")
r = await B("GET", "/api/state")
check(
  "B sees none of A's state",
  r.data.read.length === 0 && r.data.favorites.length === 0,
  JSON.stringify(r.data),
)
r = await B("GET", "/api/annotations?slug=foundations/the-state")
check("B sees none of A's annotations", r.data.annotations.length === 0)
r = await B("PATCH", `/api/annotations/${id}`, { note: "hijack" })
check("B cannot edit A's annotation", r.status === 404)
r = await B("DELETE", `/api/annotations/${id}`)
check("B cannot delete A's annotation", r.status === 404)
r = await A("GET", "/api/annotations?slug=foundations/the-state")
check("A's annotation untouched", r.data.annotations[0]?.note === "mine")

r = await A("PUT", "/api/read", { slug: "x", value: true }, false)
check("write without Origin refused", r.status === 403)
r = await A("PUT", "/api/read", { slug: "../x", value: true })
check("bad slug rejected", r.status === 400)
r = await A("GET", "/api/export")
check(
  "export has A's data only",
  r.data.annotations.length === 1 &&
    r.data.read.length === 1 &&
    r.data.email === "alice@example.com",
)

r = await A("POST", "/auth/logout", {})
r = await A("GET", "/api/state")
check("after logout A is 401", r.status === 401)
await login(A, "alice@example.com")
r = await A("GET", "/api/state")
check("A's data survives a new sign-in", r.data.read.length === 1)
r = await A("DELETE", "/api/account")
check("delete account", r.status === 200)
await login(A, "alice@example.com")
r = await A("GET", "/api/state")
check("deleted data is gone", r.data.read.length === 0 && r.data.favorites.length === 0)

for (let i = 0; i < 6; i++) r = await anon("POST", "/auth/request", { email: "spam@example.com" })
check("rate limit per address", r.status === 429, String(r.status))

// ---- limits and abuse ----
const post = (path, body, headers = {}) =>
  fetch(base + path, {
    method: "POST",
    headers: { "content-type": "application/json", origin, ...headers },
    body: JSON.stringify(body),
  })
const ask = (email, ip) => post("/auth/request", { email }, { "cf-connecting-ip": ip })
const count = (list, status) => list.filter((x) => x.status === status).length

r = await anon("GET", "/api/state")
check(
  "API answers carry nosniff and a CSP",
  r.headers.get("x-content-type-options") === "nosniff" &&
    /frame-ancestors 'none'/.test(r.headers.get("content-security-policy") || ""),
)

// Rows in the database, not answers: a dropped answer must not hide an issued code.
let many = []
for (let k = 0; k < 4; k++)
  many.push(
    ...(await Promise.all(
      Array.from({ length: 30 }, () => ask(`burst${k}@example.com`, `198.51.100.${10 + k}`)),
    )),
  )
let rows = sql(
  "SELECT email, COUNT(*) AS n FROM login_codes WHERE email LIKE 'burst%' GROUP BY email",
)
check(
  "parallel requests cannot pass the per-address limit",
  rows.length === 4 && rows.every((x) => x.n === 5),
  JSON.stringify(rows),
)

// Four rounds of 100: with 20 guesses the unfixed race did not always show on a local server.
for (let k = 0; k < 4; k++) {
  const { request } = await (await ask(`guess${k}@example.com`, "198.51.100.2")).json()
  await Promise.all(
    Array.from({ length: 100 }, (_, i) =>
      post("/auth/verify", {
        email: `guess${k}@example.com`,
        code: String(i).padStart(6, "0"),
        request,
      }),
    ),
  )
}
rows = sql("SELECT attempts FROM login_codes WHERE email LIKE 'guess%'")
check(
  "parallel guesses cannot pass the attempt limit",
  rows.length === 4 && rows.every((x) => x.attempts === 5),
  JSON.stringify(rows),
)

const older = await (await ask("older@example.com", "198.51.100.3")).json()
await new Promise((done) => setTimeout(done, 5))
const newer = await (await ask("older@example.com", "198.51.100.3")).json()
r = await post("/auth/verify", {
  email: "older@example.com",
  code: newer.devCode,
  request: newer.request,
})
const revived = await post("/auth/verify", {
  email: "older@example.com",
  code: older.devCode,
  request: older.request,
})
check(
  "using a code does not revive an older one",
  r.status === 200 && (revived.status === 400 || older.devCode === newer.devCode),
  `${r.status} ${revived.status}`,
)

const typed = {}
for (const [name, zero] of [
  ["Persian", 0x6f0],
  ["Arabic-Indic", 0x660],
  ["Latin", 0x30],
]) {
  const email = `digits-${name.toLowerCase()}@example.com`
  const { devCode, request } = await (await ask(email, "198.51.100.8")).json()
  const own = [...devCode].map((d) => String.fromCharCode(zero + Number(d))).join("")
  typed[name] = (
    await post("/auth/verify", {
      email,
      code: ` \u200f${own.slice(0, 3)} ${own.slice(3)} `,
      request,
    })
  ).status
}
check(
  "a code in Persian or Arabic digits, with stray spaces, is accepted",
  Object.values(typed).every((x) => x === 200),
  JSON.stringify(typed),
)
r = await post("/auth/verify", { email: "digits-latin@example.com", code: "12a456" })
check("a code with a letter is still refused", r.status === 400, String(r.status))

// What a stranger who knows a reader's address must not be able to do.
const mine = await (await ask("victim@example.com", "198.51.100.20")).json()
await new Promise((done) => setTimeout(done, 5))
for (let i = 0; i < 4; i++) await ask("victim@example.com", "198.51.100.21")
const miss = mine.devCode === "000000" ? "111111" : "000000"
for (let i = 0; i < 6; i++) {
  await post("/auth/verify", { email: "victim@example.com", code: miss })
  await post("/auth/verify", { email: "victim@example.com", code: miss, request: "guess" })
}
r = await post("/auth/verify", {
  email: "victim@example.com",
  code: mine.devCode,
  request: mine.request,
})
check("a stranger cannot spoil a reader's code", r.status === 200, String(r.status))
for (let i = 0; i < 6; i++) await ask("target@example.com", "198.51.100.22")
r = await ask("target@example.com", "198.51.100.23")
check("one sender cannot use up a reader's codes", r.status === 200, String(r.status))

// Rows as old as the daily limits count, carrying the sender hash of a real request.
const past = (email, ipFrom, tag, n) =>
  sql(
    `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${n}) INSERT INTO login_codes (id, email, code_hash, ip, expires_at, created_at) SELECT '${tag}-' || i, '${email}', 'x', (SELECT ip FROM login_codes WHERE email = '${ipFrom}' LIMIT 1), '', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-3 hours') FROM n`,
  )
await ask("daily@example.com", "198.51.100.4")
past("daily@example.com", "daily@example.com", "day", 9)
r = await ask("daily@example.com", "198.51.100.4")
check("daily limit per address from one sender", r.status === 429, String(r.status))
past("daily@example.com", "daily@example.com", "more", 20)
r = await ask("daily@example.com", "198.51.100.24")
check("daily limit per address from all senders", r.status === 429, String(r.status))
await ask("sender@example.com", "198.51.100.25")
past("sender-old@example.com", "sender@example.com", "ip", 39)
r = await ask("sender-new@example.com", "198.51.100.25")
check("daily limit per sender", r.status === 429, String(r.status))

many = []
for (let i = 0; i < 21; i++)
  many.push(await ask(`six${i}@example.com`, `2001:db8:1:2::${(i + 1).toString(16)}`))
check(
  "one IPv6 /64 shares one limit",
  count(many, 200) === 20 && many[20].status === 429,
  `${count(many, 200)} codes issued`,
)
r = await ask("six-other@example.com", "2001:db8:1:3::1")
check("another /64 is not limited by it", r.status === 200, String(r.status))
rows = sql(
  "SELECT COUNT(*) AS total, SUM(ip LIKE '%.%' OR ip LIKE '%:%') AS plain FROM login_codes",
)
check(
  "no plain IP address is stored",
  rows[0].total > 0 && rows[0].plain === 0,
  JSON.stringify(rows),
)

for (let i = 0; i < 21; i++) {
  const c = await (await ask(`used${i}@example.com`, "198.51.100.5")).json()
  if (c.devCode) await post("/auth/verify", {
      email: `used${i}@example.com`,
      code: c.devCode,
      request: c.request,
    })
  else r = c
}
rows = sql("SELECT COUNT(*) AS n FROM users WHERE email LIKE 'used%'")
check(
  "a used code still counts towards the limit per IP",
  rows[0].n === 20,
  `${rows[0].n} sign-ins`,
)

sql(
  "INSERT INTO login_codes (id, email, code_hash, expires_at, created_at) VALUES ('stale', 'stale@example.com', 'x', '2020-01-01T00:00:00.000Z', '2020-01-01T00:00:00.000Z'); INSERT INTO sessions (token_hash, user_id, expires_at, created_at) SELECT 'stale', id, '2020-01-01T00:00:00.000Z', '2020-01-01T00:00:00.000Z' FROM users WHERE email = 'bob@example.com'",
)
const seeded = sql(
  "SELECT (SELECT COUNT(*) FROM login_codes WHERE id = 'stale') + (SELECT COUNT(*) FROM sessions WHERE token_hash = 'stale') AS n",
)[0].n
await ask("sweep@example.com", "198.51.100.6")
rows = sql(
  "SELECT (SELECT COUNT(*) FROM login_codes WHERE id = 'stale') + (SELECT COUNT(*) FROM sessions WHERE token_hash = 'stale') AS n, (SELECT COUNT(*) FROM login_codes) AS fresh",
)
check(
  "expired codes and sessions are deleted, fresh ones kept",
  seeded === 2 && rows[0].n === 0 && rows[0].fresh > 0,
  JSON.stringify({ seeded, ...rows[0] }),
)

r = await fetch(base + "/auth/request", {
  method: "POST",
  headers: { "content-type": "application/json", origin },
  body: JSON.stringify({ email: "big@example.com", pad: "x".repeat(200_000) }),
})
check("oversized body refused", r.status === 413, String(r.status))

const elsewhere = await new Promise((done, fail) => {
  const u = new URL(base)
  const q = httpRequest(
    {
      hostname: u.hostname,
      port: u.port,
      path: "/auth/request",
      method: "POST",
      headers: {
        host: "shahrvand.app",
        origin: "http://shahrvand.app",
        "content-type": "application/json",
        "cf-connecting-ip": "198.51.100.7",
      },
    },
    (res) => {
      let t = ""
      res.on("data", (d) => {
        t += d
      })
      res.on("end", () => done({ status: res.statusCode, text: t }))
    },
  )
  q.on("error", fail)
  q.end(JSON.stringify({ email: "host@example.com" }))
})
// 503: past every other check, and this server has no mail binding.
check(
  "the code is never in the answer on a public host",
  elsewhere.status === 503 && !/devCode/.test(elsewhere.text),
  JSON.stringify(elsewhere),
)

// Bob, still signed in, fills his account.
const bob = "(SELECT id FROM users WHERE email = 'bob@example.com')"
const upTo = (n) => `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${n})`
sql(
  `INSERT INTO read_topics (user_id, slug, read_at) ${upTo(1000)} SELECT ${bob}, 'fill/' || i, '' FROM n`,
)
r = await B("PUT", "/api/read", { slug: "one/more", value: true })
check("read marks per reader are limited", r.status === 409, String(r.status))
r = await B("PUT", "/api/read", { slug: "fill/1", value: true })
check("a full reader can still repeat a mark", r.status === 200, String(r.status))
const own = await B("POST", "/api/annotations", { slug: "fill/x", quote: "q", note: "short" })
sql(
  `INSERT INTO annotations (id, user_id, slug, quote, created_at, updated_at) ${upTo(1999)} SELECT 'fill-' || i, ${bob}, 'fill/x', 'q', '', '' FROM n`,
)
r = await B("POST", "/api/annotations", { slug: "fill/x", quote: "q" })
check(
  "number of annotations per reader is limited",
  own.status === 201 && r.status === 409,
  `${own.status} ${r.status}`,
)
sql("DELETE FROM annotations WHERE id LIKE 'fill-%'")
// A NUL first: LENGTH() on text would count these rows as empty.
sql(
  `INSERT INTO annotations (id, user_id, slug, quote, note, created_at, updated_at) ${upTo(50)} SELECT 'fill-' || i, ${bob}, 'fill/x', 'q', char(0) || printf('%.*c', 100000, 'x'), '', '' FROM n`,
)
r = await B("POST", "/api/annotations", { slug: "fill/x", quote: "q", note: "n".repeat(9000) })
check("size of annotations per reader is limited", r.status === 409, String(r.status))
r = await B("PATCH", `/api/annotations/${own.data.id}`, { note: "n".repeat(9000) })
check("editing cannot pass the size limit", r.status === 409, String(r.status))
r = await B("PATCH", `/api/annotations/${own.data.id}`, { note: "s" })
check("a full reader can still shorten a note", r.status === 200, String(r.status))

if (!ran) process.exit(2)
// Last, because it fills the day's allowance for everybody.
sql(
  `WITH RECURSIVE s(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM s WHERE i < 200)
   INSERT INTO login_codes (id, email, code_hash, ip, expires_at, created_at)
   SELECT 'cap' || i, 'cap' || i || '@example.com', 'x', '', '', strftime('%Y-%m-%dT%H:%M:%fZ', 'now') FROM s`,
)
r = await ask("fresh@example.com", "192.0.2.200")
check("daily cap across all addresses", r.status === 429, String(r.status))

console.log(`${ran - failed}/${ran} passed`)
process.exit(failed ? 1 : 0)
