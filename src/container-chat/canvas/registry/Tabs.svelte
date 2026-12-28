<script lang="ts">
  import type { BaseComponentProps } from '@json-render/svelte';
  import { localBind } from './bind';
  type Tab = { label: string; value: string };
  let { props, bindings, children, emit }: BaseComponentProps<{
    tabs: Tab[]; defaultValue?: string | null; value?: string | null;
  }> = $props();
  const id = $props.id();
  const tabs = $derived(props.tabs ?? []);
  const value = localBind(() => props.value ?? props.defaultValue ?? tabs[0]?.value, () => bindings?.value);
  const active = $derived(Math.max(0, tabs.findIndex(tab => tab.value === value.current)));
  function select(index: number) {
    value.current = tabs[index].value;
    emit('change');
  }
  function move(event: KeyboardEvent, index: number) {
    const next = event.key === 'ArrowRight' ? (index + 1) % tabs.length
      : event.key === 'ArrowLeft' ? (index + tabs.length - 1) % tabs.length
      : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : null;
    if (next === null) return;
    event.preventDefault();
    select(next);
    document.getElementById(id + '-tab-' + next)?.focus();
  }
</script>

<div class="tabs">
  <div role="tablist" class="list">
    {#each tabs as tab, index (index)}
      <button type="button" role="tab" class="display" disabled={value.readonly}
        id="{id}-tab-{index}" aria-selected={index === active} aria-controls="{id}-panel"
        tabindex={index === active ? 0 : -1} onclick={() => select(index)} onkeydown={event => move(event, index)}>
        {tab.label}
      </button>
    {/each}
  </div>
  <div id="{id}-panel" role="tabpanel" aria-labelledby="{id}-tab-{active}" tabindex="0" class="panel">
    {@render children?.()}
  </div>
</div>
<style>.list { display: flex; gap: 0.3rem; } button { border: 3px solid var(--ink); border-bottom: 0; background: var(--paper); padding: 0.3rem 0.8rem; } [aria-selected='true'] { background: var(--pop-yellow); }</style>
