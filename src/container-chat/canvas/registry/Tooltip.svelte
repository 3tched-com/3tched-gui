<script lang="ts">
  import type { BaseComponentProps } from '@json-render/svelte';
  let { props }: BaseComponentProps<{ content: string; text: string }> = $props();
  const id = $props.id();
  let dismissed = $state(false);
</script>
<button type="button" class="tip" aria-describedby={id} onfocus={() => dismissed = false}
  onpointerenter={() => dismissed = false} onkeydown={event => { if (event.key === 'Escape') dismissed = true; }}>
  {props.text}<span {id} class="bubble" role="tooltip" style:display={dismissed ? 'none' : undefined}>{props.content}</span>
</button>
<style>.tip { position: relative; border: 0; background: none; font: inherit; padding: 0; border-bottom: 2px dotted var(--ink); } .bubble { display: none; position: absolute; bottom: 125%; left: 0; background: var(--paper); border: 3px solid var(--ink); padding: 0.2rem 0.5rem; white-space: nowrap; z-index: 5; } .tip:hover .bubble, .tip:focus .bubble { display: block; }</style>
