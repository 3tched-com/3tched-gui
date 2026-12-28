<script lang="ts">
  import type { BaseComponentProps } from "@json-render/svelte";
  import type { InferComponentProps } from "@json-render/core";
  import type { AppCatalog } from "../../json-render/catalog/catalog";
  let { props, children }: BaseComponentProps<InferComponentProps<AppCatalog, "card">> = $props();
</script>

<article class="canvas-card" data-tone={props.tone ?? "default"}>
  {#if props.title}<h3>{props.title}</h3>{/if}
  {#if props.subtitle}<p>{props.subtitle}</p>{/if}
  {@render children?.()}
</article>
