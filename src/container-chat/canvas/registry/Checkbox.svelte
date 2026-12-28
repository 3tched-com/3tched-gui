<script lang="ts">
  import type { BaseComponentProps } from '@json-render/svelte';
  import { localBind } from './bind';
  let { props, bindings, emit, asSwitch = false }: BaseComponentProps<{
    label?: string | null; name: string; checked?: boolean | null;
  }> & { asSwitch?: boolean } = $props();
  const v = localBind(() => props.checked ?? false, () => bindings?.checked);
</script>
<label class="row">
  <input type="checkbox" role={asSwitch ? 'switch' : undefined} name={props.name} checked={v.current ?? false} disabled={v.readonly}
    onchange={event => { v.current = event.currentTarget.checked; emit('change'); }} />
  <span class="label">{props.label ?? props.name}</span>
</label>
<style>.row { display: inline-flex; gap: 0.4rem; align-items: center; } input { width: 1.3rem; height: 1.3rem; accent-color: var(--pop-red); } .label { font-family: var(--font-display); }</style>
