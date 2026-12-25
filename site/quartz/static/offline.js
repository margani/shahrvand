// Offline copy of the whole site (service worker /sw.js, generated at build time), the
// documents version on the "What's new" page, and the switch to a newer version.
;(function () {
  if (!("serviceWorker" in navigator)) return

  function el(t, c, x) {
    var e = document.createElement(t)
    if (c) e.className = c
    if (x != null) e.textContent = x
    return e
  }

  // ---- version box: only on the "What's new" page (about/updates), never on every page ----
  // /version.json is answered by the installed copy, so this is the version that is on screen,
  // even offline and even if a newer one is already waiting. A sidebar box on every page was
  // noise for readers and stayed English in the Persian UI.
  var T = {
    en: { h: "Documents version", topics: " topics", fa: " in Persian", built: "built ", utc: " UTC", id: "version " },
    fa: { h: "نسخهٔ مستندات", topics: " موضوع", fa: " ترجمهٔ فارسی", built: "ساخت ", utc: " UTC", id: "شناسهٔ نسخه: " },
  }
  function stamp() {
    var slug = document.body.dataset.slug || ""
    if (!/^about\/updates(\.fa)?$/.test(slug)) return
    var article = document.querySelector("article")
    if (!article || article.querySelector(".ps-version")) return
    var fa = /\.fa$/.test(slug)
    var t = fa ? T.fa : T.en
    // Digits only, so the date keeps its order and gets no thousands separators.
    function num(x) {
      return fa ? String(x).replace(/\d/g, function (d) { return "۰۱۲۳۴۵۶۷۸۹"[d] }) : String(x)
    }
    fetch("/version.json")
      .then(function (r) {
        return r.json()
      })
      .then(function (v) {
        if (article.querySelector(".ps-version")) return
        var d = new Date(v.built)
        var box = el("div", "ps-version")
        box.appendChild(el("h3", null, t.h))
        var ul = el("ul")
        ;[
          num(v.documents) + t.topics,
          v.persian ? num(v.persian) + t.fa : null,
          // The isolate keeps the left-to-right date in one piece inside a right-to-left line.
          t.built + "\u2066" + (isNaN(d) ? v.built : num(d.toISOString().slice(0, 16).replace("T", " ")) + t.utc) + "\u2069",
          // Last: the hash is for reporting a problem, not for reading.
          t.id + "\u2066" + v.version + "\u2069",
        ].forEach(function (x) {
          if (x) ul.appendChild(el("li", null, x))
        })
        box.appendChild(ul)
        article.insertBefore(box, article.firstChild)
      })
      .catch(function () {})
  }
  stamp()
  document.addEventListener("nav", stamp)

  // ---- a newer version ----
  // The new worker takes over by itself. A page that has only just been opened reloads into it; one
  // somebody is already reading is left alone and gets a button, so nothing typed or selected is lost.
  var touched = false
  ;["pointerdown", "keydown", "wheel", "touchstart"].forEach(function (type) {
    addEventListener(type, function () { touched = true }, { passive: true, capture: true })
  })
  function offer() {
    if (document.getElementById("ps-update")) return
    var fa = document.documentElement.lang === "fa"
    var box = el("div", "ps-update")
    box.id = "ps-update"
    box.setAttribute("role", "status")
    box.dir = fa ? "rtl" : "ltr"
    box.appendChild(el("span", null, fa ? "نسخه‌ی تازه‌ی سایت آماده است." : "A new version of the site is ready."))
    var go = el("button", "ps-update-go", fa ? "به‌روزرسانی" : "Update")
    go.type = "button"
    go.addEventListener("click", function () { location.reload() })
    var later = el("button", "ps-update-later", "×")
    later.type = "button"
    later.title = later.ariaLabel = fa ? "فعلاً نه" : "Not now"
    later.addEventListener("click", function () { box.remove() })
    box.appendChild(go)
    box.appendChild(later)
    document.body.appendChild(box)
  }

  // On a first visit there is no earlier worker, so taking control is not an update.
  var had = !!navigator.serviceWorker.controller
  var waiting = false
  // One automatic reload a minute at most: a server handing out two versions in turn (a deploy still
  // spreading) would otherwise reload an untouched page over and over.
  function mayReload() {
    try {
      var last = Number(sessionStorage.getItem("shahrvand.reloaded"))
      if (Date.now() - last < 60000) return false
      sessionStorage.setItem("shahrvand.reloaded", String(Date.now()))
      return true
    } catch (e) {
      return false
    }
  }
  navigator.serviceWorker.addEventListener("controllerchange", function () {
    if (!had) { had = true; return }
    if (!touched && mayReload()) return location.reload()
    waiting = true
    offer()
  })
  // An in-site link swaps the body, which took the button away with it.
  document.addEventListener("nav", function () { if (waiting) offer() })

  navigator.serviceWorker
    .register("/sw.js")
    .then(function (reg) {
      // A tab left open for days never navigates, so the browser would not look for an update.
      var last = Date.now()
      document.addEventListener("visibilitychange", function () {
        if (document.visibilityState === "visible" && Date.now() - last > 10 * 60 * 1000) {
          last = Date.now()
          reg.update().catch(function () {})
        }
      })
    })
    .catch(function () {})
})()
