<script lang="ts">
  import type { BaseComponentProps } from '@json-render/svelte';
  import { localBind } from './bind';
  let { props, bindings, emit, on }: BaseComponentProps<{
    label: string; name?: string; type?: 'text' | 'email' | 'number' | null;
    placeholder?: string | null; value?: string | null;
  }> = $props();
  const value = localBind(() => props.value ?? '', () => bindings?.value);
</script>

<label class="field">
  <span class="label">{props.label}</span>
  <input name={props.name} type={props.type ?? 'text'} placeholder={props.placeholder ?? ''}
    value={value.current ?? ''} readonly={value.readonly} maxlength={4000}
    oninput={event => { value.current = event.currentTarget.value; emit('change'); }}
    onfocus={() => emit('focus')} onblur={() => emit('blur')}
    onkeydown={event => {
      if (event.key !== 'Enter' || event.isComposing || event.repeat || !on('submit').bound) return;
      event.preventDefault();
      if (event.currentTarget.reportValidity()) emit('submit');
    }} />
</label>
<style>.field { display: grid; gap: 0.25rem; margin: 0.4rem 0; } .label { font-family: var(--font-display); letter-spacing: 0.04em; } input { border: 3px solid var(--ink); padding: 0.4rem; font: inherit; background: var(--paper); }</style>
