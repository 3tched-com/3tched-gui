<script lang="ts">
  import type { BaseComponentProps } from '@json-render/svelte';
  let { props }: BaseComponentProps<{ title: string; message?: string | null; type?: string | null }> = $props();
</script>
<div class="panel alert" data-tone={props.type === 'error' ? 'danger' : props.type ?? 'info'}
  role={props.type === 'error' ? 'alert' : 'status'}>
  <strong class="display">{props.title}</strong>
  {#if props.message}<p class="bubble">{props.message}</p>{/if}
</div>
<style>
  .alert { margin: .75rem 0; border-inline-start: .25rem solid var(--tone, var(--pop-red)); }
  .bubble { color: var(--text, inherit); margin: .35rem 0 0; }
</style>
