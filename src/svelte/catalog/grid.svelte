<script lang="ts">
  import type { BaseComponentProps } from "@json-render/svelte";
  import type { InferComponentProps } from "@json-render/core";
  import type { ChatCatalog } from "../../json-render/catalog/chat-catalog";
  let { props, children }: BaseComponentProps<InferComponentProps<ChatCatalog, "grid">> = $props();
  const cols = $derived(Math.max(1, Math.min(12, props.cols ?? 2)));
  const gap = $derived(props.gap ?? 16);
</script>

<div
  class={`canvas-grid ${props.className ?? ""}`}
  style:grid-template-columns={`repeat(${cols}, minmax(0, 1fr))`}
  style:gap={`${gap}px`}
>
  {@render children?.()}
</div>
