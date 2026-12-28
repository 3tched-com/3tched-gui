<script lang="ts">
  import type { BaseComponentProps } from '@json-render/svelte';
  import { localBind } from './bind';
  type Opt = { label?: string; value: string } | string;
  let { props, bindings, emit }: BaseComponentProps<{ label?: string | null; name: string; options: Opt[]; value?: string | null }> = $props();
  const group = $props.id();
  const v = localBind(() => props.value ?? '', () => bindings?.value);
  const opts = $derived((props.options ?? []).map((o) => (typeof o === 'string' ? { label: o, value: o } : { label: o.label ?? o.value, value: o.value })));
</script>
<fieldset class="field" disabled={v.readonly}>
  <legend class="label">{props.label ?? props.name}</legend>
  {#each opts as option, index (index)}
    <label>
      <input type="radio" name="{group}-{props.name}" value={option.value} checked={v.current === option.value}
        onchange={() => { v.current = option.value; emit('change'); }} />
      {option.label}
    </label>
  {:else}
    <span role="status">No options available.</span>
  {/each}
</fieldset>
<style>.field { display: grid; gap: 0.25rem; margin: 0.4rem 0; } .label { font-family: var(--font-display); letter-spacing: 0.04em; } input { border: 3px solid var(--ink); padding: 0.4rem; font: inherit; background: var(--paper); } fieldset { border: 3px solid var(--ink); }</style>
