<script lang="ts">
  import Busy from '../shell/Busy.svelte';
  import { createStateStore } from '@json-render/core';
  import { defineRegistry, JsonUIProvider, Renderer, type Spec } from '@json-render/svelte';
  import { onDestroy, setContext, untrack } from 'svelte';
  import { sameJson } from '../../chat/mounted-catalog-contract';
  import { catalogFromSealed, type SealedComponent } from '../catalog/sealed-catalog';
  import { withComicComponents } from '../catalog/comic-components';
  import { stripCapabilities } from '../catalog/runnable';
  import { ReceiptError } from '../door/types';
  import { admitActions, filledArguments, isInvocation, type InvokePlugin, type SealedAction } from './actions';
  import { withLocalTimes } from './local-times';
  import { comicComponents } from './registry';
  import { isLocalPath } from './registry/feed-path';
  import { workspaceNavigation, type WorkspaceNavigation } from './registry/Link.svelte';
  import './forma.css';

  let {
    spec = null, components = [], actions = [], feeds = {}, invokePlugin,
    label = 'Canvas', compact = false, forma = false, navigation
  }: {
    spec?: Spec | null; components?: SealedComponent[]; actions?: SealedAction[];
    feeds?: Record<string, unknown>; invokePlugin?: InvokePlugin;
    label?: string; compact?: boolean; forma?: boolean; navigation?: WorkspaceNavigation;
  } = $props();

  setContext(workspaceNavigation, () => navigation);

  // One backing store per drawing. The shell replaces it between turns. During
  // streaming, apply changed seeds only; don't reset edits on every layout patch.
  let seeds = untrack(() => spec?.state ?? {});
  const backing = createStateStore({ ...seeds, plugins: untrack(() => feeds) });
  const store: typeof backing = {
    ...backing,
    set(path, value) { if (isLocalPath(path)) backing.set(path, value); },
    update(updates) {
      backing.update(Object.fromEntries(Object.entries(updates).filter(([path]) => isLocalPath(path))));
    }
  };
  $effect(() => {
    const next = spec?.state ?? {};
    if (next === seeds) return;
    const updates: Record<string, unknown> = {};
    for (const key of new Set([...Object.keys(seeds), ...Object.keys(next)])) {
      if (!sameJson(seeds[key], next[key])) updates[`/${key.replaceAll('~', '~0').replaceAll('/', '~1')}`] = next[key];
    }
    seeds = next;
    store.update(updates);
  });
  // Only the feed owner can replace this branch. Object paths such as / and
  // /a/b are literal keys; flattening would lose them and tombstone semantics.
  $effect(() => { backing.set('/plugins', feeds); });

  const all = $derived(components.length ? withComicComponents(components) : []);
  const catalog = $derived(catalogFromSealed(all, actions));
  const registry = $derived.by(() => {
    if (!all.length) return null;
    const implemented = Object.fromEntries(Object.entries(comicComponents).filter(([name]) => Object.hasOwn(catalog.data.components, name)));
    return defineRegistry(catalog, { components: implemented as never }).registry;
  });
  const drawing = $derived(spec && withLocalTimes(admitActions(spec, catalog.data, !!invokePlugin)));
  const unavailable = $derived(registry && drawing && Object.values(drawing.elements).some(el => !Object.hasOwn(registry, el.type)));

  let pending = $state(false);
  let error = $state('');
  let notice = $state('');
  let disposed = false;
  onDestroy(() => { disposed = true; });

  // Only Button's trusted press can emit this event. Admission and execution
  // remain with the shell's caller-bound door. Never retry an uncertain write.
  const handlers = {
    async invokePlugin(params: Record<string, unknown>) {
      const invoke = invokePlugin;
      if (pending || disposed || !invoke) return;
      const action = catalog.data.actions.invokePlugin;
      if (!action?.params.safeParse(params).success || !isInvocation(params)) {
        notice = '';
        error = 'The action does not match the mounted catalog. No request was sent.';
        return;
      }
      pending = true;
      error = '';
      const operation = `${params.plugin}.${params.method}`;
      notice = '';
      try {
        const receipt = await invoke(params.plugin, params.method, filledArguments(params.arguments));
        if (disposed) return;
        if (receipt.outcome !== 'completed' || receipt.error) throw new ReceiptError(receipt, 'No completed receipt.');
        if (!invokePlugin || action !== catalog.data.actions.invokePlugin) {
          notice = '';
          error = 'The drawing changed. Check the operation receipt before trying again.';
          return;
        }
        if (params.resultStatePath) {
          const result = receipt.result;
          const value = result && typeof result === 'object' && 'result' in result ? result.result : result;
          const shown = stripCapabilities(value);
          // A path that starts as text is shown as text, for example in a code block.
          store.set(params.resultStatePath, typeof store.get(params.resultStatePath) === 'string'
            ? JSON.stringify(shown, null, 2) : shown);
        }
        notice = `${operation} completed.`;
      } catch (reason) {
        if (disposed) return;
        notice = '';
        error = reason instanceof ReceiptError && reason.receipt.outcome === 'refused'
          ? `${operation} was refused.`
          : `${operation} could not be confirmed. Check its receipt before trying again.`;
      } finally {
        pending = false;
      }
    }
  };
</script>

<div class="canvas-area" class:compact class:forma-chat={forma}
  class:catalog-view={drawing?.elements[drawing.root]?.type !== 'CompliancePage' && drawing?.elements[drawing.root]?.type !== 'ContainerNavigation'}
  role="region" aria-label={label} aria-busy={pending}>
  {#if !registry}
    <Busy center />
  {:else if !drawing || !drawing.elements[drawing.root]}
    <Busy center />
  {:else if unavailable}
    <p role="alert">This drawing needs a component that is not available in the current catalog.</p>
  {:else}
    <JsonUIProvider {store} {handlers}>
      <Renderer spec={drawing} {registry} />
    </JsonUIProvider>
    {#if pending}<Busy label="Working" />{/if}
    {#if notice}<p class="canvas-notice" role="status">{notice}</p>{/if}
    {#if error}<p class="canvas-notice" role="alert">{error}</p>{/if}
  {/if}
</div>
