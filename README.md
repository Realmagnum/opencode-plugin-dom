# opencode-plugin-dom

DOM adaptation primitives for OpenCode Desktop GUI plugins.

The GUI SDK covers most surfaces with registries (`Slot`, `SettingsPage`,
`TitlebarItem`, `ComposerPill`, …). A few surfaces have no slot: a session row's
trailing cluster, a stamp inside a tab link, a switch beside the sidebar toggle.
Reaching those means appending nodes to the host's DOM, and doing it badly is
what froze the renderer: a document-wide `MutationObserver` plus a full
`querySelectorAll` per batch, multiplied by every installed plugin.

These primitives make the well-behaved version the easy one.

## `createMutationGate({ run, relevant, interval, attributes })`

Runs a whole-document pass only when a batch can change what it draws, and at
most once per interval. Returns `{ schedule, flush, stop }`.

```ts
const gate = createMutationGate({
  run: () => render(),
  interval: 250,
  // State that lives in an attribute needs attributes observed; list the few.
  attributes: ["data-status", "data-unread"],
  // Only rows and chrome this plugin decorates wake a pass: streamed text does not.
  relevant: (records) => records.some((record) => canChangeRows(record)),
})

gate.schedule()
onCleanup(() => gate.stop())
```

It skips while `document.hidden`, coalesces a burst into one `requestAnimationFrame`,
and drops a pass whose interval has not elapsed. Attribute observation is off by
default and expects the same `relevant` filter the child-list batches get.

## `createAnchor({ node, find, place, relevant, interval })`

Keeps one node in a host-rendered slot. While the remembered slot still hosts
the node, a check is a few property reads; the layout is looked up again only
when the node or its container is gone, and while nothing is found the anchor
backs off to one probe per `interval` instead of scanning on every batch.

```ts
const anchor = createAnchor({
  node: () => button,
  find: () => {
    const header = document.querySelector('[data-slot="sidebar-header"]')
    return header ? { container: header, before: header.firstElementChild } : null
  },
  place: ({ container, before }) => container.insertBefore(button, before),
})

anchor.schedule()
onCleanup(() => anchor.stop())
```

## Rules a caller still owns

- Create both inside the plugin's `setup` (or a `createKeyed` run) and stop them
  in `onCleanup`: they own an observer and timers.
- Make `place` idempotent and touch an attribute only when its value changed,
  so writing does not wake the observer into a loop.
- Mark injected nodes with your own `data-<plugin>-kind` attribute; never depend
  on host class names where a `data-slot` exists.
- Prefer a registry when one exists. These primitives are for the gaps.
