#!/usr/bin/env node
/**
 * Guards the DOM contract for OpenCode Desktop GUI plugins.
 *
 * Three shapes are rejected outright, because each one is a bug that already
 * happened:
 *
 * - a raw `new MutationObserver` in plugin source (use `createMutationGate` or
 *   `createAnchor` from `opencode-plugin-dom`, or a registry) — froze the
 *   renderer, 14-20 November 2026;
 * - an observer on `document.body`/`document.documentElement` (observe the
 *   container the plugin decorates; the shared primitives filter the batch);
 * - moving a **host-owned** node into another container (`appendChild` /
 *   `insertBefore` of a node that came from a query) — crashed the renderer
 *   with `NotFoundError: insertBefore` out of the host's keyed `For`,
 *   OpenCode Desktop 2.4.2, 29 November 2026. Reorder with `order` +
 *   `display:contents` instead; only your own nodes may be moved.
 *
 * Usage: node scripts/check-dom.mjs <plugin-directory> [...]
 * Exits 1 and lists every violation.
 */
import { readdir, readFile, stat } from "node:fs/promises"
import { join, relative } from "node:path"

const ROOTS = process.argv.slice(2)

if (ROOTS.length === 0) {
  console.error("usage: node scripts/check-dom.mjs <plugin-directory> [...]")
  process.exit(2)
}

const SOURCE = /\.(ts|tsx|js|cjs|mjs)$/
/** A node obtained from the document rather than built here: the host owns it. */
const FOREIGN_SOURCE = String.raw`(?:querySelector|querySelectorAll|children|childNodes|closest|parentElement|firstElementChild|lastElementChild|getElementsBy)\b`
/**
 * Names bound to a node that came out of the document, in any form the host
 * hands them over: direct, `Array.from(…)`, spread, or a `.map(…)`.
 */
const FOREIGN_BIND = new RegExp(
  String.raw`(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:Array\s*\.\s*from|\[\s*\.\s*\.\s*\])?\s*[^;\n=]*?${FOREIGN_SOURCE}` +
    String.raw`|\bfor\s*\(\s*(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s+of\s+[^;\n]*?${FOREIGN_SOURCE}`,
  "g",
)
/** `for (const row of rows)` — a loop variable of something the host handed over. */
const FOREIGN_ITER = /\bfor\s*\(\s*(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s+of\s+([A-Za-z_$][\w$]*)\s*\)?/g
/** Re-parenting calls; the first argument is the node that moves. */
const MOVE_NAMES = ["appendChild", "insertBefore", "append", "prepend", "replaceChildren", "before", "after"]
const MOVE = new RegExp(String.raw`\.(${MOVE_NAMES.join("|")})\(\s*([A-Za-z_$][\w$]*)\s*[,)]`, "g")

const SKIP = new Set(["node_modules", "dist", ".git", "coverage", "test"])
/** The built bundle at a plugin's root is generated from src, which is checked instead. */
const GENERATED = new Set(["gui-experimental.cjs", "gui-experimental.js"])
/** Files that keep a pattern inline on purpose state why in this marker. */
const EXCEPTION = "dom-contract-exception"

async function* walk(directory) {
  let entries

  try {
    entries = await readdir(directory, { withFileTypes: true })
  } catch {
    return
  }

  for (const entry of entries) {
    if (SKIP.has(entry.name)) continue

    const path = join(directory, entry.name)

    if (entry.isDirectory()) yield* walk(path)
    else if (SOURCE.test(entry.name) && !GENERATED.has(entry.name)) yield path
  }
}

const violations = []

for (const root of ROOTS) {
  const info = await stat(root).catch(() => undefined)

  if (!info?.isDirectory()) {
    console.error(`not a directory: ${root}`)
    process.exit(2)
  }

  for await (const file of walk(root)) {
    const text = await readFile(file, "utf8")
    const shared = text.includes("opencode-plugin-dom") || text.includes(EXCEPTION)
    const lines = text.split("\n")

    // Names this file got out of the document: those nodes belong to the host.
    const foreign = new Set()

    // A name this file ever builds with createElement/cloneNode is treated as
    // the plugin's own, even where the same name is also read back out of the
    // document: this checker is a lint, and a false alarm on every pass is worse
    // than missing a re-query of a node the plugin first made itself.
    const ours = new Set([...text.matchAll(/(?:(?:const|let|var)\s+)?([A-Za-z_$][\w$]*)\s*=[^;\n]*(?:createElement|cloneNode)/g)].map((m) => m[1]))

    for (const match of text.matchAll(FOREIGN_BIND)) {
      const name = match[1] ?? match[2]

      if (!ours.has(name)) foreign.add(name)
    }

    // Loop variables of a foreign collection are foreign too; `rows` → `row` →
    // `row.firstElementChild` chains, so grow the set until it stops changing.
    for (let grew = true; grew; ) {
      grew = false

      for (const [, name, source] of text.matchAll(FOREIGN_ITER)) {
        if (ours.has(name) || foreign.has(name) || !foreign.has(source)) continue
        foreign.add(name)
        grew = true
      }
    }

    for (const name of ours) foreign.delete(name)

    lines.forEach((line, index) => {
      const at = `${relative(process.cwd(), file)}:${index + 1}`

      if (!shared && line.includes("new MutationObserver")) {
        violations.push(`${at}  raw MutationObserver; use createMutationGate/createAnchor`)
      }

      if (/\.observe\(\s*document\.(body|documentElement)/.test(line)) {
        violations.push(`${at}  observes the whole document; observe the decorated container`)
      }

      if (line.includes(EXCEPTION)) return

      for (const [, method, name] of line.matchAll(MOVE)) {
        if (!foreign.has(name)) continue
        if (/^\s*(?:const|let|var)\s+/.test(line) && /createElement|cloneNode/.test(line)) continue // ours
        violations.push(`${at}  moves host node \`${name}\` with .${method}(); the host's keyed list keeps its own references — reorder with order/display:contents instead`)
      }
    })
  }
}

if (violations.length > 0) {
  console.error(`DOM contract: ${violations.length} violation(s)\n`)
  for (const violation of violations) console.error(`  ${violation}`)
  process.exit(1)
}

console.log(`DOM contract: ${ROOTS.length} plugin(s) clean`)
