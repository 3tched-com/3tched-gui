<script lang="ts">
  import type { BaseComponentProps } from '@json-render/svelte';
  let { props, children }: BaseComponentProps<{
    direction?: string | null; gap?: string | null; align?: string | null; justify?: string | null;
  }> = $props();
  const justify = $derived(props.justify === 'between' || props.justify === 'around'
    ? 'space-' + props.justify : props.justify ?? 'flex-start');
</script>

<div class="stack" data-gap={props.gap} class:horizontal={props.direction === 'horizontal'}
  style:align-items={props.align ?? 'stretch'} style:justify-content={justify}>
  {@render children?.()}
</div>
<style>
  .stack { display: flex; flex-direction: column; gap: var(--chat-gap, 1rem); }
  .horizontal { flex-direction: row; flex-wrap: wrap; }
  [data-gap='none'] { --chat-gap: 0; }
  [data-gap='sm'] { --chat-gap: var(--forma-xs, .5rem); }
  [data-gap='lg'] { --chat-gap: var(--forma-lg, 1.5rem); }
  [data-gap='xl'] { --chat-gap: var(--forma-xl, 2rem); }
</style>
