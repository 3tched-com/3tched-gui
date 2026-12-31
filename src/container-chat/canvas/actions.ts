import type { ActionBinding, Spec } from '@json-render/svelte';
import type { SealedCatalogData } from '../catalog/sealed-catalog';
import type { Receipt } from '../door/types';
import { isLocalPath } from './registry/feed-path';

export interface SealedAction {
  name: string;
  params_schema?: unknown;
  description?: string;
}

export type InvokePlugin = (plugin: string, method: string, args: Record<string, unknown>) => Promise<Receipt>;

export function isInvocation(params: Record<string, unknown>): params is {
  plugin: string; method: string; arguments: Record<string, unknown>; resultStatePath?: string;
} {
  return typeof params.plugin === 'string' && !!params.plugin.trim() &&
    typeof params.method === 'string' && !!params.method.trim() &&
    // Grant changes and promotion have separate, trusted admission paths.
    !(params.plugin === 'elevation' && params.method === 'change_grant') &&
    !(params.plugin === 'json_render' && ['promote_candidate', 'get_generator_context', 'set_generator_context'].includes(params.method)) &&
    !!params.arguments && typeof params.arguments === 'object' && !Array.isArray(params.arguments) &&
    !Object.keys(params.arguments).some(key => key.startsWith('$')) &&
    (params.resultStatePath === undefined || isLocalPath(params.resultStatePath));
}

/** A field nobody filled in is not a value. Leave it out of the call, so an
 * untouched optional field cannot overwrite something and a missing required
 * one is named by the method's own contract. */
export function filledArguments(fields: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(fields)
    .filter(([, value]) => value !== '' && value !== undefined)
    .map(([key, value]) => [key, value && typeof value === 'object' && !Array.isArray(value)
      ? filledArguments(value as Record<string, unknown>) : value]));
}

/** The Svelte renderer resolves a top-level $item action parameter as a binding
 * path. A setState value needs the row's data, as nested prop expressions do.
 * Keep this adapter at render time; never modify a saved or streamed spec. */
export function normalizeSetState(binding: ActionBinding): ActionBinding {
  const value = binding.params?.value;
  if (binding.action !== 'setState' || !value || typeof value !== 'object' || !('$item' in value)) return binding;
  return { ...binding, params: { ...binding.params, value: { $cond: true, $then: value, $else: null } } };
}

/** JsonUIProvider dispatches built-ins *before* consulting custom handlers. Admit
 * each event against both receipts first, including on saved/gallery drawings.
 * Never give an unsealed built-in, watcher or action chain to the provider. */
export function admitActions(
  spec: Spec, { components, actions }: SealedCatalogData, canInvoke: boolean
): Spec {
  let elements: Spec['elements'] | undefined;
  for (const [id, element] of Object.entries(spec.elements)) {
    if (!element.on && !element.watch) continue;
    const events = components[element.type]?.events;
    const on: Record<string, ActionBinding> = {};
    let normalized = false;
    for (const [event, binding] of Object.entries(element.on ?? {})) {
      if (!events?.includes(event) || Array.isArray(binding) || !binding?.params ||
          binding.onSuccess || binding.onError || binding.confirm) continue;
      const p = binding.params;
      if (!actions[binding.action]?.params.safeParse(p).success) continue;
      switch (binding.action) {
        case 'setState':
          if (isLocalPath(p.statePath) && Object.hasOwn(p, 'value')) {
            on[event] = normalizeSetState(binding);
            normalized ||= on[event] !== binding;
          }
          break;
        case 'invokePlugin':
          if (canInvoke && event === 'press' && (element.type === 'Button' || element.type === 'applicationButton') &&
              isInvocation(p)) on[event] = binding;
          break;
      }
    }
    if (normalized || element.watch || Object.keys(on).length !== Object.keys(element.on ?? {}).length) {
      elements ??= { ...spec.elements };
      elements[id] = { ...element, watch: undefined, on };
    }
  }
  return elements ? { ...spec, elements } : spec;
}
