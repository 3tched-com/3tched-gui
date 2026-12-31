<script lang="ts">
  /** A small spinner. What it waits for is said to screen readers only. */
  let { label = 'Loading', center = false }: { label?: string; center?: boolean } = $props();
</script>

<span class="busy" class:center role="status"><span class="said">{label}</span></span>

<style>
  .busy { display: inline-block; }
  .busy::before {
    content: ''; display: block; box-sizing: border-box; width: 1rem; height: 1rem; border-radius: 50%;
    border: 3px solid var(--ink, currentColor); border-inline-end-color: transparent;
  }
  .center { display: grid; place-content: center; min-height: 12rem; }
  .center::before { width: 2rem; height: 2rem; border-width: 4px; }
  .said { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  @media (prefers-reduced-motion: no-preference) {
    .busy::before { animation: turn .9s linear infinite; }
  }
  @keyframes turn { to { transform: rotate(1turn); } }
</style>
