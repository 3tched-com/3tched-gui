<script lang="ts">
  import type { BaseComponentProps } from "@json-render/svelte";
  import type { InferComponentProps } from "@json-render/core";
  import type { AppCatalog } from "../../json-render/catalog/catalog";
  let { props, children }: BaseComponentProps<InferComponentProps<AppCatalog, "cardEl">> = $props();
</script>

<section class="canvas-card">
  {#if props.title}<h2>{props.title}</h2>{/if}
  {#if props.subtitle}<p>{props.subtitle}</p>{/if}
  {@render children?.()}
</section>
