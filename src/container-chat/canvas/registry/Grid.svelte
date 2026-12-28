<script lang="ts">
  import type { BaseComponentProps } from '@json-render/svelte';
  let { props, children }: BaseComponentProps<{ columns?: number | null; gap?: string | null }> = $props();
</script>

<div class="grid" data-gap={props.gap} data-columns={props.columns} style:--columns={props.columns ?? undefined}>
  {@render children?.()}
</div>
<style>
  .grid {
    display: grid;
    gap: var(--chat-gap, 1rem);
    grid-template-columns: repeat(var(--columns, auto-fit), minmax(min(100%, var(--column-min, 16rem)), 1fr));
  }
  .grid[data-columns] { --column-min: 0px; }
  .grid:not([data-columns]) { --columns: auto-fit; --column-min: 16rem; }
</style>
