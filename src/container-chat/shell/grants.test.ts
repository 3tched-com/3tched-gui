import { expect, it } from 'vitest';
import { assignments, confirmed, parseGrantSurface, readGrants } from './grants';

const purpose = { grants: 1, inspect: 'elevation.inspect_grants', change: 'elevation.change_grant', entries: ['subject', 'capability', 'purpose'] };
const surface = { path: '/admin/grants', name: 'grants', schema: 'elevation.grants', purpose: JSON.stringify(purpose) };
const schema = (...items: unknown[]) => ({ fields: { ui_surfaces: { default: items } } });
const generation = 'a'.repeat(64);
const catalog = 'b'.repeat(64);
const revision = 'c'.repeat(64);
const data = { generation, catalog, subjects: [
  { id: 'alice', alias: 'Alice', groups: ['$GUEST'], direct: ['view', 'obsolete'], editable: true },
  { id: '$GUEST', alias: '', groups: [], direct: ['view'], editable: false }
], capabilities: [
  { id: 'view', plugin: 'documents', description: 'Read documents', purpose: 'documents', subsidiary: true, delegable: true },
  { id: 'edit', plugin: 'documents', description: 'Edit documents', purpose: 'documents', subsidiary: false, delegable: false }
] };

it('rejects duplicate or redirected grant controls', () => {
  expect(parseGrantSurface(schema(surface))).toBe(true);
  expect(parseGrantSurface(schema(surface, surface))).toBe(false);
  expect(parseGrantSurface(schema({ ...surface, purpose: JSON.stringify({ ...purpose, change: 'other.write' }) }))).toBe(false);
  expect(parseGrantSurface(schema({ ...surface, schema: 'other' }))).toBe(false);
});

it('distinguishes inherited, direct, retired and nondelegable capabilities', () => {
  const view = readGrants({ outcome: 'completed', result: { result: data } });
  const rows = assignments(view, view.subjects[0]);
  expect(rows.find(r => r.id === 'view')).toMatchObject({ direct: true, inherited: ['$GUEST'], editable: true });
  expect(rows.find(r => r.id === 'obsolete')).toMatchObject({ direct: true, entries: [], editable: true });
  expect(rows.find(r => r.id === 'edit')?.editable).toBe(false);
  expect(assignments(view, view.subjects[1]).some(r => r.editable)).toBe(false);
  expect(() => readGrants({ outcome: 'refused', result: data })).toThrow();
  expect(() => readGrants({ outcome: 'completed', result: { ...data, subjects: [data.subjects[0]] } })).toThrow();
});

it('requires a completed receipt and the matching published generation, not a local toggle', () => {
  const change = { generation, catalog, target: 'alice', capability: 'view', grant: false };
  const receipt = { outcome: 'completed', result: { generation: revision, direct: false } };
  const after = { ...data, generation: revision, subjects: [{ ...data.subjects[0], direct: ['obsolete'] }, data.subjects[1]] };
  expect(confirmed(receipt, change, after)).toBe(true);
  expect(confirmed(receipt, change, data)).toBe(false);
  expect(confirmed(receipt, change, { ...data, generation: revision })).toBe(false);
  expect(() => confirmed({ ...receipt, outcome: 'outcome_unknown' }, change, after)).toThrow();
  expect(assignments(after, after.subjects[0]).find(r => r.id === 'view')).toMatchObject({ direct: false, inherited: ['$GUEST'] });
});
