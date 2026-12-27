<script lang="ts" module>
  import { createContext } from 'svelte';

  // Host callbacks never enter a spec, the gallery or the model's registry.
  export type Destination = {
    label: string;
    description: string;
    open: () => void;
  };
  const [getWorkspace, setWorkspace] = createContext<() => {
    name?: string;
    destinations: Destination[];
  }>();
  export { setWorkspace };
</script>

<script lang="ts">
  import type { BaseComponentProps } from '@json-render/svelte';
  let { props }: BaseComponentProps<{ compact: boolean }> = $props();
  const workspace = getWorkspace();
  const current = $derived(workspace());
</script>

<nav class:compact={props.compact} aria-label="Workspace features">
  {#if !props.compact}
    <header>
      <h2 class="display" aria-live="polite">Welcome to <bdi>{current.name || 'your workspace'}</bdi></h2>
      <p>Start a conversation, revisit a saved page or explore your tools.</p>
    </header>
  {/if}
  <div class="features">
    {#each current.destinations as item (item.label)}
      <button type="button" onclick={item.open}>
        <strong>{item.label}</strong>
        {#if !props.compact}<span>{item.description}</span>{/if}
      </button>
    {/each}
    <a href="/compliance">
      <strong>Compliance</strong>
      {#if !props.compact}<span>Review policy and evidence information.</span>{/if}
    </a>
  </div>
</nav>

<style>
  nav { max-width: 70rem; margin: auto; padding: clamp(1rem, 4vw, 3rem); }
  header {
    padding: clamp(1rem, 3.5vw, 2.5rem);
    margin-bottom: 1.75rem;
    background-color: var(--pop-blue);
    background-image: radial-gradient(#ffffff20 1px, transparent 1.5px);
    background-size: 9px 9px;
    border: var(--outline);
    box-shadow: 6px 6px 0 var(--ink);
    color: var(--paper);
    overflow-wrap: anywhere;
  }
  h2 { font-size: clamp(2rem, 6vw, 4.5rem); line-height: 1.05; margin: 0; }
  bdi { color: var(--pop-yellow); }
  p { margin: .75rem 0 0; line-height: 1.4; font-weight: 700; font-size: 1.15rem; }
  .features { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 15rem), 1fr)); gap: 1.1rem; }
  button, a {
    display: block;
    font: inherit;
    text-decoration: none;
    text-align: left;
    padding: 1rem;
    cursor: pointer;
    border: 3px solid var(--ink);
    color: var(--ink);
    background: var(--paper);
    box-shadow: 4px 4px 0 var(--ink);
    overflow-wrap: anywhere;
  }
  strong { display: block; font-size: 1.25rem; }
  strong::after { content: ''; float: right; width: .45em; height: .45em; border: solid var(--pop-red); border-width: 3px 3px 0 0; transform: translateY(.3em) rotate(45deg); }
  span { display: block; margin-top: .5rem; line-height: 1.4; }
  button:hover, a:hover, button:focus-visible, a:focus-visible { background: var(--pop-yellow); }
  .compact { padding: .5rem; }
  .compact .features { gap: .75rem; grid-template-columns: repeat(auto-fit, minmax(min(100%, 12rem), 1fr)); }
  .compact :is(a, button) { padding: .75rem; }
  .compact strong { font-size: 1rem; }
</style>
