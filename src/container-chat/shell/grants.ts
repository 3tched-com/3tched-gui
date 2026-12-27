import { z } from 'zod';
import type { Receipt } from '../door/types';

const surfaces = z.object({ fields: z.object({ ui_surfaces: z.object({ default: z.array(z.object({
  path: z.string(), name: z.string(), schema: z.string(), purpose: z.string()
})) }) }) });
const purpose = z.strictObject({
  grants: z.literal(1), inspect: z.literal('elevation.inspect_grants'), change: z.literal('elevation.change_grant'),
  entries: z.tuple([z.literal('subject'), z.literal('capability'), z.literal('purpose')])
});

export function parseGrantSurface(value: unknown): boolean {
  const found = surfaces.safeParse(value).data?.fields.ui_surfaces.default.filter(s =>
    s.path === '/admin/grants' || s.name === 'grants' || s.schema === 'elevation.grants');
  if (found?.length !== 1) return false;
  const s = found[0];
  if (s.path !== '/admin/grants' || s.name !== 'grants' || s.schema !== 'elevation.grants') return false;
  try { return purpose.safeParse(JSON.parse(s.purpose)).success; } catch { return false; }
}

const revision = z.string().regex(/^[a-f0-9]{64}$/i);
const id = z.string().min(1);
const view = z.strictObject({
  generation: revision, catalog: revision,
  subjects: z.array(z.strictObject({ id, alias: z.string(), groups: z.array(id), direct: z.array(id), editable: z.boolean() })),
  capabilities: z.array(z.strictObject({ id, plugin: id, description: z.string(), purpose: z.string(),
    subsidiary: z.boolean(), delegable: z.boolean() }))
});
export type GrantView = z.infer<typeof view>;
export type GrantSubject = GrantView['subjects'][number];
export type Change = Pick<GrantView, 'generation' | 'catalog'> & { target: string; capability: string; grant: boolean };

function completed(receipt: Receipt) {
  if (receipt.outcome !== 'completed' || receipt.success === false || receipt.error) throw new Error('Unconfirmed receipt');
  const result = receipt.result;
  return result && typeof result === 'object' && 'result' in result ? result.result : result;
}

export function readGrants(receipt: Receipt): GrantView {
  const data = view.parse(completed(receipt));
  const ids = new Set(data.subjects.map(s => s.id));
  if (ids.size !== data.subjects.length || data.subjects.some(s => s.groups.some(g => !ids.has(g)))) {
    throw new Error('Inconsistent grant subjects');
  }
  return data;
}

export function confirmed(receipt: Receipt, change: Change, after: GrantView): boolean {
  const result = z.strictObject({ generation: revision, direct: z.boolean() }).parse(completed(receipt));
  const target = after.subjects.find(s => s.id === change.target);
  return result.generation !== change.generation && result.generation === after.generation && after.catalog === change.catalog &&
    result.direct === change.grant && target?.direct.includes(change.capability) === change.grant;
}

export function assignments(data: GrantView, subject: GrantSubject) {
  const direct = new Set(subject.direct);
  const inherited = new Map<string, string[]>();
  for (const group of data.subjects) {
    if (!subject.groups.includes(group.id)) continue;
    for (const cap of group.direct) {
      const sources = inherited.get(cap) ?? [];
      sources.push(group.id);
      inherited.set(cap, sources);
    }
  }
  const declarations = new Map<string, GrantView['capabilities']>();
  for (const cap of data.capabilities) {
    const entries = declarations.get(cap.id) ?? [];
    entries.push(cap);
    declarations.set(cap.id, entries);
  }
  return [...new Set([...direct, ...inherited.keys(), ...declarations.keys()])].map(id => {
    const entries = declarations.get(id) ?? [];
    return { id, entries, direct: direct.has(id), inherited: inherited.get(id) ?? [],
      editable: subject.editable && (direct.has(id) || entries.some(e => e.delegable)) };
  });
}
