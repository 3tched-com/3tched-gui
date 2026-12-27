<script lang="ts">
  import type { BaseComponentProps } from "@json-render/svelte";
  import type { InferComponentProps } from "@json-render/core";
  import type { ChatCatalog } from "../../json-render/catalog/chat-catalog";
  let { props, children }: BaseComponentProps<InferComponentProps<ChatCatalog, "card">> = $props();
</script>

<article class={`canvas-card ${props.className ?? ""}`} data-tone={props.tone ?? "default"}>
  {#if props.title}<h3>{props.title}</h3>{/if}
  {#if props.subtitle}<p>{props.subtitle}</p>{/if}
  {@render children?.()}
</article>
