<script lang="ts">
  import type { BaseComponentProps } from '@json-render/svelte';
  let { props }: BaseComponentProps<{ value: number; max?: number | null; label: string }> = $props();
  const max = $derived(props.max ?? 100);
  const value = $derived(Math.min(max, Math.max(0, props.value)));
</script>

<label class="progress">
  <span>{props.label}</span><strong>{value} / {max}</strong>
  <progress {value} {max}>{value} / {max}</progress>
</label>
<style>
  .progress { display: grid; grid-template-columns: 1fr auto; gap: .35rem; }
  progress { grid-column: 1 / -1; width: 100%; accent-color: var(--pop-red); }
</style>
