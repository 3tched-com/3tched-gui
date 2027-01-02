<script lang="ts">
  import type { BaseComponentProps } from "@json-render/svelte";
  let {
    props,
  }: BaseComponentProps<{ title: string; subtitle?: string | null }> =
    $props();
  // 3tched-pronunciation: show "3tched", but let screen readers say "Etched".
  const isBrand = $derived(props.title === "3tched");
</script>

<header class="page-header">
  {#if isBrand}
    <h1><span aria-hidden="true">3tched</span><span class="sr-only">Etched</span></h1>
  {:else}
    <h1>{props.title}</h1>
  {/if}
  {#if props.subtitle}<p>{props.subtitle}</p>{/if}
</header>
