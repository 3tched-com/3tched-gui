<script lang="ts">
  import type { BaseComponentProps } from "@json-render/svelte";
  import type { InferComponentProps } from "@json-render/core";
  import type { ChatCatalog } from "../../json-render/catalog/chat-catalog";
  let { props }: BaseComponentProps<InferComponentProps<ChatCatalog, "statCard">> = $props();
  const tone = $derived(props.variant ?? props.tone ?? "default");
</script>

<section class="canvas-stat-card" data-tone={tone} aria-label={props.label}>
  <span>{props.label}</span>
  <strong>{props.value}</strong>
  {#if props.sub}<small>{props.sub}</small>{/if}
</section>
