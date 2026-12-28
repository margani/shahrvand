// Reader accounts: email one-time code -> session cookie. Pages are static assets; only /api/* and
// /auth/* run this Worker. Every personal row is scoped by user_id taken from the session, never from
// the request, so one reader can never name another reader's data.
type Env = {
  DB: D1Database
  ASSETS: Fetcher
  EMAIL?: {
    send(m: {
      to: string
      from: string | { email: string; name?: string }
      subject: string
      text: string
    }): Promise<unknown>
  }
  MAIL_FROM: string
  // Secret that keys the code hash. Without it sign-in refuses to run rather than weakening itself.
  CODE_KEY?: string
  // The bot check on code requests. On only when both are set, so that a half-configured server
  // still lets people sign in. The site key is public, the secret is not.
  TURNSTILE_SITEKEY?: string
  TURNSTILE_SECRET?: string
  // Local tests only: return the code in the response instead of emailing it. Never set in production.
  DEV_RETURN_CODE?: string
}

const COLORS = new Set(["yellow", "green", "blue", "pink"])
const SLUG = /^[a-z0-9][a-z0-9\-_/.%]{0,199}$/
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,255}$/
const MAX_QUOTE = 2000,
  MAX_CONTEXT = 200,
  MAX_NOTE = 10000
const CODE_TTL_MS = 10 * 60 * 1000
const SESSION_TTL_MS = 60 * 24 * 3600 * 1000
const MAX_ATTEMPTS = 5
// Counted per address and sender: counted per address alone, anybody who knew a reader's address
// could use these up and lock the reader out.
const PER_EMAIL_PER_HOUR = 5
const PER_EMAIL_PER_DAY = 10
// Per address across all senders. Every code allows MAX_ATTEMPTS guesses, so this bounds guessing at
// one address and the mail it can be sent.
const PER_EMAIL_PER_DAY_ALL = 30
const PER_IP_PER_HOUR = 20
const PER_IP_PER_DAY = 40
// Across everybody. The limits above are per address and per sender, so many of each could send mail
// without end; this bounds what a bad day can cost and what it does to the sending domain.
const PER_DAY_TOTAL = 200
// Request rows hold an address, so they go as soon as no limit needs them.
const CODE_KEEP_MS = 24 * 3600 * 1000
// Per reader. Without these one account could fill the database for everybody.
const MAX_MARKS = 1000
const MAX_ANNOTATIONS = 2000
const MAX_ANNOTATION_BYTES = 5_000_000
// The largest valid note, fully escaped as \uXXXX, is about 75 KB.
const MAX_BODY_BYTES = 128 * 1024
const COOKIE = "__Host-shahrvand"

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"])

class BadRequest extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message)
  }
}

const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), {
    status,
    // public/_headers covers static files only, so the API states its own.
    headers: {
      "content-type": "application/json",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
      "referrer-policy": "no-referrer",
      ...headers,
    },
  })

const hex = (b: ArrayBuffer) =>
  [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("")
const sha256 = async (s: string) =>
  hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))
// Plain text takes the message's left-to-right direction, which put the full stop on the wrong
// side of the Persian lines in Gmail. The HTML part states the direction; U+200F helps text readers.
function signInMail(code: string) {
  const en = [
    `Your Shahrvand sign-in code is ${code}`,
    "It works once and expires in 10 minutes. If you did not ask for it, ignore this message.",
  ]
  const fa = [`کد ورود شما به شهروند: ${code}`, "این کد یک‌بار مصرف است و تا ۱۰ دقیقه اعتبار دارد."]
  const block = (dir: string, lang: string, lines: string[]) =>
    `<div dir="${dir}" lang="${lang}">${lines.map((l) => `<p>${l}</p>`).join("")}</div>`
  return {
    text: `${en.join("\n\n")}\n\n${fa.map((l) => `\u200F${l}`).join("\n")}`,
    html: block("ltr", "en", en) + block("rtl", "fa", fa),
  }
}

async function hmac(key: string, s: string) {
  const k = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(key),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  )
  return hex(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(s)))
}
// One IPv6 customer holds at least a /64, so counting whole addresses would limit nobody.
function ipBucket(ip: string) {
  if (!ip.includes(":")) return ip
  const [head, tail] = ip.split("::")
  const groups = head ? head.split(":") : []
  if (tail !== undefined) {
    const end = tail ? tail.split(":") : []
    while (groups.length + end.length < 8) groups.push("0")
    groups.push(...end)
  }
  return groups
    .slice(0, 4)
    .map((g) => parseInt(g, 16).toString(16))
    .join(":")
}
function equal(a: string, b: string) {
  if (a.length !== b.length) return false
  let d = 0
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return d === 0
}
// Rejection sampling keeps the six digits uniform (a plain modulo would favour low numbers).
function newCode() {
  const buf = new Uint32Array(1)
  const limit = 4294967296 - (4294967296 % 1000000)
  do {
    crypto.getRandomValues(buf)
  } while (buf[0] >= limit)
  return String(buf[0] % 1000000).padStart(6, "0")
}
// A Persian or Arabic keyboard types its own digits, and a code pasted from the mail can bring spaces
// or invisible direction marks with it.
const plainDigits = (s: string) =>
  s
    .replace(/[\s\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g, "")
    .replace(/[\u06F0-\u06F9\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) & 15))
const newToken = () => hex(crypto.getRandomValues(new Uint8Array(32)).buffer)

function slugOf(v: unknown): string {
  if (typeof v !== "string" || !SLUG.test(v)) throw new BadRequest("Bad slug")
  return v
}
function text(v: unknown, field: string, max: number, required = false): string {
  if (v === undefined && !required) return ""
  if (typeof v !== "string" || v.length > max || (required && v.length === 0))
    throw new BadRequest(`Bad ${field}`)
  return v
}
async function body(request: Request): Promise<Record<string, unknown>> {
  if (!(request.headers.get("content-type") ?? "").startsWith("application/json"))
    throw new BadRequest("JSON body required")
  // Counted while reading: content-length may be missing.
  const decoder = new TextDecoder()
  let raw = "",
    size = 0
  if (request.body) {
    for await (const chunk of request.body as unknown as AsyncIterable<Uint8Array>) {
      size += chunk.byteLength
      if (size > MAX_BODY_BYTES) throw new BadRequest("Body too large", 413)
      raw += decoder.decode(chunk, { stream: true })
    }
  }
  let data: unknown = null
  try {
    data = JSON.parse(raw + decoder.decode())
  } catch {
    // Reported as a bad body below.
  }
  if (typeof data !== "object" || data === null || Array.isArray(data))
    throw new BadRequest("Bad body")
  return data as Record<string, unknown>
}

function cookieOf(request: Request, name: string) {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const [k, ...v] = part.trim().split("=")
    if (k === name) return v.join("=")
  }
  return null
}
const setCookie = (token: string, maxAge: number) =>
  `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`

async function userOf(request: Request, env: Env): Promise<{ id: string; email: string } | null> {
  const token = cookieOf(request, COOKIE)
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return null
  return env.DB.prepare(
    "SELECT u.id, u.email FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?",
  )
    .bind(await sha256(token), new Date().toISOString())
    .first<{ id: string; email: string }>()
}

async function startSession(env: Env, userId: string) {
  const token = newToken()
  const now = Date.now()
  await env.DB.prepare(
    "INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)",
  )
    .bind(
      await sha256(token),
      userId,
      new Date(now + SESSION_TTL_MS).toISOString(),
      new Date(now).toISOString(),
    )
    .run()
  return token
}

const botCheckOn = (env: Env) => Boolean(env.TURNSTILE_SITEKEY && env.TURNSTILE_SECRET)

async function passedBotCheck(env: Env, token: unknown, ip: string) {
  if (typeof token !== "string" || token.length === 0 || token.length > 2048) return false
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ secret: env.TURNSTILE_SECRET, response: token, remoteip: ip }),
      signal: AbortSignal.timeout(5000),
    })
    const out = (await res.json()) as { success?: unknown; "error-codes"?: unknown }
    // A wrong secret refuses everybody and looks like a bot from outside; the codes tell them apart.
    if (out.success !== true) console.warn("bot check refused", String(out["error-codes"]))
    return out.success === true
  } catch (e) {
    // Closed on failure: an unreachable check must not switch the protection off.
    console.error("bot check failed", e instanceof Error ? e.message : e)
    return false
  }
}

// Also run daily by the cron trigger: with cleanup only on sign-in requests, addresses stayed
// stored for as long as nobody else asked for a code.
async function sweep(env: Env) {
  const now = Date.now()
  await env.DB.batch([
    env.DB.prepare("DELETE FROM login_codes WHERE created_at < ?").bind(
      new Date(now - CODE_KEEP_MS).toISOString(),
    ),
    env.DB.prepare("DELETE FROM sessions WHERE expires_at < ?").bind(new Date(now).toISOString()),
  ])
}

async function authRoute(request: Request, env: Env, url: URL): Promise<Response> {
  const now = new Date()
  const iso = now.toISOString()
  if (request.method === "GET" && url.pathname === "/auth/config")
    return json({ turnstile: botCheckOn(env) ? env.TURNSTILE_SITEKEY : null })
  if (request.method !== "POST") return json({ error: "Not found" }, 404)

  if (url.pathname === "/auth/request") {
    if (!env.CODE_KEY)
      return json({ error: "Sign-in is not configured on this server (CODE_KEY missing)." }, 503)
    const b = await body(request)
    const email = text(b.email, "email", 320, true).trim().toLowerCase()
    if (!EMAIL.test(email)) throw new BadRequest("Bad email")
    const address = request.headers.get("cf-connecting-ip") ?? ""
    if (botCheckOn(env) && !(await passedBotCheck(env, b.turnstile, address)))
      return json({ error: "The bot check failed. Try again." }, 403)
    // Keyed hash: enough to count requests, and no reader's IP address is stored.
    const ip = address && (await hmac(env.CODE_KEY, `ip:${ipBucket(address)}`))
    const ago = (ms: number) => new Date(now.getTime() - ms).toISOString()
    const code = newCode()
    const id = crypto.randomUUID()
    // Counting and inserting are one statement, or parallel requests all pass the count.
    const added = await env.DB.prepare(
      `INSERT INTO login_codes (id, email, code_hash, ip, expires_at, created_at)
       SELECT ?1, ?2, ?3, ?4, ?5, ?6
       WHERE (SELECT COUNT(*) FROM login_codes WHERE email = ?2 AND ip = ?4 AND created_at > ?7) < ${PER_EMAIL_PER_HOUR}
         AND (SELECT COUNT(*) FROM login_codes WHERE email = ?2 AND ip = ?4 AND created_at > ?8) < ${PER_EMAIL_PER_DAY}
         AND (SELECT COUNT(*) FROM login_codes WHERE email = ?2 AND created_at > ?8) < ${PER_EMAIL_PER_DAY_ALL}
         AND (?4 = '' OR (SELECT COUNT(*) FROM login_codes WHERE ip = ?4 AND created_at > ?7) < ${PER_IP_PER_HOUR})
         AND (?4 = '' OR (SELECT COUNT(*) FROM login_codes WHERE ip = ?4 AND created_at > ?8) < ${PER_IP_PER_DAY})
         AND (SELECT COUNT(*) FROM login_codes WHERE created_at > ?8) < ${PER_DAY_TOTAL}`,
    )
      .bind(
        id,
        email,
        await hmac(env.CODE_KEY, `${email}:${code}`),
        ip,
        new Date(now.getTime() + CODE_TTL_MS).toISOString(),
        iso,
        ago(3600_000),
        ago(24 * 3600_000),
      )
      .run()
    if (!added.meta.changes) {
      const all = await env.DB.prepare("SELECT COUNT(*) AS n FROM login_codes WHERE created_at > ?")
        .bind(ago(24 * 3600_000))
        .first<{ n: number }>()
      // Nobody can sign in while this holds, so it must show in the logs.
      if ((all?.n ?? 0) >= PER_DAY_TOTAL) console.error("daily sign-in code cap reached")
      return json({ error: "Too many codes requested. Try again later." }, 429)
    }
    await sweep(env)
    // Local hosts only: deploying wrangler.dev.jsonc by mistake must not hand out anyone's code.
    if (env.DEV_RETURN_CODE === "1" && LOCAL_HOSTS.has(url.hostname))
      return json({ sent: true, request: id, devCode: code })
    if (!env.EMAIL) return json({ error: "Email sending is not configured on this server." }, 503)
    try {
      await env.EMAIL.send({
        to: email,
        from: { email: env.MAIL_FROM, name: "Shahrvand" },
        subject: `${code} is your Shahrvand code`,
        ...signInMail(code),
      })
    } catch (e) {
      // A failed send does not use up the reader's own limit, but still counts against the sender's.
      await env.DB.prepare("UPDATE login_codes SET email = '' WHERE id = ?").bind(id).run()
      console.error("send failed", e instanceof Error ? e.message : e)
      return json(
        {
          error: `Could not send the email from ${env.MAIL_FROM}. Check that this sending domain is onboarded.`,
        },
        502,
      )
    }
    // Same answer whether or not the address already has an account.
    return json({ sent: true, request: id })
  }

  if (url.pathname === "/auth/verify") {
    if (!env.CODE_KEY)
      return json({ error: "Sign-in is not configured on this server (CODE_KEY missing)." }, 503)
    const b = await body(request)
    const email = text(b.email, "email", 320, true).trim().toLowerCase()
    const code = plainDigits(text(b.code, "code", 64, true))
    if (!EMAIL.test(email)) throw new BadRequest("Bad email")
    if (!/^\d{6}$/.test(code)) throw new BadRequest("Bad code")
    // Names the code being tried, and only whoever asked for it knows the name. Trying "the newest
    // code of this address" let a stranger burn a reader's code with five wrong guesses.
    const asked = text(b.request, "request", 64)
    // The attempt is taken before the code is compared, in one statement: reading the count first let
    // parallel guesses all see 0.
    const row = await env.DB.prepare(
      `UPDATE login_codes SET attempts = attempts + 1
       WHERE id = ?3 AND email = ?1 AND expires_at > ?2 AND attempts < ${MAX_ATTEMPTS}
       RETURNING id, code_hash`,
    )
      .bind(email, iso, asked)
      .first<{ id: string; code_hash: string }>()
    const bad = () => json({ error: "That code is wrong or expired." }, 400)
    if (!row || !equal(row.code_hash, await hmac(env.CODE_KEY, `${email}:${code}`))) return bad()
    // Single use: only the call that expires the code continues. The row stays so that it still
    // counts towards the request limits.
    const used = await env.DB.prepare(
      "UPDATE login_codes SET expires_at = '' WHERE id = ? AND expires_at <> ''",
    )
      .bind(row.id)
      .run()
    if (!used.meta.changes) return bad()
    // Signing in ends the address's other codes too.
    await env.DB.prepare("UPDATE login_codes SET expires_at = '' WHERE email = ?").bind(email).run()
    await env.DB.prepare("INSERT OR IGNORE INTO users (id, email, created_at) VALUES (?, ?, ?)")
      .bind(crypto.randomUUID(), email, iso)
      .run()
    const user = await env.DB.prepare("SELECT id FROM users WHERE email = ?")
      .bind(email)
      .first<{ id: string }>()
    if (!user) return json({ error: "Server error" }, 500)
    const token = await startSession(env, user.id)
    return json({ email }, 200, { "set-cookie": setCookie(token, SESSION_TTL_MS / 1000) })
  }

  if (url.pathname === "/auth/logout") {
    const token = cookieOf(request, COOKIE)
    if (token && /^[0-9a-f]{64}$/.test(token)) {
      await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?")
        .bind(await sha256(token))
        .run()
    }
    return json({ ok: true }, 200, { "set-cookie": setCookie("", 0) })
  }
  return json({ error: "Not found" }, 404)
}

async function route(
  request: Request,
  env: Env,
  url: URL,
  uid: string,
  email: string,
): Promise<Response> {
  const method = request.method
  const now = new Date().toISOString()

  if (method === "GET" && url.pathname === "/api/state") {
    const [read, favorites] = await Promise.all([
      env.DB.prepare("SELECT slug FROM read_topics WHERE user_id = ? ORDER BY read_at")
        .bind(uid)
        .all<{ slug: string }>(),
      env.DB.prepare("SELECT slug FROM favorites WHERE user_id = ? ORDER BY created_at")
        .bind(uid)
        .all<{ slug: string }>(),
    ])
    return json({
      email,
      read: read.results.map((r) => r.slug),
      favorites: favorites.results.map((r) => r.slug),
    })
  }
  if (method === "GET" && url.pathname === "/api/annotations") {
    const slug = slugOf(url.searchParams.get("slug"))
    const rows = await env.DB.prepare(
      "SELECT id, quote, prefix, suffix, note, color, created_at, updated_at FROM annotations WHERE user_id = ? AND slug = ? ORDER BY created_at",
    )
      .bind(uid, slug)
      .all()
    return json({ annotations: rows.results })
  }
  if (method === "GET" && url.pathname === "/api/all") {
    const rows = await env.DB.prepare(
      "SELECT id, slug, quote, note, color, created_at, updated_at FROM annotations WHERE user_id = ? ORDER BY created_at DESC LIMIT 2000",
    )
      .bind(uid)
      .all()
    return json({ annotations: rows.results })
  }
  // Everything the site holds about the reader, for them to keep.
  if (method === "GET" && url.pathname === "/api/export") {
    const [read, favs, ann] = await Promise.all([
      env.DB.prepare("SELECT slug, read_at FROM read_topics WHERE user_id = ?").bind(uid).all(),
      env.DB.prepare("SELECT slug, created_at FROM favorites WHERE user_id = ?").bind(uid).all(),
      env.DB.prepare(
        "SELECT slug, quote, prefix, suffix, note, color, created_at, updated_at FROM annotations WHERE user_id = ?",
      )
        .bind(uid)
        .all(),
    ])
    return json({ email, read: read.results, favorites: favs.results, annotations: ann.results })
  }
  if (method === "DELETE" && url.pathname === "/api/account") {
    // Foreign keys cascade to sessions and every personal table.
    await env.DB.batch([
      env.DB.prepare("DELETE FROM login_codes WHERE email = ?").bind(email),
      env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(uid),
      env.DB.prepare("DELETE FROM read_topics WHERE user_id = ?").bind(uid),
      env.DB.prepare("DELETE FROM favorites WHERE user_id = ?").bind(uid),
      env.DB.prepare("DELETE FROM annotations WHERE user_id = ?").bind(uid),
      env.DB.prepare("DELETE FROM users WHERE id = ?").bind(uid),
    ])
    return json({ ok: true }, 200, { "set-cookie": setCookie("", 0) })
  }

  const full = () => json({ error: "Your account is full. Delete something first." }, 409)
  // Bytes, not LENGTH(text): that stops at a NUL character, which would hide the rest of a note.
  const bytes = (col: string) => `LENGTH(CAST(${col} AS BLOB))`
  const stored = `SELECT COALESCE(SUM(${["quote", "prefix", "suffix", "note"].map(bytes).join(" + ")}), 0) FROM annotations`

  const flag = (table: "read_topics" | "favorites", col: "read_at" | "created_at") => async () => {
    const b = await body(request)
    const slug = slugOf(b.slug)
    if (typeof b.value !== "boolean") throw new BadRequest("Bad value")
    if (b.value) {
      const res = await env.DB.prepare(
        `INSERT OR REPLACE INTO ${table} (user_id, slug, ${col}) SELECT ?1, ?2, ?3
         WHERE (SELECT COUNT(*) FROM ${table} WHERE user_id = ?1 AND slug <> ?2) < ${MAX_MARKS}`,
      )
        .bind(uid, slug, now)
        .run()
      if (!res.meta.changes) return full()
    } else {
      await env.DB.prepare(`DELETE FROM ${table} WHERE user_id = ? AND slug = ?`)
        .bind(uid, slug)
        .run()
    }
    return json({ slug, value: b.value })
  }
  if (method === "PUT" && url.pathname === "/api/read") return flag("read_topics", "read_at")()
  if (method === "PUT" && url.pathname === "/api/favorite") return flag("favorites", "created_at")()

  if (method === "POST" && url.pathname === "/api/annotations") {
    const b = await body(request)
    const slug = slugOf(b.slug)
    const color = typeof b.color === "string" && COLORS.has(b.color) ? b.color : "yellow"
    const row = {
      id: crypto.randomUUID(),
      quote: text(b.quote, "quote", MAX_QUOTE, true),
      prefix: text(b.prefix, "prefix", MAX_CONTEXT),
      suffix: text(b.suffix, "suffix", MAX_CONTEXT),
      note: text(b.note, "note", MAX_NOTE),
      color,
    }
    const res = await env.DB.prepare(
      `INSERT INTO annotations (id, user_id, slug, quote, prefix, suffix, note, color, created_at, updated_at)
       SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?9
       WHERE (SELECT COUNT(*) FROM annotations WHERE user_id = ?2) < ${MAX_ANNOTATIONS}
         AND (${stored} WHERE user_id = ?2) + ${["?4", "?5", "?6", "?7"].map(bytes).join(" + ")} <= ${MAX_ANNOTATION_BYTES}`,
    )
      .bind(row.id, uid, slug, row.quote, row.prefix, row.suffix, row.note, row.color, now)
      .run()
    if (!res.meta.changes) return full()
    return json({ ...row, created_at: now, updated_at: now }, 201)
  }
  const one = /^\/api\/annotations\/([0-9a-f-]{36})$/.exec(url.pathname)
  if (one && method === "PATCH") {
    const b = await body(request)
    const note = text(b.note, "note", MAX_NOTE)
    const color = typeof b.color === "string" && COLORS.has(b.color) ? b.color : null
    // Shortening is always allowed, or a full account could not be brought back under the limit.
    const res = await env.DB.prepare(
      `UPDATE annotations SET note = ?1, color = COALESCE(?2, color), updated_at = ?3
       WHERE id = ?4 AND user_id = ?5
         AND (${bytes("?1")} <= ${bytes("note")}
           OR (${stored} WHERE user_id = ?5) - ${bytes("note")} + ${bytes("?1")} <= ${MAX_ANNOTATION_BYTES})`,
    )
      .bind(note, color, now, one[1], uid)
      .run()
    if (res.meta.changes) return json({ id: one[1], note, updated_at: now })
    const exists = await env.DB.prepare("SELECT 1 FROM annotations WHERE id = ? AND user_id = ?")
      .bind(one[1], uid)
      .first()
    return exists ? full() : json({ error: "Not found" }, 404)
  }
  if (one && method === "DELETE") {
    const res = await env.DB.prepare("DELETE FROM annotations WHERE id = ? AND user_id = ?")
      .bind(one[1], uid)
      .run()
    return res.meta.changes ? json({ id: one[1] }) : json({ error: "Not found" }, 404)
  }
  return json({ error: "Not found" }, 404)
}

export default {
  async scheduled(_: unknown, env: Env) {
    await sweep(env)
  },
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    // The address before shahrvand.app. sw.js is served as it is: a redirected worker script fails
    // to update, and readers with the offline copy would stay on the old site for good.
    if (url.hostname === "shahrvand.whosane.dev" && url.pathname !== "/sw.js") {
      return Response.redirect(`https://shahrvand.app${url.pathname}${url.search}`, 301)
    }
    const isAuth = url.pathname.startsWith("/auth/")
    if (!isAuth && !url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request)
    try {
      // The cookie is SameSite=Lax; this also stops a cross-site form or fetch from writing.
      if (request.method !== "GET" && request.headers.get("origin") !== url.origin) {
        return json({ error: "Cross-origin write refused" }, 403)
      }
      if (isAuth) return await authRoute(request, env, url)
      const user = await userOf(request, env)
      if (!user) return json({ error: "Sign in required" }, 401)
      return await route(request, env, url, user.id, user.email)
    } catch (e) {
      if (e instanceof BadRequest) return json({ error: e.message }, e.status)
      console.error("shahrvand api error", e instanceof Error ? e.stack : e)
      return json({ error: "Server error" }, 500)
    }
  },
}
