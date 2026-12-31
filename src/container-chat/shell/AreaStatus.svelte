<script lang="ts">
  // One line over the canvas: which area this is, when it was rendered, and
  // whether a fresh render is on its way.
  import { getAreaStatus } from '../app/areas';

  let { props: _props }: { props: Record<string, never> } = $props();
  const read = getAreaStatus();
  const status = $derived(read());
  const when = $derived(status.renderedAt === undefined ? '' : new Intl.DateTimeFormat(undefined, {
    dateStyle: new Date(status.renderedAt).toDateString() === new Date().toDateString() ? undefined : 'medium', timeStyle: 'short'
  }).format(status.renderedAt));
</script>

<div class="status">
  <span role="status">
    <strong>{status.label}</strong>
    {#if when}<span>rendered <time datetime={new Date(status.renderedAt!).toISOString()}>{when}</time></span>{/if}
    {#if status.working}<span class="working">{when ? 'Rendering it again now…' : 'Rendering now…'}</span>{/if}
  </span>
  {#if status.problem}<span role="alert">{status.problem}</span>{/if}
  {#if status.again && !status.working}<button type="button" onclick={status.again}>Render again</button>{/if}
</div>

<style>
  .status { display: flex; flex-wrap: wrap; align-items: center; gap: .3rem .8rem; padding: .35rem 1.25rem; background: var(--paper); border-bottom: 2px solid var(--ink); }
  .status > span:first-child { display: flex; flex-wrap: wrap; gap: .3rem .8rem; }
  .working { color: var(--pop-red); font-weight: 700; }
  [role='alert'] { font-weight: 700; }
  button { font: inherit; font-size: .9rem; font-weight: 700; border: 2px solid var(--ink); background: var(--pop-yellow); color: var(--ink); padding: .1rem .55rem; cursor: pointer; }
</style>
