// Site-wide language. The site is bilingual as a whole: one switch (next to the dark-mode button)
// sets the language of every page, link, Explorer entry, path box and interface string.
// A Persian topic is the file name.fa.md next to name.md (slug "x/name.fa"); every topic is expected
// to have both. The choice is saved in localStorage "shahrvand.lang" only when the reader clicks the
// switch. Before that, the language of the page being read is the site language, so a shared Persian
// link is never bounced to English by a browser default.
//  - saved "fa" on an English page (or "en" on a Persian one) moves to the twin;
//  - links and popovers point at the twin of the chosen language;
//  - a link whose twin does not exist falls back to the page that does, never to a 404.
;(function () {
  var FA = /\.fa$/
  var KEY = "shahrvand.lang"
  var FOLDERS = { paths: "مسیرها", foundations: "مبانی", institutions: "نهادها", rights: "حقوق", media: "سواد رسانه‌ای", economy: "اقتصاد سیاسی", world: "سیاست جهانی", history: "تاریخ", about: "درباره" }
  // Interface strings Quartz renders in English. An unknown string is left as it is.
  var UI = {
    "Table of Contents": "فهرست مطالب",
    Backlinks: "پیوندهای ورودی",
    "What's new": "تازه‌ها",
    "Learning paths": "مسیرهای یادگیری",
  }
  // Names a screen reader speaks. They stayed English on Persian pages.
  var LABELS = { Search: "جستجو", "Search for something...": "جستجو در سایت", "Dark mode": "حالت تاریک", "Light mode": "حالت روشن" }
  function stored() {
    try {
      var v = localStorage.getItem(KEY)
      return v === "fa" || v === "en" ? v : null
    } catch (e) {
      return null
    }
  }
  function pageIsFa() {
    return FA.test(document.body.dataset.slug || "")
  }
  // Tag lists and the 404 page exist once, so their address says nothing about the
  // reader: a Persian reader got the whole page in English.
  var LAST = "shahrvand.lastlang"
  function oneForBoth() {
    return /^404$|^tags(\/|$)/.test(document.body.dataset.slug || "")
  }
  function lastRead() {
    try {
      return sessionStorage.getItem(LAST) === "fa" ? "fa" : "en"
    } catch (e) {
      return "en"
    }
  }
  // Language the reader chose, or failing that the language of this page.
  function lang() {
    return stored() || (oneForBoth() ? lastRead() : pageIsFa() ? "fa" : "en")
  }
  // Which pages exist, by slug. Only the titles: the full index is 660 KB and only search needs it.
  function index() {
    return typeof sitePages === "function" ? sitePages() : Promise.resolve({})
  }
  // Writing the same value back is still a DOM mutation and would re-fire the observer forever,
  // so every write goes through these two, which do nothing when the value is already right.
  function setText(e, v) {
    if (e && e.textContent !== v) e.textContent = v
  }
  function setAttr(e, k, v) {
    if (e && e.getAttribute(k) !== v) e.setAttribute(k, v)
  }
  function slugOf(a) {
    return (
      a.getAttribute("data-slug") ||
      decodeURIComponent((a.getAttribute("href") || "").split("#")[0])
        .replace(/^[./]+/, "")
        .replace(/^\//, "")
    )
  }

  function go(slug) {
    location.assign("/" + slug.replace(/(^|\/)index$/, ""))
  }
  function twinOf(d, s, toFa) {
    var base = s.replace(FA, "")
    var t = toFa ? base + ".fa" : base
    return d[t] ? t : null
  }

  // The switch. It lives in the same flex row as the dark-mode button; Quartz re-renders that row on
  // navigation, so it is re-added whenever it is missing.
  function ensureSwitch(d, L) {
    var host = document.querySelector(".darkmode")
    host = host && host.parentElement && host.parentElement.parentElement
    if (!host) return
    var b = host.querySelector(".ps-sitelang")
    if (!b) {
      b = el("button", "ps-sitelang")
      b.type = "button"
      b.addEventListener("click", function () {
        var next = lang() === "fa" ? "en" : "fa"
        try {
          localStorage.setItem(KEY, next)
        } catch (e) {}
        var t = twinOf(d, document.body.dataset.slug || "index", next === "fa")
        if (t && t !== document.body.dataset.slug) go(t)
        else location.reload()
      })
      host.appendChild(b)
    }
    // The button names the language it switches to.
    setText(b, L === "fa" ? "EN" : "فا")
    setAttr(b, "lang", L === "fa" ? "en" : "fa")
    var label = L === "fa" ? "EN: switch the site to English" : "فا: تغییر زبان سایت به فارسی"
    // Starts with the letters on the button, or voice control cannot find "EN".
    setAttr(b, "aria-label", label)
    setAttr(b, "title", label)
  }
  function el(t, c) {
    var e = document.createElement(t)
    if (c) e.className = c
    return e
  }

  // Everything below runs for the chosen language and is idempotent (see setText).
  function toTwins(d, toFa) {
    // Body links, backlinks, popover targets: href and data-slug move to the chosen language.
    document.querySelectorAll("a[data-slug]").forEach(function (a) {
      var t = a.getAttribute("data-slug")
      var want = twinOf(d, t, toFa)
      if (!want || want === t) return
      setAttr(a, "data-slug", want)
      var h = a.getAttribute("href") || ""
      var i = h.indexOf("#")
      var hash = i >= 0 ? h.slice(i) : ""
      var path = i >= 0 ? h.slice(0, i) : h
      setAttr(a, "href", toFa && /\/index\.fa$/.test(want) ? "/" + want + hash : !toFa && /\/index$/.test(want) ? "/" + want.replace(/\/index$/, "") + hash : toFa ? path + ".fa" + hash : path.replace(/\.fa$/, "") + hash)
    })
  }
  function translateUi(d) {
    document.querySelectorAll("h2, h3").forEach(function (h) {
      var t = h.textContent.trim()
      if (UI[t]) setText(h, UI[t])
    })
    document.querySelectorAll(".breadcrumb-element a").forEach(function (a) {
      var h = a.getAttribute("href") || ""
      var seg = h.replace(/^[./]+|\/$/g, "")
      // The current page has href="": it keeps its own title, or the Persian name of a folder.
      if (!h) {
        if (FOLDERS[a.textContent.trim()]) setText(a, FOLDERS[a.textContent.trim()])
      } else if (/^(\.\.?\/)+$/.test(h) || h === "/") setText(a, "خانه")
      else if (FOLDERS[seg]) setText(a, FOLDERS[seg])
    })
    // A section list is titled with its folder name.
    var heading = document.querySelector(".article-title")
    if (heading && FOLDERS[heading.textContent.trim()]) setText(heading, FOLDERS[heading.textContent.trim()])
    document.querySelectorAll("[aria-label]").forEach(function (e) {
      var v = LABELS[e.getAttribute("aria-label")]
      if (v) setAttr(e, "aria-label", v)
    })
    document.querySelectorAll("footer p").forEach(function (p) {
      var first = p.firstChild
      if (first && first.nodeType === 3 && /^Created with\s*$/.test(first.data)) first.data = "ساخته‌شده با "
      var last = p.lastChild
      if (last && last.nodeType === 3) setText(last, last.data.replace(/\d/g, function (d) { return "۰۱۲۳۴۵۶۷۸۹"[d] }))
    })
    var q = document.querySelector(".search input, input.search-bar")
    setAttr(q, "placeholder", "جستجو…")
    document.querySelectorAll(".search-button p").forEach(function (p) {
      if (p.textContent.trim() === "Search") setText(p, "جستجو")
    })
    // "3 min read" and the date on the page; the date keeps the Gregorian calendar, in Persian digits.
    document.querySelectorAll(".content-meta span").forEach(function (sp) {
      var m = /^(\d+) min read$/.exec(sp.textContent.trim())
      if (m) setText(sp, Number(m[1]).toLocaleString("fa-IR") + " دقیقه مطالعه")
    })
    document.querySelectorAll(".content-meta time, .page-listing .meta time").forEach(function (t) {
      var dt = new Date(t.getAttribute("datetime"))
      if (!isNaN(dt)) setText(t, dt.toLocaleDateString("fa-IR-u-ca-gregory", { year: "numeric", month: "long", day: "numeric" }))
    })
    document.querySelectorAll("footer p, footer span").forEach(function (p) {
      var m = /^(\d+) topics$/.exec(p.textContent.trim())
      if (m) setText(p, Number(m[1]).toLocaleString("fa-IR") + " مطلب")
    })
  }

  function sync(d) {
    var L = lang()
    var toFa = L === "fa"
    if (!oneForBoth())
      try {
        sessionStorage.setItem(LAST, L)
      } catch (e) {}
    document.documentElement.lang = toFa ? "fa" : "en"
    ensureSwitch(d, L)
    toTwins(d, toFa)
    // The footer link has no data-slug, so the twin logic above skips it.
    document.querySelectorAll('footer a[href^="/about/updates"]').forEach(function (a) {
      setAttr(a, "href", toFa ? "/about/updates.fa" : "/about/updates")
      setText(a, toFa ? UI["What's new"] : "What's new")
    })
    document.querySelectorAll("a.ps-skip").forEach(function (a) {
      setText(a, a.getAttribute(toFa ? "data-fa" : "data-en"))
    })
    document.querySelectorAll("nav.rm-nav").forEach(function (n) {
      setAttr(n, "aria-label", n.getAttribute(toFa ? "data-fa" : "data-en"))
    })
    // The top bar's own words and home address, for pages that have no twin (folders, 404).
    document.querySelectorAll("a.rm-nav-link").forEach(function (a) {
      setText(a, a.getAttribute(toFa ? "data-fa" : "data-en"))
      setAttr(a, "href", (toFa ? "/index.fa" : "/") + "#" + a.getAttribute("href").split("#")[1])
    })
    document.querySelectorAll(".page-title a").forEach(function (a) {
      setText(a, toFa ? "شهروند" : "Shahrvand")
      // The brand on a Persian page led to the English home.
      setAttr(a, "href", toFa ? "/index.fa" : "/")
    })
    if (toFa) translateUi(d)
  }

  // The router scrolls to an in-page link but leaves the focus behind, so the next Tab went back to
  // the top bar.
  document.addEventListener(
    "click",
    function (e) {
      if (!e.target.closest || !e.target.closest("a.ps-skip")) return
      e.preventDefault()
      e.stopPropagation()
      var main = document.getElementById("ps-main")
      if (main) main.focus()
    },
    true,
  )

  var watching = null
  function apply() {
    var s = document.body.dataset.slug
    if (!s) return
    index().then(function (d) {
      // A saved choice that disagrees with this page: go to the twin.
      var st = stored()
      if (st && st !== (pageIsFa() ? "fa" : "en")) {
        var t = twinOf(d, s, st === "fa")
        if (t) return go(t)
      }
      document.documentElement.classList.remove("lang-pending")
      sync(d)
      if (watching) watching.disconnect()
      watching = new MutationObserver(function () {
        sync(d)
      })
      watching.observe(document.body, { childList: true, subtree: true })
    })
  }
  function stick() {
    // How much of the window the sticky top bar covers, so anchored headings can stop below it.
    var bar = document.querySelector(".sidebar.left")
    var cover = bar && getComputedStyle(bar).position === "sticky" ? bar.offsetHeight : 0
    // Reader mode on a phone has only its floating buttons up there, over the start of a Persian
    // heading, so they count as cover too.
    var tools = document.querySelector("#ps-reader-panel .ps-rd-top")
    if (tools && window.innerWidth <= 800) cover = Math.max(cover, tools.getBoundingClientRect().bottom)
    document.documentElement.style.setProperty("--ps-cover", cover + "px")
  }
  // The browser aims an anchor jump before the fonts and the top bar have their final size, so the
  // heading ends under the top of the window or far below it. Put it in place while the page settles,
  // and stop for good as soon as the reader touches the page, so nobody is pulled back.
  var settling = []
  function stopSettling() {
    settling.forEach(clearTimeout)
    settling = []
  }
  // Set by the reader's first move, even one made before "load": the page is never scrolled for them
  // after that. On reload or Back the browser restores their own place, so that is left alone too.
  // "prenav" is an in-site move to another page, where both start over.
  var touched = false
  var entry = performance.getEntriesByType("navigation")[0]
  var restored = !!entry && entry.type !== "navigate"
  // Back and Forward restore a place too: Quartz raises "popstate" before its "prenav". A new hash
  // raises it as well, but only with an empty history.state; every entry seen before is marked.
  var back = false
  function seen() {
    if (history.state === null) history.replaceState({}, "")
  }
  seen()
  window.addEventListener("popstate", function () {
    back = history.state !== null
    seen()
  })
  document.addEventListener("prenav", function () {
    // Quartz does not restore the place on an in-site Back, so keep it on the entry being left.
    // (On Back itself the address already belongs to the other entry.)
    // "manual", or the browser then glides on to the entry's #hash over the restored place.
    if (!back) {
      history.replaceState(Object.assign({}, history.state, { psY: window.scrollY }), "")
      history.scrollRestoration = "manual"
    }
    touched = false
    restored = back
    back = false
  })
  function place() {
    var t = location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1)))
    if (!t) return
    stick()
    var off = t.getBoundingClientRect().top - parseFloat(getComputedStyle(t).scrollMarginTop)
    var end = window.scrollY >= document.documentElement.scrollHeight - window.innerHeight - 1
    if (off < -4 || (off > 4 && !end)) t.scrollIntoView({ behavior: "instant" })
  }
  function reanchor() {
    stopSettling()
    if (!location.hash || touched || restored) return
    var run = (settling = [600, 1200, 2400].map(function (ms) {
      return setTimeout(place, ms)
    }))
    if (document.fonts)
      document.fonts.ready.then(function () {
        // Not if the reader has taken over, or another page has started its own run.
        if (settling === run) run.push(setTimeout(place, 300))
      })
  }
  ;["wheel", "touchstart", "pointerdown", "keydown"].forEach(function (e) {
    window.addEventListener(
      e,
      function () {
        touched = true
        // "manual" is only for the script's own placing. Kept while the reader acts, a hash
        // link followed now would leave an entry the browser cannot restore.
        history.scrollRestoration = "auto"
        stopSettling()
      },
      { passive: true, capture: true },
    )
  })
  apply()
  stick()
  document.addEventListener("nav", function () {
    apply()
    stick()
    // A popstate the router ignored (it was busy) must not mark the next move as Back.
    back = false
    var y = history.state && history.state.psY
    if (typeof y === "number") {
      // Used once: left on the entry, it overrode the reader's later place on the next reload.
      var rest = Object.assign({}, history.state)
      delete rest.psY
      history.replaceState(rest, "")
      // After the other "nav" handlers, some of which scroll (reader mode).
      // Again shortly after: the new page's styles can still shift it. Not once the reader has acted.
      if (restored)
        [0, 400].forEach(function (ms) {
          setTimeout(function () {
            if (!touched) window.scrollTo({ top: y, behavior: "instant" })
          }, ms)
        })
    }
    setTimeout(function () {
      history.scrollRestoration = "auto"
    }, 1500)
    reanchor()
  })
  window.addEventListener("resize", stick)
  // Reader mode takes the stuck rows away and brings them back, with a class on <html> (#18).
  new MutationObserver(stick).observe(document.documentElement, { attributeFilter: ["class"] })
  window.addEventListener("load", function () {
    stick()
    reanchor()
  })
})()
