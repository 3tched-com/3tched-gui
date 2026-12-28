<script lang="ts">
  import type { BaseComponentProps } from '@json-render/svelte';
  import { localBind } from './bind';
  type Item = { label: string; value: string };
  let { props, bindings, emit }: BaseComponentProps<{
    items: Item[]; type?: string | null; value?: string | string[] | null;
  }> = $props();
  const value = localBind(() => props.value ?? '', () => bindings?.value);
  const selected = $derived(Array.isArray(value.current) ? value.current : [value.current]);
  function toggle(item: string) {
    if (props.type === 'multiple') {
      const current = Array.isArray(value.current) ? value.current : [];
      value.current = current.includes(item) ? current.filter(entry => entry !== item) : [...current, item];
    } else value.current = item;
    emit('change');
  }
</script>

<div class="grp" role="group">
  {#each props.items ?? [] as item, index (index)}
    <button type="button" class="display" aria-pressed={selected.includes(item.value)} disabled={value.readonly}
      onclick={() => toggle(item.value)}>{item.label}</button>
  {/each}
</div>
<style>.grp { display: inline-flex; } button { border: 3px solid var(--ink); margin-left: -3px; background: var(--paper); padding: 0.3rem 0.8rem; } [aria-pressed='true'] { background: var(--pop-yellow); }</style>
