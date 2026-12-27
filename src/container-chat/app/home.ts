import { z } from 'zod';
import type { Spec } from '@json-render/svelte';
import type { Candidate } from './gallery';

const identifier = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/u);
const surface = z.object({ name: identifier, schema: identifier, path: z.string().startsWith('/'), purpose: z.string().trim().min(1) });
export type WorkspaceSurface = Pick<z.infer<typeof surface>, 'name' | 'schema' | 'path'>;
const surfaces = z.object({ fields: z.object({ ui_surfaces: z.object({ default: z.array(z.unknown()) }) }) });
const profile = z.object({ fields: z.object({ chat_canvas_profile: z.object({ default: z.object({
  evidence: z.object({ profile_sha256: z.string().regex(/^[0-9a-f]{64}$/u) })
}) }) }) });

// Only Session.run's pinned schema branch calls these. Never expose a purpose
// body (which may describe operations) to a generated spec or a chat request.
export function parseWorkspaceSurfaces(value: unknown): WorkspaceSurface[] {
  const available = new Map<string, WorkspaceSurface | null>();
  for (const raw of surfaces.safeParse(value).data?.fields.ui_surfaces.default ?? []) {
    const parsed = surface.safeParse(raw);
    if (!parsed.success) continue;
    const { name, schema, path } = parsed.data;
    available.set(name, available.has(name) ? null : { name, schema, path });
  }
  return [...available.values()].filter((item): item is WorkspaceSurface => item !== null);
}

export function parseCanvasPin(value: unknown) {
  return profile.safeParse(value).data?.fields.chat_canvas_profile.default.evidence.profile_sha256;
}

const reserved = /^(?:tracked-|receipt(?:[-_]|$))/iu;

// turn_view.rs reserves tracked-* for the bridge's audit presentation. Only
// the first child of a completed [drawing, tracked-calls] turn is authored.
// Build a fresh element index so neither an orphan nor a receipt sibling can
// enter the gallery, the generated Svelte artifact, or a saved home.
export function turnDrawing(turn: Spec): Spec | undefined {
  const wrapper = turn.elements['tracked-turn'];
  const calls = turn.elements['tracked-calls'];
  if (turn.root !== 'tracked-turn' || wrapper?.type !== 'Stack' || wrapper.children?.length !== 2 ||
      wrapper.children[1] !== 'tracked-calls' || calls?.type !== 'Card' || !calls.children?.length ||
      !calls.children.every((id, i) => id === `tracked-call-${i}` && turn.elements[id]?.type === 'Card')) return;

  const root = wrapper.children[0];
  const pending = [root];
  const elements: Spec['elements'] = Object.create(null);
  while (pending.length) {
    const id = pending.pop()!;
    if (typeof id !== 'string' || reserved.test(id) || !Object.hasOwn(turn.elements, id) || Object.hasOwn(elements, id)) return;
    const element = turn.elements[id];
    if (element.type === 'ReceiptCard') return;
    elements[id] = element;
    if (element.children) pending.push(...element.children);
  }
  return { root, elements };
}

// Keep the sealed pointer itself, never a value read from the current feed.
const encoder = new TextEncoder();
function readOnly(value: unknown): boolean {
  if (!value || typeof value !== 'object') return true;
  if ('$state' in value && Object.hasOwn(value, '$state')) {
    const path = value.$state;
    return Object.keys(value).length === 1 && typeof path === 'string' && path.startsWith('/plugins/') &&
      path.length > '/plugins/'.length && encoder.encode(path).length <= 512 && !/\p{Cc}/u.test(path);
  }
  return Object.entries(value).every(([key, child]) => !key.startsWith('$') && !(key === 'src' && child) &&
    !/^(?:receipt|ledger|trace|tool_results?|capabilities|held_capabilities|__proto__|constructor|prototype)$/iu.test(key) && readOnly(child));
}

export function admittedHome(item: Candidate, pin: string, preview: (spec: Spec) => boolean): Spec {
  const spec = item.spec;
  if (!pin || item.profile_sha256 !== pin || !item.content_hash || !item.spec_hash || !spec?.elements?.[spec.root] ||
      Object.keys(spec).some(key => key !== 'elements' && key !== 'root') || !preview(spec) ||
      Object.entries(spec.elements).some(([id, element]) => reserved.test(id) || element.type === 'ReceiptCard' ||
        Object.keys(element).some(key => key !== 'type' && key !== 'props' && key !== 'children') ||
        !readOnly(element.props))) throw new Error('Home requires a read-only drawing admitted by the current chat catalog.');
  return spec;
}
