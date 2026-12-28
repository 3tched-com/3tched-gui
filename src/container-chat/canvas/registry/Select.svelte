<script lang="ts">
  import type { BaseComponentProps } from '@json-render/svelte';
  import { localBind } from './bind';
  let { props, bindings, emit }: BaseComponentProps<{
    label: string; name?: string; options: (string | Record<string, unknown>)[];
    valueField?: string; labelField?: string; placeholder?: string | null; value?: string | null;
  }> = $props();
  const value = localBind(() => props.value ?? '', () => bindings?.value);
  const options = $derived.by(() => {
    const valueField = props.valueField ?? 'value';
    const labelField = props.labelField ?? 'label';
    return (props.options ?? []).map(option => {
      if (typeof option === 'string') return { value: option, label: option };
      const id = option?.[valueField];
      const label = option?.[labelField] ?? id;
      return typeof id === 'string' && typeof label === 'string' ? { value: id, label } : null;
    });
  });
  const invalid = $derived(options.includes(null));
</script>

<label class="field">
  <span class="label">{props.label}</span>
  <select name={props.name} value={value.current ?? ''} disabled={value.readonly || !options.length || invalid}
    onchange={event => { value.current = event.currentTarget.value; emit('change'); }}>
    <option value="" disabled>{options.length ? (props.placeholder ?? 'Select an option') : 'No options available'}</option>
    {#each options as option, index (index)}
      {#if option}<option value={option.value}>{option.label}</option>{/if}
    {/each}
  </select>
  {#if invalid}<span role="alert">These options do not match the selection fields.</span>{/if}
</label>
<style>.field { display: grid; gap: 0.25rem; margin: 0.4rem 0; } .label { font-family: var(--font-display); letter-spacing: 0.04em; } select { border: 3px solid var(--ink); padding: 0.4rem; font: inherit; background: var(--paper); }</style>
