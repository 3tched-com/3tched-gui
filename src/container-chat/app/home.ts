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

// Home is a static drawing, not a replay of a conversation, a feed binding,
// an application action, or a compiled gallery artifact. The gallery owner has
// already checked the complete drawing against the pinned chat Canvas profile.
function literal(value: unknown): boolean {
  if (!value || typeof value !== 'object') return true;
  return Object.entries(value).every(([key, child]) => !key.startsWith('$') && !(key === 'src' && child) &&
    !/^(?:receipt|ledger|trace|tool_results?|capabilities|held_capabilities|__proto__|constructor|prototype)$/iu.test(key) && literal(child));
}

export function admittedHome(item: Candidate, pin: string, preview: (spec: Spec) => boolean): Spec {
  const spec = item.spec;
  if (!pin || item.profile_sha256 !== pin || !item.content_hash || !item.spec_hash || !spec?.elements?.[spec.root] ||
      Object.keys(spec).some(key => key !== 'elements' && key !== 'root') || !preview(spec) ||
      Object.values(spec.elements).some(element => element.type === 'ReceiptCard' ||
        Object.keys(element).some(key => key !== 'type' && key !== 'props' && key !== 'children') ||
        !literal(element.props))) throw new Error('Home requires a static drawing admitted by the current chat catalog.');
  return spec;
}
