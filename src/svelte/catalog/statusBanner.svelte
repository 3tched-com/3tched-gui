<script lang="ts">
  import type { BaseComponentProps } from "@json-render/svelte";
  import type { InferComponentProps } from "@json-render/core";
  import type { ChatCatalog } from "../../json-render/catalog/chat-catalog";
  let { props }: BaseComponentProps<InferComponentProps<ChatCatalog, "statusBanner">> = $props();
</script>

<aside class="canvas-banner" data-tone={props.tone ?? "default"} role="status">
  {#if props.title}<strong>{props.title}</strong>{/if}
  {#if props.message}<p>{props.message}</p>{/if}
</aside>
