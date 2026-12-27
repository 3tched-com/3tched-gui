<script lang="ts">
  import type { BaseComponentProps } from "@json-render/svelte";
  import type { InferComponentProps } from "@json-render/core";
  import type { ChatCatalog } from "../../json-render/catalog/chat-catalog";
  let { props, children }: BaseComponentProps<InferComponentProps<ChatCatalog, "cardEl">> = $props();
</script>

<section class={`canvas-card ${props.className ?? ""}`}>
  {#if props.title}<h2>{props.title}</h2>{/if}
  {#if props.subtitle}<p>{props.subtitle}</p>{/if}
  {@render children?.()}
</section>
