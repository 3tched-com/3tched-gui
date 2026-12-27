<script lang="ts">
  import type { BaseComponentProps } from "@json-render/svelte";
  import type { InferComponentProps } from "@json-render/core";
  import type { ChatCatalog } from "../../json-render/catalog/chat-catalog";
  let { props, children }: BaseComponentProps<InferComponentProps<ChatCatalog, "splitPane">> = $props();
  const direction = $derived(props.direction ?? "horizontal");
</script>

<div class={`canvas-split canvas-split--${direction} ${props.className ?? ""}`}>
  {@render children?.()}
</div>
