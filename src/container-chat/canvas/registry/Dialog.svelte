<script lang="ts">
  import { getByPath } from '@json-render/core';
  import { getStateContext, type BaseComponentProps } from '@json-render/svelte';
  import { isLocalPath } from './feed-path';
  let { props, children, drawer = false }: BaseComponentProps<{
    title: string; description?: string | null; openPath: string;
  }> & { drawer?: boolean } = $props();
  const state = getStateContext();
  let dialog: HTMLDialogElement;
  const open = $derived(isLocalPath(props.openPath) && getByPath(state.state, props.openPath) === true);
  $effect(() => {
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  });
  function close() {
    if (open) state.set(props.openPath, false);
  }
</script>

<dialog bind:this={dialog} class="panel dlg" class:drawer aria-label={props.title} onclose={close}>
  {#if open}
    <header>
      <h3 class="display">{props.title}</h3>
      <button type="button" onclick={close}>Close</button>
    </header>
    {#if props.description}<p>{props.description}</p>{/if}
    {@render children?.()}
  {/if}
</dialog>

<style>
  .dlg { color: inherit; max-width: min(34rem, 92vw); width: 100%; max-height: 85dvh; overflow: auto; }
  .dlg::backdrop { background: rgb(7 17 42 / 50%); }
  header { display: flex; align-items: center; justify-content: space-between; gap: .75rem; }
  .drawer { margin-block: auto 0; max-width: 100%; max-height: 75dvh; }
</style>
