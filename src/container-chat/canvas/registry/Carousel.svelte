<script lang="ts">
  import type { BaseComponentProps } from '@json-render/svelte';
  let { props }: BaseComponentProps<{ items: { title: string; description?: string }[] }> = $props();
  let position = $state(0);
  const items = $derived(props.items ?? []);
  const index = $derived(Math.min(position, items.length - 1));
</script>

<div class="panel car">
  {#if items.length}
    <div class="slide" aria-live="polite">
      <strong class="display">{items[index].title}</strong>
      {#if items[index].description}<p>{items[index].description}</p>{/if}
    </div>
    {#if items.length > 1}
      <div class="nav">
        <button type="button" onclick={() => (position = (index - 1 + items.length) % items.length)}>Previous</button>
        <span>{index + 1} / {items.length}</span>
        <button type="button" onclick={() => (position = (index + 1) % items.length)}>Next</button>
      </div>
    {/if}
  {:else}
    <p role="status">No items to display.</p>
  {/if}
</div>
<style>.nav { display: flex; gap: 0.6rem; align-items: center; } button { border: 3px solid var(--ink); background: var(--pop-yellow); }</style>
