<script lang="ts">
  import type { BaseComponentProps } from "@json-render/svelte";
  import type { InferComponentProps } from "@json-render/core";
  import type { ChatCatalog } from "../../json-render/catalog/chat-catalog";
  let {
    ..._props
  }: BaseComponentProps<InferComponentProps<ChatCatalog, "chatModeSelector">> =
    $props();
  import ModeStrip from "../ModeStrip.svelte";
  import KnowledgeStrip from "../KnowledgeStrip.svelte";
  import { tryGetRuntime } from "../runtime.svelte";
  const runtime = tryGetRuntime();
</script>

{#if runtime}
  <ModeStrip adapter={runtime.adapter} onContextChange={runtime.setChatContext} />
  <KnowledgeStrip adapter={runtime.adapter} />
{:else}
  <p role="status">Chat mode selection renders in the live chat session.</p>
{/if}
