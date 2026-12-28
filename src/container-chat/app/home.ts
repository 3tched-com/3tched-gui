import { z } from 'zod';
import type { Spec } from '@json-render/svelte';
import type { Candidate } from './gallery';

const identifier = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/u);
const surface = z.object({ name: identifier, schema: identifier, path: z.string().startsWith('/'), purpose: z.string().trim().min(1) });
const canvasPurpose = z.strictObject({
  canvas: z.literal(1), goal: z.string().trim().min(1),
  structure: z.array(z.string().trim().min(1)).min(1), reads: z.array(identifier)
});
export type WorkspaceSurface = Pick<z.infer<typeof surface>, 'name' | 'schema' | 'path'> & { canvas: boolean };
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
    let canvas = false;
    try {
      canvas = canvasPurpose.safeParse(JSON.parse(parsed.data.purpose)).success;
    } catch {
      // Host controls can declare a non-JSON purpose, e.g. the gallery.
    }
    available.set(name, available.has(name) ? null : { name, schema, path, canvas });
  }
  return [...available.values()].filter((item): item is WorkspaceSurface => item !== null);
}

export function parseCanvasPin(value: unknown) {
  return profile.safeParse(value).data?.fields.chat_canvas_profile.default.evidence.profile_sha256;
}

const reserved = /^(?:tracked-|receipt(?:[-_]|$))/iu;

// Fixed shell navigation is derived only from controls available on this mount.
export function workspaceFrame(title: string, links: { id: string; label?: string; href: string }[]): Spec {
  const children = ['title'];
  const elements: Spec['elements'] = {
    root: { type: 'Stack', props: { direction: 'vertical', gap: 'md', align: 'stretch', justify: 'start' }, children },
    title: { type: 'Heading', props: { text: title, level: 'h2' } },
  };
  for (const [index, link] of links.entries()) {
    const key = 'link-' + index;
    children.push(key);
    elements[key] = { type: 'Link', props: { label: link.label ?? link.id, href: link.href } };
  }
  return { root: 'root', elements };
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
