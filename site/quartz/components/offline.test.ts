// The switch to a newer version, run against stand-ins for the browser. It exists because a
// published redesign stayed invisible behind an "Update" button (#22).
import test, { describe } from "node:test"
import assert from "node:assert"
import { readFileSync } from "node:fs"
import vm from "node:vm"

const source = readFileSync(new URL("../static/offline.js", import.meta.url), "utf8")

function open(store = new Map<string, string>()) {
  const on: Record<string, (() => void)[]> = {}
  const listen = (type: string, fn: () => void) => (on[type] ??= []).push(fn)
  const body: any[] = []
  const element = () => ({ appendChild() {}, setAttribute() {}, addEventListener() {}, remove() {} })
  const page = { reloads: 0, body, fire: (type: string) => (on[type] ?? []).forEach((fn) => fn()) }
  vm.runInNewContext(source, {
    navigator: {
      serviceWorker: {
        controller: {},
        addEventListener: listen,
        register: () => new Promise(() => {}),
      },
    },
    document: {
      body: { dataset: {}, appendChild: (e: unknown) => body.push(e) },
      documentElement: { lang: "en" },
      createElement: element,
      getElementById: () => body[0] ?? null,
      querySelector: () => null,
      addEventListener: listen,
    },
    addEventListener: listen,
    location: { reload: () => page.reloads++ },
    sessionStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
    },
  })
  return page
}

describe("a newer version", () => {
  test("a page just opened reloads into it", () => {
    const page = open()
    page.fire("controllerchange")
    assert.strictEqual(page.reloads, 1)
  })

  test("a page being read gets a button that survives an in-site link", () => {
    const page = open()
    page.fire("wheel")
    page.fire("controllerchange")
    assert.strictEqual(page.reloads, 0)
    assert.strictEqual(page.body.length, 1)
    page.body.length = 0
    page.fire("nav")
    assert.strictEqual(page.body.length, 1)
  })

  test("does not reload over and over", () => {
    const store = new Map<string, string>()
    open(store).fire("controllerchange")
    const again = open(store)
    again.fire("controllerchange")
    assert.strictEqual(again.reloads, 0)
    assert.strictEqual(again.body.length, 1)
  })
})
