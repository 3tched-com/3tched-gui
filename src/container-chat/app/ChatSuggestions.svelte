<script lang="ts">
  import { getSuggestions } from './areas';

  let { props: _props }: { props: Record<string, never> } = $props();
  const read = getSuggestions();
  const suggestions = $derived(read());
</script>

{#if suggestions.items.length}
  <section aria-label="Things you can ask">
    <p>You could ask me:</p>
    <ul>
      {#each suggestions.items as text (text)}
        <li><button type="button" disabled={suggestions.disabled} onclick={event => { if (event.isTrusted) suggestions.ask(text); }}>{text}</button></li>
      {/each}
    </ul>
  </section>
{/if}

<style>
  section { padding: .75rem; }
  p { margin: 0 0 .5rem; font-weight: 700; }
  ul { list-style: none; margin: 0; padding: 0; display: grid; gap: .45rem; }
  button { width: 100%; text-align: left; font: inherit; font-weight: 700; color: var(--ink); background: var(--paper); border: 3px solid var(--ink); border-radius: 14px; padding: .5rem .75rem; cursor: pointer; }
  button:hover, button:focus-visible { background: var(--pop-yellow); }
  button:disabled { opacity: .6; cursor: default; }
</style>
