import { defineCatalog } from '@json-render/core';
import { schema } from '@json-render/svelte';
import { z } from 'zod';
import type { SealedAction } from '../canvas/actions';

/** Runtime catalog from this container's json_render.list_components receipt. */
export interface SealedComponent {
  name: string;
  category?: string;
  props_schema: unknown;
  slots?: string[];
  events?: string[];
  description?: string;
}

export interface SealedCatalogData {
  components: Record<string, { props: z.ZodType; slots: string[]; events: string[]; description: string }>;
  actions: Record<string, { params: z.ZodType; description: string }>;
}

export function catalogFromSealed(components: SealedComponent[], declarations: SealedAction[] = []) {
  const entries: SealedCatalogData['components'] = Object.create(null);
  for (const c of components) {
    if (!c?.name || typeof c.name !== 'string') continue;
    entries[c.name] = {
      props: z.fromJSONSchema(c.props_schema as Parameters<typeof z.fromJSONSchema>[0]),
      slots: Array.isArray(c.slots) ? c.slots : [],
      events: Array.isArray(c.events) ? c.events : [],
      description: typeof c.description === 'string' ? c.description : ''
    };
  }
  const actions: SealedCatalogData['actions'] = Object.create(null);
  for (const action of declarations) {
    if (!action?.name || !action.params_schema) continue;
    actions[action.name] = {
      params: z.fromJSONSchema(action.params_schema as Parameters<typeof z.fromJSONSchema>[0]),
      description: action.description ?? ''
    };
  }
  return defineCatalog(schema, { components: entries, actions });
}
