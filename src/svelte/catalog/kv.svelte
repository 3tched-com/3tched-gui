<script lang="ts">
  import type { BaseComponentProps } from "@json-render/svelte";
  import type { InferComponentProps } from "@json-render/core";
  import type { ChatCatalog } from "../../json-render/catalog/chat-catalog";
  let { props }: BaseComponentProps<InferComponentProps<ChatCatalog, "kv">> = $props();
  const display = $derived(
    typeof props.value === "string" || typeof props.value === "number" || typeof props.value === "boolean"
      ? String(props.value)
      : props.value == null
        ? ""
        : JSON.stringify(props.value),
  );
</script>

<div class="canvas-kv" data-kind={props.kind ?? "text"}>
  <span>{props.label}</span>
  <code>{display}</code>
</div>
