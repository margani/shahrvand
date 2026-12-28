// Reader accounts: sign in with an emailed one-time code (/auth/*), then read marks, favorites,
// highlights and notes are kept per reader through /api/* (D1). A visitor who is not signed in keeps
// read marks in this browser only (localStorage), so the path's progress works without an account;
// a build with no Worker (a local static server) behaves the same.
// Annotations are anchored by quote + surrounding text rather than offsets so they survive edits.
(function () {
  var state = null // { read:Set, favorites:Set, email }
  // Interface strings in both languages; the site language is <html lang>, set by lang.js.
  var FA = {
    "Reader mode (full screen, no distractions)": "حالت مطالعه (تمام‌صفحه، بدون حواس‌پرتی)",
    "Read (click to unmark)": "خوانده شد (برای برداشتن علامت کلیک کنید)",
    "Mark as read": "علامت «خوانده شد»",
    "Favorite (click to remove)": "مورد علاقه (برای برداشتن کلیک کنید)",
    "Add to favorites": "افزودن به موردعلاقه‌ها",
    "Could not save. Are you signed in?": "ذخیره نشد. آیا وارد شده‌اید؟",
    Favorites: "موردعلاقه‌ها",
    Highlight: "هایلایت", Note: "یادداشت", Save: "ذخیره", Delete: "حذف", Close: "بستن",
    "Could not delete": "حذف نشد", "Could not save": "ذخیره نشد",
    "Notes and highlights": "یادداشت‌ها و هایلایت‌ها",
    All: "همه", Notes: "یادداشت‌ها", Highlights: "هایلایت‌ها", "Loading…": "در حال بارگذاری…",
    "Nothing yet. Select text in a topic to highlight it or add a note.": "هنوز چیزی نیست. در یک مطلب متنی را انتخاب کنید تا هایلایت یا یادداشت اضافه شود.",
    "Nothing here yet.": "اینجا هنوز چیزی نیست.", "Could not load.": "بارگذاری نشد.",
    "Sign in": "ورود", "Sign out": "خروج",
    "Export my data": "دریافت داده‌های من", "Delete my account": "حذف حساب من",
    "Delete your account and everything saved with it? This cannot be undone.": "حساب و همهٔ چیزهایی که با آن ذخیره شده حذف شود؟ این کار برگشت‌پذیر نیست.",
    "Sign in to keep your reading progress, favorites, highlights and notes.": "برای نگه‌داشتن پیشرفت مطالعه، موردعلاقه‌ها، هایلایت‌ها و یادداشت‌هایتان وارد شوید.",
    "We only store your email address. No password: we send a six-digit code.": "فقط نشانی ایمیل شما ذخیره می‌شود. رمز عبور لازم نیست: یک کد شش‌رقمی می‌فرستیم.",
    Email: "ایمیل", "Send code": "ارسال کد", Code: "کد", "Check code": "بررسی کد",
    "We sent a code to": "کدی فرستادیم به", "Use another email": "ایمیل دیگر",
    "Something went wrong. Try again.": "مشکلی پیش آمد. دوباره تلاش کنید.",
    "Too many codes requested. Try again later.": "درخواست کد بیش از حد شد. بعداً دوباره تلاش کنید.",
    "That code is wrong or expired.": "کد نادرست است یا مهلتش گذشته.",
    "The bot check failed. Try again.": "بررسی ربات نبودن ناموفق بود. دوباره تلاش کنید.",
    "Could not load the bot check. Check your connection.": "بررسی ربات نبودن بارگذاری نشد. اتصال اینترنت را بررسی کنید.",
    "Cloudflare Turnstile checks that you are not a bot.": "کلادفلر ترن‌استایل بررسی می‌کند که ربات نباشید.",
    "Bad email": "نشانی ایمیل درست نیست.", "Bad code": "کد باید شش رقم باشد.",
    Yellow: "زرد", Green: "سبز", Blue: "آبی", Pink: "صورتی",
    "Highlight colour": "رنگ هایلایت", "Edit highlight": "ویرایش هایلایت", "Highlight the selected text": "هایلایت متن انتخاب‌شده",
  }
  // The page itself stays dir="ltr" in Persian, so a box in <body> must ask for its own direction:
  // without it a Persian sentence had its full stop on the wrong side.
  function uiBox(tag, cls) {
    var e = document.createElement(tag); e.className = cls + " ps-ui"
    e.dir = document.documentElement.lang === "fa" ? "rtl" : "ltr"
    return e
  }
  function T(k) { return document.documentElement.lang === "fa" && FA[k] ? FA[k] : k }
  var colors = ["yellow", "green", "blue", "pink"]
  var COLOR_NAMES = { yellow: "Yellow", green: "Green", blue: "Blue", pink: "Pink" }
  var CTX = 40
  // Icon-only buttons; the accessible name and tooltip are set in paintBar. Static markup, no user text.
  var ICON_READ = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.7 2.7L16 9.5"/></svg>'
  var ICON_STAR = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.2 6.4 20.2l1.1-6.2L3 9.6l6.2-.9z"/></svg>'

  function el(t, c, x) { var e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e }
  function api(method, path, body) {
    return fetch(path, {
      method: method,
      credentials: "same-origin",
      headers: body ? { "content-type": "application/json" } : {},
      body: body ? JSON.stringify(body) : undefined,
    }).then(function (r) {
      if (!r.ok) throw new Error(method + " " + path + " " + r.status)
      return r.json()
    })
  }
  // slug -> title. The small list, not the search index: that one is several megabytes.
  function titles() { return typeof sitePages === "function" ? sitePages() : Promise.resolve({}) }
  function slug() { return document.body.dataset.slug }
  // Read and Favorite belong to the topic, not to a language: name.fa is the Persian twin of name.
  // Highlights and notes stay per page, because the quoted text differs between the languages.
  function topic(s) { return s.replace(/\.fa$/, "") }

  // ---- read marks and favorites on every internal link ----
  function decorate() {
    if (!state) return
    // Explorer file links carry no data-slug, only an href like /kubernetes/containers.
    document.querySelectorAll("a[data-slug]").forEach(function (a) {
      var s = topic(a.getAttribute("data-slug"))
      a.classList.toggle("ps-read", state.read.has(s))
      a.classList.toggle("ps-fav", state.favorites.has(s))
    })
  }
  var pending = null
  new MutationObserver(function () {
    if (pending) return
    pending = setTimeout(function () { pending = null; decorate() }, 60)
  }).observe(document.body, { childList: true, subtree: true })

  // ---- progress along the learning path (components/roadmap.tsx) ----
  var LOCAL = "shahrvand.read"
  function localRead() {
    try { return new Set(JSON.parse(localStorage.getItem(LOCAL) || "[]")) } catch (e) { return new Set() }
  }
  function readSet() { return state ? state.read : localRead() }
  // Marks made before signing in move to the account; without this the path went back to 0 on sign-in.
  // Each one leaves the browser only once the account has it.
  function adoptLocalRead() {
    var left = localRead()
    Array.from(left).forEach(function (s) {
      api("PUT", "/api/read", { slug: s, value: true }).then(function () {
        state.read.add(s); left.delete(s)
        if (left.size) localStorage.setItem(LOCAL, JSON.stringify(Array.from(left)))
        else localStorage.removeItem(LOCAL)
        paintProgress(); paintBar(); decorate()
      }).catch(function () {})
    })
  }
  function setRead(s, value) {
    var set = readSet()
    if (set.has(s) === value) return
    if (value) set.add(s); else set.delete(s)
    if (!state) {
      try { localStorage.setItem(LOCAL, JSON.stringify(Array.from(set))) } catch (e) {}
      paintProgress(); paintBar()
      return
    }
    paintProgress(); paintBar(); decorate()
    api("PUT", "/api/read", { slug: s, value: value }).catch(function () {
      if (value) set.delete(s); else set.add(s)
      paintProgress(); paintBar(); decorate()
    })
  }
  function paintProgress() {
    var set = readSet()
    document.querySelectorAll(".rm-segments span").forEach(function (x) {
      x.classList.toggle("done", set.has(x.getAttribute("data-step")))
    })
    var steps = Array.from(document.querySelectorAll(".rm-stations li"))
    if (!steps.length) return
    var fa = /\.fa$/.test(document.body.dataset.slug || "")
    var n = function (v) { return fa ? v.toLocaleString("fa-IR") : String(v) }
    var done = 0, next = null
    steps.forEach(function (li) {
      var is = set.has(li.getAttribute("data-step"))
      li.classList.toggle("done", is)
      if (is) done++; else if (!next) next = li
    })
    steps.forEach(function (li) { li.classList.toggle("current", li === next) })
    document.querySelector(".rm-count").textContent = n(done) + (fa ? " از " : " of ") + n(steps.length)
    document.querySelector(".rm-bar-fill").style.width = (100 * done) / steps.length + "%"
    var target = next || steps[0], a = document.querySelector(".rm-continue"), link = target.querySelector("a")
    var verb = !next ? (fa ? "دوباره: " : "Again: ") : done ? (fa ? "ادامه: " : "Continue: ") : fa ? "شروع: " : "Start: "
    a.textContent = verb + target.getAttribute("data-title")
    a.setAttribute("href", link.getAttribute("href"))
    a.setAttribute("data-slug", link.getAttribute("data-slug"))
  }
  // "Read it, next" marks the page being left. Capture, so it runs before the router swaps the page.
  document.addEventListener("click", function (e) {
    if (e.target.closest && e.target.closest("a[data-ps-done]")) setRead(topic(slug()), true)
  }, true)

  // ---- toolbar: mark as read, favorite ----
  function toggleFavorite(s, btn) {
    var set = state.favorites
    var next = !set.has(s)
    if (next) set.add(s); else set.delete(s)
    paintBar(); decorate(); renderFavorites()
    api("PUT", "/api/favorite", { slug: s, value: next }).catch(function () {
      if (next) set.delete(s); else set.add(s)
      paintBar(); decorate(); renderFavorites()
      btn.title = T("Could not save. Are you signed in?")
    })
  }
  function paintBar() {
    var bar = document.getElementById("ps-bar"); if (!bar) return
    var s = topic(slug())
    var r = bar.querySelector(".ps-read-btn"), f = bar.querySelector(".ps-fav-btn")
    if (r) {
      var isRead = readSet().has(s)
      r.classList.toggle("on", isRead); r.innerHTML = ICON_READ
      r.title = r.ariaLabel = T(isRead ? "Read (click to unmark)" : "Mark as read")
      r.setAttribute("aria-pressed", isRead)
    }
    if (f) {
      var isFav = state.favorites.has(s)
      f.classList.toggle("on", isFav); f.innerHTML = ICON_STAR
      f.title = f.ariaLabel = T(isFav ? "Favorite (click to remove)" : "Add to favorites")
      f.setAttribute("aria-pressed", isFav)
    }
  }
  var ICON_READER = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 5.5C5.5 4.5 9 4.5 12 6.5c3-2 6.5-2 9-1V19c-2.5-1-6-1-9 1-3-2-6.5-2-9-1z"/><path d="M12 6.5V20"/></svg>'
  function renderBar() {
    var old = document.getElementById("ps-bar"); if (old) old.remove()
    var s = slug(), art = document.querySelector("article")
    // A section list or the 404 page is not something one reads, so it gets no read mark.
    if (!s || !art || s === "404" || /(^|\/)index(\.fa)?$/.test(s)) return
    var bar = el("div", "ps-bar"); bar.id = "ps-bar"
    var r = el("button", "ps-btn ps-read-btn"); r.type = "button"
    var f = el("button", "ps-btn ps-fav-btn"); f.type = "button"
    r.addEventListener("click", function () { setRead(topic(s), !readSet().has(topic(s))) })
    f.addEventListener("click", function () { toggleFavorite(topic(s), f) })
    var rd = el("button", "ps-btn ps-reader-btn"); rd.type = "button"; rd.innerHTML = ICON_READER
    rd.title = rd.ariaLabel = T("Reader mode (full screen, no distractions)")
    rd.addEventListener("click", function () { if (window.psReader) window.psReader.toggle() })
    bar.appendChild(rd); bar.appendChild(r); if (state) bar.appendChild(f)
    // Into the header grid so the buttons share the title row; the article body is a separate
    // element, so fall back to it only if the title is missing.
    var title = document.querySelector(".article-title"), host = title && title.parentElement
    if (host) host.appendChild(bar); else art.insertBefore(bar, art.firstChild)
    paintBar()
  }

  // ---- favorites list in the right sidebar ----
  function renderFavorites() {
    var old = document.getElementById("ps-favs"); if (old) old.remove()
    var side = document.querySelector(".sidebar.right"); if (!side || !state.favorites.size) return
    titles().then(function (d) {
      var box = el("div", "ps-panel"); box.id = "ps-favs"
      box.appendChild(el("h3", "ps-heading", T("Favorites")))
      var ul = el("ul")
      Array.from(state.favorites).forEach(function (s) {
        if (!d[s]) return
        var fa = document.documentElement.lang === "fa" && d[s + ".fa"] ? s + ".fa" : s
        var li = el("li"), a = el("a", "internal", d[fa]); a.href = "/" + fa; a.setAttribute("data-slug", fa)
        li.appendChild(a); ul.appendChild(li)
      })
      if (!ul.children.length) return
      box.appendChild(ul)
      var again = document.getElementById("ps-favs"); if (again) again.remove()
      side.appendChild(box); decorate()
    })
  }

  // ---- annotations ----
  var notes = [] // for the current page
  function textNodes(root) {
    var out = [], w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: function (n) {
        for (var p = n.parentNode; p && p !== root; p = p.parentNode) {
          if (p.nodeType === 1 && (p.id === "ps-bar" || p.classList.contains("ps-ui") || p.tagName === "SCRIPT" || p.tagName === "STYLE")) return NodeFilter.FILTER_REJECT
        }
        return NodeFilter.FILTER_ACCEPT
      },
    })
    while (w.nextNode()) out.push(w.currentNode)
    return out
  }
  function locate(root, a) {
    var nodes = textNodes(root), full = "", map = []
    nodes.forEach(function (n) { map.push({ n: n, start: full.length }); full += n.nodeValue })
    var idx = -1
    var withCtx = (a.prefix || "") + a.quote + (a.suffix || "")
    var c = full.indexOf(withCtx)
    if (c >= 0) idx = c + (a.prefix || "").length
    else idx = full.indexOf(a.quote)
    if (idx < 0) return null
    return { start: idx, end: idx + a.quote.length, map: map }
  }
  function wrap(loc, a) {
    var marks = []
    loc.map.forEach(function (m) {
      var len = m.n.nodeValue.length, s = Math.max(loc.start, m.start), e = Math.min(loc.end, m.start + len)
      if (s >= e) return
      var node = m.n
      if (e - m.start < len) node.splitText(e - m.start)
      if (s - m.start > 0) node = node.splitText(s - m.start)
      var mk = el("mark", "ps-mark ps-" + a.color + (a.note ? " has-note" : ""))
      mk.setAttribute("data-ann", a.id)
      // One highlight can be cut into several marks by the links and bold text inside it; only the
      // first is a tab stop. Marks answered to the mouse alone before.
      if (!marks.length) {
        mk.tabIndex = 0; mk.setAttribute("role", "button"); mk.setAttribute("aria-haspopup", "dialog")
        mk.setAttribute("aria-description", T("Edit highlight"))
      }
      node.parentNode.replaceChild(mk, node); mk.appendChild(node)
      marks.push(mk)
    })
    return marks
  }
  function unwrapAll() {
    document.querySelectorAll("mark.ps-mark").forEach(function (m) {
      var p = m.parentNode; while (m.firstChild) p.insertBefore(m.firstChild, m); p.removeChild(m); p.normalize()
    })
  }
  function paintAnnotations() {
    unwrapAll()
    var art = document.querySelector("article"); if (!art) return
    var lost = []
    notes.forEach(function (a) {
      var loc = locate(art, a)
      if (!loc) { lost.push(a); return }
      wrap(loc, a)
    })
    // Arriving from the global list: scroll to the highlight named in the hash and flash it.
    var m = /^#ann-([0-9a-f-]{36})$/.exec(location.hash)
    if (m) {
      var target = document.querySelector('mark.ps-mark[data-ann="' + m[1] + '"]')
      if (target) {
        target.scrollIntoView({ block: "center" }); target.classList.add("ps-flash")
        setTimeout(function () { target.classList.remove("ps-flash") }, 2000)
      }
    }
    var old = document.getElementById("ps-lost"); if (old) old.remove()
    if (lost.length) {
      var box = el("details", "ps-lost ps-ui"); box.id = "ps-lost"
      box.appendChild(el("summary", null, document.documentElement.lang === "fa" ? lost.length + " یادداشت که متنش تغییر کرده" : lost.length + " note" + (lost.length > 1 ? "s" : "") + " whose text changed"))
      lost.forEach(function (a) {
        var row = el("div", "ps-lost-row")
        row.appendChild(el("blockquote", null, a.quote))
        if (a.note) row.appendChild(el("p", null, a.note))
        var del = el("button", "ps-btn small", T("Delete")); del.type = "button"
        del.addEventListener("click", function () { removeAnn(a.id) })
        row.appendChild(del); box.appendChild(row)
      })
      var bar = document.getElementById("ps-bar"); if (bar) bar.after(box)
    }
  }
  function loadAnnotations() {
    var s = slug(); if (!s) return
    api("GET", "/api/annotations?slug=" + encodeURIComponent(s)).then(function (r) {
      if (slug() !== s) return
      notes = r.annotations; paintAnnotations()
    }).catch(function () {})
  }
  function removeAnn(id) {
    api("DELETE", "/api/annotations/" + id).then(function () {
      notes = notes.filter(function (n) { return n.id !== id }); closePop(); paintAnnotations()
    }).catch(function () { alert(T("Could not delete")) })
  }

  // ---- popup for a text selection, and for an existing mark ----
  var pop = null
  var popKey = "" // which selection the open popup belongs to
  function closePop() { if (pop) { pop.remove(); pop = null; popKey = "" } }
  // Back to the highlight the popup was opened from; saving redraws the marks, so look it up again.
  function focusMark(id) {
    var mk = document.querySelector('mark.ps-mark[tabindex][data-ann="' + id + '"]')
    if (mk) mk.focus({ preventScroll: true })
  }
  function place(box, rect) {
    document.body.appendChild(box)
    // Measured from the left edge: near the right one the box is squeezed and looks narrower than it is.
    box.style.left = "0"
    var w = box.offsetWidth
    var left = Math.min(Math.max(8, rect.left + rect.width / 2 - w / 2 + window.scrollX), window.scrollX + document.documentElement.clientWidth - w - 8)
    box.style.left = left + "px"
    box.style.top = (rect.bottom + window.scrollY + 8) + "px"
  }
  function colorRow(current, onPick) {
    var row = el("div", "ps-colors"); row.setAttribute("role", "group"); row.setAttribute("aria-label", T("Highlight colour"))
    function paint(now) {
      row.querySelectorAll(".ps-dot").forEach(function (d) {
        var on = d.getAttribute("data-c") === now
        d.classList.toggle("on", on); d.setAttribute("aria-pressed", on)
      })
    }
    colors.forEach(function (c) {
      var b = el("button", "ps-dot ps-" + c); b.type = "button"; b.setAttribute("data-c", c)
      b.title = b.ariaLabel = T(COLOR_NAMES[c])
      b.addEventListener("click", function () { paint(c); onPick(c) })
      row.appendChild(b)
    })
    paint(current)
    return row
  }
  function contextOf(range, art) {
    var nodes = textNodes(art), full = "", start = -1, end = -1
    nodes.forEach(function (n) {
      // A triple click or a dragged touch handle can end on an element instead of a text node.
      if (n === range.startContainer) start = full.length + range.startOffset
      else if (start < 0 && range.comparePoint(n, 0) === 0) start = full.length
      if (n === range.endContainer) end = full.length + range.endOffset
      else if (range.comparePoint(n, n.nodeValue.length) === 0) end = full.length + n.nodeValue.length
      full += n.nodeValue
    })
    if (start < 0 || end < 0 || end <= start) return null
    return { quote: full.slice(start, end), prefix: full.slice(Math.max(0, start - CTX), start), suffix: full.slice(end, end + CTX) }
  }
  function selectionPopup() {
    var sel = window.getSelection()
    var art = document.querySelector("article")
    if (!state || !art || !sel || sel.isCollapsed || !sel.rangeCount) return
    var range = sel.getRangeAt(0)
    if (!art.contains(range.commonAncestorContainer) || (pop && pop.contains(range.commonAncestorContainer))) return
    var ctx = contextOf(range, art); if (!ctx || !ctx.quote.trim() || ctx.quote.length > 2000) return
    var key = ctx.prefix + "\0" + ctx.quote + "\0" + ctx.suffix
    if (pop && popKey === key) return // already open for this selection, perhaps with a note half typed
    var rect = range.getBoundingClientRect()
    closePop(); popKey = key
    pop = uiBox("div", "ps-pop"); pop.setAttribute("role", "dialog"); pop.setAttribute("aria-label", T("Highlight the selected text"))
    var hl = el("button", "ps-btn", T("Highlight")); hl.type = "button"
    var nt = el("button", "ps-btn", T("Note")); nt.type = "button"
    function save(note, color) {
      var body = { slug: slug(), quote: ctx.quote, prefix: ctx.prefix, suffix: ctx.suffix, note: note || "", color: color || "yellow" }
      api("POST", "/api/annotations", body).then(function (a) {
        notes.push(a); sel.removeAllRanges(); closePop(); paintAnnotations()
      }).catch(function () { alert(T("Could not save")) })
    }
    hl.addEventListener("click", function () { save("", "yellow") })
    nt.addEventListener("click", function () {
      pop.textContent = ""
      var ta = el("textarea", "ps-text"); ta.rows = 3; ta.placeholder = ta.ariaLabel = T("Note"); ta.setAttribute("dir", "auto")
      var color = "yellow"
      var row = colorRow(color, function (c) {
        color = c
      })
      var ok = el("button", "ps-btn", T("Save")); ok.type = "button"
      ok.addEventListener("click", function () { save(ta.value, color) })
      pop.appendChild(ta); pop.appendChild(row); pop.appendChild(ok)
      // Wider than the two buttons it replaces: placed again, or it touches the edge of a phone.
      place(pop, rect); ta.focus()
    })
    pop.appendChild(hl); pop.appendChild(nt)
    place(pop, rect)
  }
  function markPopup(mk) {
    var a = notes.filter(function (n) { return n.id === mk.getAttribute("data-ann") })[0]; if (!a) return
    closePop()
    pop = uiBox("div", "ps-pop"); pop.setAttribute("role", "dialog"); pop.setAttribute("aria-label", T("Edit highlight"))
    pop.setAttribute("data-for", a.id)
    var ta = el("textarea", "ps-text"); ta.rows = 3; ta.value = a.note; ta.placeholder = ta.ariaLabel = T("Note"); ta.setAttribute("dir", "auto")
    var color = a.color
    var row = colorRow(color, function (c) {
      color = c
    })
    var ok = el("button", "ps-btn", T("Save")); ok.type = "button"
    var del = el("button", "ps-btn danger", T("Delete")); del.type = "button"
    ok.addEventListener("click", function () {
      api("PATCH", "/api/annotations/" + a.id, { note: ta.value, color: color }).then(function () {
        a.note = ta.value; a.color = color; closePop(); paintAnnotations(); focusMark(a.id)
      }).catch(function () { alert(T("Could not save")) })
    })
    del.addEventListener("click", function () { removeAnn(a.id) })
    pop.appendChild(ta); pop.appendChild(row); pop.appendChild(ok); pop.appendChild(del)
    place(pop, mk.getBoundingClientRect())
    ta.focus({ preventScroll: true })
  }

  // The mouse opens the popup on release. A finger or the keyboard gives no such moment (the touch
  // selection handles raise no mouse events at all), so there it follows the selection settling.
  var dragging = false, settle = null
  document.addEventListener("mousedown", function () { dragging = true })
  document.addEventListener("selectionchange", function () {
    clearTimeout(settle)
    settle = setTimeout(function () {
      if (dragging || !state || (pop && pop.contains(document.activeElement))) return
      selectionPopup()
    }, 400)
  })
  document.addEventListener("keydown", function (e) {
    var mk = e.target.closest && e.target.closest("mark.ps-mark")
    if (!mk || (e.key !== "Enter" && e.key !== " ")) return
    e.preventDefault(); markPopup(mk)
  })
  document.addEventListener("mouseup", function (e) {
    dragging = false
    if (!state || (pop && pop.contains(e.target))) return
    var mk = e.target.closest && e.target.closest("mark.ps-mark")
    setTimeout(function () {
      var sel = window.getSelection()
      if (sel && !sel.isCollapsed) selectionPopup()
      else if (mk) markPopup(mk)
      else closePop()
    }, 0)
  })
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape") return
    var id = pop && pop.contains(document.activeElement) && pop.getAttribute("data-for")
    closePop(); if (id) focusMark(id)
    closePanel(true)
  })

  // ---- global list of highlights and notes ----
  var ICON_LIST = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 6h13M8 12h13M8 18h13"/><circle cx="3.5" cy="6" r="1"/><circle cx="3.5" cy="12" r="1"/><circle cx="3.5" cy="18" r="1"/></svg>'
  var panelFilter = "all"
  // back: the reader closed it, so focus returns to the button. A followed link moves on by itself.
  function closePanel(back) {
    var p = document.getElementById("ps-panel-all"); if (!p) return
    p.remove()
    var b = document.getElementById("ps-open-all"); if (!b) return
    b.setAttribute("aria-expanded", "false")
    if (back === true) b.focus()
  }
  function openPanel() {
    closePanel()
    var box = uiBox("aside", "ps-all"); box.id = "ps-panel-all"; box.setAttribute("aria-label", T("Notes and highlights"))
    var head = el("div", "ps-all-head")
    head.appendChild(el("strong", null, T("Notes and highlights")))
    var close = el("button", "ps-btn ps-icon", "×"); close.type = "button"; close.title = close.ariaLabel = T("Close")
    close.addEventListener("click", function () { closePanel(true) }); head.appendChild(close); box.appendChild(head)
    var tabs = el("div", "ps-tabs")
    var body = el("div", "ps-all-body"); body.setAttribute("aria-live", "polite")
    // Only the list is redrawn: rebuilding the whole panel threw keyboard focus back to the page.
    function pick(f) {
      panelFilter = f
      tabs.querySelectorAll("button").forEach(function (b) {
        var on = b.getAttribute("data-f") === f
        b.classList.toggle("on", on); b.setAttribute("aria-pressed", on)
      })
      fillPanel(body)
    }
    ;[["all", T("All")], ["notes", T("Notes")], ["highlights", T("Highlights")]].forEach(function (t) {
      var b = el("button", "ps-btn small", t[1]); b.type = "button"; b.setAttribute("data-f", t[0])
      b.addEventListener("click", function () { pick(t[0]) })
      tabs.appendChild(b)
    })
    box.appendChild(tabs); box.appendChild(body); document.body.appendChild(box)
    document.getElementById("ps-open-all").setAttribute("aria-expanded", "true")
    pick(panelFilter); close.focus()
  }
  function fillPanel(body) {
    var filter = panelFilter
    body.textContent = T("Loading…")
    Promise.all([api("GET", "/api/all"), titles()]).then(function (res) {
      if (filter !== panelFilter) return // another tab was chosen meanwhile
      var list = res[0].annotations.filter(function (a) {
        return panelFilter === "all" || (panelFilter === "notes" ? a.note : !a.note)
      })
      body.textContent = ""
      if (!list.length) {
        body.appendChild(el("p", "ps-empty", T(panelFilter === "all" ? "Nothing yet. Select text in a topic to highlight it or add a note." : "Nothing here yet.")))
        return
      }
      var groups = {}, order = []
      list.forEach(function (a) { if (!groups[a.slug]) { groups[a.slug] = []; order.push(a.slug) } groups[a.slug].push(a) })
      order.forEach(function (s) {
        var sec = el("section", "ps-group")
        var h = el("a", "ps-group-title internal", res[1][s] || s); h.href = "/" + s
        h.addEventListener("click", function () { closePanel() }); sec.appendChild(h)
        groups[s].forEach(function (a) {
          var row = el("a", "ps-item internal ps-b-" + a.color); row.href = "/" + s + "#ann-" + a.id
          row.addEventListener("click", function () { closePanel() })
          row.appendChild(el("span", "ps-quote", a.quote.length > 160 ? a.quote.slice(0, 160) + "…" : a.quote))
          if (a.note) row.appendChild(el("span", "ps-note", a.note))
          row.querySelectorAll("span").forEach(function (x) { x.setAttribute("dir", "auto") })
          sec.appendChild(row)
        })
        body.appendChild(sec)
      })
    }).catch(function () { body.textContent = T("Could not load.") })
  }
  function mountPanelButton() {
    if (document.getElementById("ps-open-all")) return
    var b = el("button", "ps-btn ps-fab"); b.type = "button"; b.id = "ps-open-all"; b.innerHTML = ICON_LIST
    b.title = b.ariaLabel = T("Notes and highlights")
    b.setAttribute("aria-expanded", "false")
    b.addEventListener("click", function () { if (document.getElementById("ps-panel-all")) closePanel(true); else openPanel() })
    document.body.appendChild(b)
  }

  // ---- sign in / out ----
  function post(path, body) {
    return fetch(path, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(body || {}) })
      .then(function (r) { return r.json().catch(function () { return {} }).then(function (d) {
        // A message with no Persian entry must not surface in English on a Persian page.
        if (!r.ok) throw new Error(document.documentElement.lang === "fa" ? FA[d.error] || T("Something went wrong. Try again.") : d.error || "Something went wrong. Try again.")
        return d
      }) })
  }
  function closeDialog() { var d = document.getElementById("ps-dialog"); if (d) d.close() }
  // People type the code with the keyboard they have, and paste it with spaces; the mail shows plain
  // digits. A pattern or maxlength on the field refused both before the server ever saw them.
  function digits(v) {
    return v.replace(/[۰-۹]/g, function (c) { return String(c.charCodeAt(0) - 0x6f0) })
      .replace(/[٠-٩]/g, function (c) { return String(c.charCodeAt(0) - 0x660) })
      .replace(/[^0-9]/g, "").slice(0, 6)
  }
  // Cloudflare's script is fetched only when somebody opens the dialog on a server that asks for the
  // check, so reading the site never contacts it.
  var turnstileLoad
  function loadTurnstile() {
    if (window.turnstile) return Promise.resolve()
    return turnstileLoad || (turnstileLoad = new Promise(function (ok, fail) {
      var s = document.createElement("script")
      s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
      s.onload = function () { ok() }
      s.onerror = function () { s.remove(); turnstileLoad = null; fail() }
      document.head.appendChild(s)
    }))
  }
  // Resolves to null when the server asks for no check.
  function botCheck(holder, onToken, onFail) {
    return fetch("/auth/config", { credentials: "same-origin" })
      .then(function (r) { return r.ok ? r.json() : {} })
      .then(function (c) {
        if (!c.turnstile) return null
        return loadTurnstile().then(function () {
          if (!holder.isConnected) return null
          holder.appendChild(el("p", "ps-dialog-small", T("Cloudflare Turnstile checks that you are not a bot.")))
          var at = el("div"); holder.appendChild(at)
          var id = window.turnstile.render(at, {
            sitekey: c.turnstile, size: "flexible",
            theme: document.documentElement.getAttribute("saved-theme") || "auto",
            language: document.documentElement.lang === "fa" ? "fa" : "en",
            callback: onToken,
            "expired-callback": function () { onToken("") },
            "error-callback": function () { onToken(""); onFail(T("The bot check failed. Try again.")) },
          })
          return { reset: function () { onToken(""); window.turnstile.reset(id) } }
        })
      })
  }
  // Two steps in one dialog: email, then the six-digit code. Text only goes in via textContent.
  // A native modal <dialog> keeps the keyboard inside and hides the page from screen readers.
  function openDialog() {
    closeDialog()
    var wrap = uiBox("dialog", "ps-dialog-bg"); wrap.id = "ps-dialog"; wrap.setAttribute("aria-labelledby", "ps-dialog-h")
    var h = el("h2", "ps-dialog-h", T("Sign in")); h.id = "ps-dialog-h"
    var box = el("form", "ps-dialog"); wrap.appendChild(box)
    wrap.addEventListener("mousedown", function (e) { if (e.target === wrap) closeDialog() })
    wrap.addEventListener("close", function () {
      wrap.remove()
      var from = document.querySelector("#ps-auth a"); if (from) from.focus({ preventScroll: true })
    })
    var err = el("p", "ps-dialog-err"); err.setAttribute("role", "alert")
    function msg(m) { err.textContent = m || "" }
    function stepEmail() {
      box.textContent = ""; box.appendChild(h)
      box.appendChild(el("p", null, T("Sign in to keep your reading progress, favorites, highlights and notes.")))
      box.appendChild(el("p", "ps-dialog-small", T("We only store your email address. No password: we send a six-digit code.")))
      var inp = el("input", "ps-input"); inp.type = "email"; inp.required = true; inp.autocomplete = "email"; inp.placeholder = T("Email"); inp.setAttribute("aria-label", T("Email")); inp.dir = "ltr"
      var go = el("button", "ps-btn ps-go", T("Send code")); go.type = "submit"
      var holder = el("div", "ps-botcheck")
      box.appendChild(inp); box.appendChild(holder); box.appendChild(go); box.appendChild(err)
      // Sending waits until it is known whether a check is needed, and then for its token.
      var token = "", check = null, needs = true
      go.disabled = true
      function ready() { go.disabled = needs && !token }
      botCheck(holder, function (t) { token = t; ready() }, msg).then(function (c) {
        check = c; needs = !!c; ready()
      }, function () { msg(T("Could not load the bot check. Check your connection.")) })
      box.onsubmit = function (e) {
        e.preventDefault(); if (go.disabled) return
        msg(""); go.disabled = true
        post("/auth/request", { email: inp.value, turnstile: token }).then(function (r) { stepCode(inp.value.trim().toLowerCase(), r.request) })
          // A token works once, so a refused request needs a new one.
          .catch(function (x) { msg(x.message); if (check) check.reset(); ready() })
      }
      inp.focus()
    }
    function stepCode(email, request) {
      box.textContent = ""; box.appendChild(h)
      var p = el("p"); p.appendChild(document.createTextNode(T("We sent a code to") + " ")); p.appendChild(el("bdi", null, email)); box.appendChild(p)
      var inp = el("input", "ps-input"); inp.inputMode = "numeric"; inp.autocomplete = "one-time-code"; inp.required = true; inp.placeholder = T("Code"); inp.setAttribute("aria-label", T("Code")); inp.dir = "ltr"
      inp.addEventListener("input", function (e) {
        if (e.isComposing) return
        var v = digits(inp.value); if (v !== inp.value) inp.value = v
      })
      var go = el("button", "ps-btn ps-go", T("Check code")); go.type = "submit"
      var back = el("button", "ps-btn small", T("Use another email")); back.type = "button"; back.addEventListener("click", stepEmail)
      box.appendChild(inp); box.appendChild(go); box.appendChild(back); box.appendChild(err)
      box.onsubmit = function (e) {
        e.preventDefault(); msg(""); go.disabled = true
        post("/auth/verify", { email: email, code: digits(inp.value), request: request }).then(function () { location.reload() })
          .catch(function (x) { msg(x.message); go.disabled = false })
      }
      inp.focus()
    }
    // Shown first: a field outside the page cannot take focus, so the dialog used to open without it.
    document.body.appendChild(wrap); wrap.showModal(); stepEmail()
  }
  function authLinks(signedIn) {
    var old = document.getElementById("ps-auth"); if (old) old.remove()
    var foot = document.querySelector("footer"); if (!foot) return
    var box = el("p", "ps-auth"); box.id = "ps-auth"
    function link(label, fn) { var a = el("a", null, T(label)); a.href = "#"; a.addEventListener("click", function (e) { e.preventDefault(); e.stopPropagation(); fn() }); return a }
    function sep() { return document.createTextNode(" · ") }
    if (!signedIn) box.appendChild(link("Sign in", openDialog))
    else {
      var who = el("bdi", "ps-who", state.email); box.appendChild(who); box.appendChild(sep())
      box.appendChild(link("Export my data", function () { location.assign("/api/export") })); box.appendChild(sep())
      box.appendChild(link("Delete my account", function () {
        if (confirm(T("Delete your account and everything saved with it? This cannot be undone."))) {
          fetch("/api/account", { method: "DELETE", credentials: "same-origin" }).then(function () { location.reload() })
        }
      })); box.appendChild(sep())
      box.appendChild(link("Sign out", function () { post("/auth/logout").then(function () { location.reload() }, function () { location.reload() }) }))
    }
    foot.appendChild(box)
  }

  // ---- boot ----
  function page() {
    closePop(); renderBar(); paintProgress()
    if (!state) return
    renderFavorites(); decorate()
    notes = []; loadAnnotations()
  }
  api("GET", "/api/state").then(function (s) {
    state = { email: s.email, read: new Set(s.read), favorites: new Set(s.favorites) }
    document.documentElement.classList.add("ps-on")
    mountPanelButton()
    page(); authLinks(true)
    adoptLocalRead()
    document.addEventListener("nav", function () { page(); authLinks(true) })
  }).catch(function (e) {
    // 401 = a visitor who is not signed in. A network error or a build with no Worker gets no link.
    page()
    document.addEventListener("nav", page)
    if (!/ 401$/.test(String(e && e.message))) return
    authLinks(false)
    document.addEventListener("nav", function () { authLinks(false) })
  })
})()
