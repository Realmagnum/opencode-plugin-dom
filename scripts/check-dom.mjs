#!/usr/bin/env node
/**
 * Guards the DOM contract for OpenCode Desktop GUI plugins.
 *
 * Two shapes are rejected outright, because they are what froze the renderer:
 *
 * - a raw `new MutationObserver` in plugin source (use `createMutationGate` or
 *   `createAnchor` from `opencode-plugin-dom`, or a registry),
 * - an observer on `document.body`/`document.documentElement` (observe the
 *   container the plugin decorates; the shared primitives filter the batch).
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
const SKIP = new Set(["node_modules", "dist", ".git", "coverage", "test"])
/** The built bundle at a plugin's root is generated from src, which is checked instead. */
const GENERATED = new Set(["gui-experimental.cjs", "gui-experimental.js"])
/** Files that keep the pattern inline on purpose state why in this marker. */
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

    lines.forEach((line, index) => {
      const at = `${relative(process.cwd(), file)}:${index + 1}`

      if (!shared && line.includes("new MutationObserver")) {
        violations.push(`${at}  raw MutationObserver; use createMutationGate/createAnchor`)
      }

      if (/\.observe\(\s*document\.(body|documentElement)/.test(line)) {
        violations.push(`${at}  observes the whole document; observe the decorated container`)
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
