<script lang="ts">
  import type { BaseComponentProps } from "@json-render/svelte";
  import type { InferComponentProps } from "@json-render/core";
  import type { ChatCatalog } from "../../json-render/catalog/chat-catalog";
  let {
    ..._props
  }: BaseComponentProps<InferComponentProps<ChatCatalog, "tchedRouterPicker">> =
    $props();
  import ModelPicker from "../ModelPicker.svelte";
  import { tryGetRuntime } from "../runtime.svelte";
  const runtime = tryGetRuntime();
</script>

{#if runtime}{#key runtime.scopeKey}<ModelPicker />{/key}{:else}<p role="status">Model selection renders in the live chat session.</p>{/if}
