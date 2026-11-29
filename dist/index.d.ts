/**
 * DOM adaptation primitives for OpenCode Desktop GUI plugins.
 *
 * The GUI SDK covers most surfaces with registries (`Slot`, `SettingsPage`,
 * `TitlebarItem`, `ComposerPill`, …). The few surfaces it has no slot for — a
 * session row's trailing cluster, a stamp inside a tab link — are reached by
 * appending nodes to the host's DOM. Doing that well is the same problem every
 * time:
 *
 * - a `MutationObserver` on the whole document wakes on every streamed token,
 * - a full `querySelectorAll` inside the callback melts the renderer,
 * - inserting the node is itself a mutation, so an unfiltered callback loops,
 * - the layout is replaced on route changes, so the node must be re-attached.
 *
 * These two primitives answer the two shapes of that problem:
 *
 * - {@link createMutationGate}: "run my whole pass, but only when a mutation
 *   can actually change what I draw, at most once per interval".
 * - {@link createAnchor}: "keep one node at a remembered place, and look the
 *   place up again only when it is gone".
 *
 * Both are plain DOM, own no state outside the call, and return `stop()`, so a
 * plugin wires them to `onCleanup`/its setup cleanup.
 */
/** Where an anchored node belongs: a container and the sibling it goes before. */
export interface AnchorSlot {
    readonly container: HTMLElement;
    /** The node to insert before, or `null` to append. */
    readonly before: Element | null;
}
/** Handle returned by {@link createMutationGate}. */
export interface MutationGate {
    /** Request a pass. Coalesced into one frame and throttled to `interval`. */
    schedule(): void;
    /** Run now, ignoring the throttle, unless stopped or the document is hidden. */
    flush(): void;
    /** Disconnect the observer and drop scheduled work. */
    stop(): void;
}
export interface MutationGateOptions {
    /** The pass. Runs at most once per `interval`, and never while the document is hidden. */
    run(): void;
    /**
     * Whether a batch can change what `run` draws. Returning false skips the batch
     * without scheduling anything: this is what keeps streaming text from waking
     * a pass that only cares about rows.
     */
    relevant?(records: readonly MutationRecord[]): boolean;
    /** Minimum milliseconds between passes. Defaults to 250. */
    interval?: number;
    /**
     * Observe attribute changes too, because a state the pass reads lives in an
     * attribute (`data-status`, `data-unread`, `lang`, …) rather than in markup
     * that is added or removed. Pass a list to receive only those attributes.
     * Defaults to false, which keeps a streaming page quiet.
     */
    attributes?: boolean | readonly string[];
    /** The element to observe. Defaults to the document element. */
    observe?: Element;
    /** The document to read `hidden` from. Defaults to the global one. */
    document?: Document;
}
/** Handle returned by {@link createAnchor}. */
export interface Anchor {
    /** Request a check. Coalesced into one microtask. */
    schedule(): void;
    /** Check now; useful after a setting changed the node's content. */
    refresh(): void;
    /** Disconnect the observer, cancel timers and frames, and forget the slot. */
    stop(): void;
}
export interface AnchorOptions {
    /** The node to keep in place. Read on every check, because the host may recreate it. */
    node(): Node | null | undefined;
    /** Locate the slot. Called only when the remembered slot is gone. */
    find(): AnchorSlot | null;
    /** Insert the node into the slot. Runs only when it is not already there. */
    place(slot: AnchorSlot): void;
    /**
     * Whether a batch can move the node or its slot. Defaults to: the node, its
     * slot container, or anything inside that container.
     */
    relevant?(records: readonly MutationRecord[], slot: AnchorSlot | undefined, node: Node | null | undefined): boolean;
    /** Minimum milliseconds between layout lookups while `find` returns null. Defaults to 500. */
    interval?: number;
    /** The element to observe. Defaults to the document element. */
    observe?: Element;
    /** The document to own the observer. Defaults to the global one. */
    document?: Document;
}
/** True when a record touches the node, its container, or the container's subtree. */
export declare function touches(records: readonly MutationRecord[], node: Node | null | undefined, container?: Element): boolean;
/**
 * Runs `run` on mutation, but only for batches `relevant` accepts and at most
 * once per `interval`. Skipping while hidden keeps a background window from
 * walking its DOM.
 */
export declare function createMutationGate(options: MutationGateOptions): MutationGate;
/**
 * Keeps one node in a host-rendered slot. A route or layout change rebuilds the
 * header, so the node is re-attached instead of being inserted once; while the
 * remembered slot still hosts it, a check costs a few property reads and no
 * query.
 */
export declare function createAnchor(options: AnchorOptions): Anchor;
