<script lang="ts">
  import type { BaseComponentProps } from "@json-render/svelte";
  import type { InferComponentProps } from "@json-render/core";
  import type { ChatCatalog } from "../../json-render/catalog/chat-catalog";
  import { STREAM_PLUGIN_IDS, toCatalogName } from "../../json-render/catalog/stream-plugins";
  import { pluginFeedReader } from "../plugin-feeds";
  let { props }: BaseComponentProps<InferComponentProps<ChatCatalog, "catalogIndex">> = $props();
  const readFeeds = pluginFeedReader();
  const snapshot = $derived(readFeeds?.());
</script>

<nav class={`canvas-catalog-index ${props.className ?? ""}`} aria-label="Catalog stream objects">
  <ul>
    {#each STREAM_PLUGIN_IDS as pluginId (pluginId)}
      {@const feed = snapshot?.plugins[pluginId]}
      <li>
        <strong>{toCatalogName(pluginId)}</strong>
        <span>{pluginId}</span>
        <small>{feed ? (feed.removed ? "removed" : feed.stateStatus) : "unbound"}</small>
      </li>
    {/each}
  </ul>
</nav>
