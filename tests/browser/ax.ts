/// <reference types="@vitest/browser-playwright" />
import { cdp } from 'vitest/browser';

/**
 * What assistive technology receives — read from Chromium's own accessibility tree over CDP, not from
 * the DOM. Role, `aria-*` and focus asserted on elements say what we *wrote*; this says what the
 * browser *exposes*, after shadow-DOM boundaries, `aria-activedescendant` resolution and name
 * computation. It still does not say what a given screen reader *speaks*.
 */
export interface AxNode {
  role: string;
  name: string;
  description: string;
  props: Record<string, unknown>;
}

export interface RawAxNode {
  nodeId: string;
  ignored?: boolean;
  role?: { value: string };
  name?: { value: string };
  description?: { value: string };
  /** The node's current value (a progressbar's or slider's `valuenow`) — CDP carries it here, not among `properties`. */
  value?: { value: unknown };
  backendDOMNodeId?: number;
  properties?: { name: string; value: { value: unknown; relatedNodes?: { backendDOMNodeId: number }[] } }[];
}

/**
 * Chromium hands some string *properties* back as UTF-8 bytes read as Latin-1 — `roledescription="슬라이드"` arrives as
 * `ì¬ë¼ì´ë`, while the node's name in the same tree is intact (measured on a plain HTML attribute, so it is the transport,
 * not the component). Re-decode only when every code unit is a byte and the bytes are valid UTF-8 — ASCII is unchanged and
 * a genuine Latin-1 string (`é` alone is not valid UTF-8) is left as it is.
 */
export function axString(value: unknown): unknown {
  if (typeof value !== 'string' || ![...value].some((c) => c >= '') || [...value].some((c) => c > 'ÿ')) return value;
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(value, (c) => c.charCodeAt(0)));
  } catch {
    return value;
  }
}

/** A property of a raw node, re-decoded (see `axString`). */
export const axProp = (n: RawAxNode, name: string): unknown =>
  axString(n.properties?.find((p) => p.name === name)?.value.value);

const toNode = (n: RawAxNode): AxNode => ({
  role: n.role?.value ?? '',
  name: n.name?.value ?? '',
  description: n.description?.value ?? '',
  props: Object.fromEntries((n.properties ?? []).map((p) => [p.name, axString(p.value.value)])),
});

/** The accessibility tree of the frame this test runs in (the CDP session is attached to the top page). */
export async function axTree(): Promise<RawAxNode[]> {
  const session = cdp();
  await session.send('Accessibility.enable');
  const { frameTree } = (await session.send('Page.getFrameTree')) as { frameTree: FrameTree };
  const frameId = findFrame(frameTree, location.href);
  const { nodes } = (await session.send('Accessibility.getFullAXTree', frameId ? { frameId } : {})) as { nodes: RawAxNode[] };
  return nodes;
}

interface FrameTree { frame: { id: string; url: string }; childFrames?: FrameTree[] }
function findFrame(tree: FrameTree, url: string): string | undefined {
  if (tree.frame.url === url) return tree.frame.id;
  for (const child of tree.childFrames ?? []) {
    const id = findFrame(child, url);
    if (id) return id;
  }
  return undefined;
}

/**
 * The node a screen reader treats as current: the focused node, or — when the focused node points
 * at another with `aria-activedescendant` — that node. `null` when nothing in the frame has focus.
 */
export async function axActive(): Promise<AxNode | null> {
  const nodes = await axTree();
  // The document itself reports `focused` whenever the frame has focus — the current node is the focused one below it.
  const focused = nodes.find(
    (n) => !n.ignored && !/WebArea$/.test(n.role?.value ?? '') && n.properties?.some((p) => p.name === 'focused' && p.value.value === true),
  );
  if (!focused) return null;
  const desc = focused.properties?.find((p) => p.name === 'activedescendant')?.value.relatedNodes?.[0];
  if (desc) {
    const target = nodes.find((n) => n.backendDOMNodeId === desc.backendDOMNodeId);
    if (target) return toNode(target);
  }
  return toNode(focused);
}

/** The first non-ignored node with this role. */
export async function axFirst(role: string): Promise<AxNode | null> {
  const n = (await axTree()).find((x) => !x.ignored && x.role?.value === role);
  return n ? toNode(n) : null;
}
