<script lang="ts">
  import type { BaseComponentProps } from "@json-render/svelte";
  import type { InferComponentProps } from "@json-render/core";
  import type { ChatCatalog } from "../../json-render/catalog/chat-catalog";
  import { pluginStateBindings } from "../../grpc/plugin-feeds";
  import { pluginFeedReader } from "../plugin-feeds";
  let { props }: BaseComponentProps<InferComponentProps<ChatCatalog, "schemaRenderer">> = $props();
  const readFeeds = pluginFeedReader();
  const snapshot = $derived(readFeeds?.());
  const feed = $derived(snapshot?.plugins.schema_renderer);
  const state = $derived(snapshot ? pluginStateBindings(snapshot).schema_renderer : undefined);
</script>

<section class={`canvas-schema-renderer ${props.className ?? ""}`} aria-label="Schema renderer">
  <header>
    <strong>schema_renderer</strong>
    <small>{feed?.stateStatus ?? snapshot?.status.state ?? "unavailable"}</small>
  </header>
  {#if feed?.schema !== undefined}
    <h3>Sealed schema</h3>
    <pre>{JSON.stringify(feed.schema, null, 2)}</pre>
  {/if}
  {#if state !== undefined}
    <h3>Committed state</h3>
    <pre>{JSON.stringify(state, null, 2)}</pre>
  {:else}
    <p>No committed schema_renderer state is available.</p>
  {/if}
</section>
