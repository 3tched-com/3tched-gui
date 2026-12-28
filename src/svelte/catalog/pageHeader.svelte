<script lang="ts">
  import type { BaseComponentProps } from "@json-render/svelte";
  let {
    props,
  }: BaseComponentProps<{ title: string; subtitle?: string | null }> =
    $props();
</script>

<header class="page-header">
  <h1>{props.title}</h1>
  {#if props.subtitle}<p>{props.subtitle}</p>{/if}
</header>
