import test from "node:test"
import assert from "node:assert/strict"
import { touches } from "../src/index.ts"

type FakeRecord = { type: string; target: unknown; addedNodes: unknown[]; removedNodes: unknown[] }

const record = (target: unknown, added: unknown[] = [], removed: unknown[] = []): FakeRecord => ({
  type: "childList",
  target,
  addedNodes: added,
  removedNodes: removed,
})

const run = (records: FakeRecord[], node?: unknown, container?: unknown) =>
  touches(records as never, node as never, container as never)

const container = (inner: unknown) => ({ contains: (target: unknown) => target === inner })

test("an unrelated batch is not relevant", () => {
  assert.equal(run([record({ id: "timeline" })], { id: "node" }, container({ id: "other" })), false)
})

test("a target inside the container is relevant", () => {
  const inner = { id: "inner" }
  assert.equal(run([record(inner)], undefined, container(inner)), true)
})

test("the container itself as target is relevant", () => {
  const box = { id: "box" }
  assert.equal(run([record(box)], undefined, box), true)
})

test("adding the anchored node is relevant", () => {
  const node = { id: "node" }
  assert.equal(run([record({ id: "other" }, [node])], node, container({ id: "unrelated" })), true)
})

test("removing the container is relevant", () => {
  const box = { id: "box", contains: () => false }
  assert.equal(run([record({ id: "parent" }, [], [box])], { id: "node" }, box), true)
})

test("an attribute record is relevant", () => {
  assert.equal(run([{ ...record({ id: "x" }), type: "attributes" }], { id: "node" }, container({ id: "y" })), true)
})
