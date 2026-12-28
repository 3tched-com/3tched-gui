<script lang="ts">
  import { getStateContext, type BaseComponentProps } from "@json-render/svelte";
  import { pluginFeedReader } from "../plugin-feeds";
  import { toCatalogName } from "../../json-render/catalog/stream-plugins";
  let {}: BaseComponentProps = $props();
  const readFeeds = pluginFeedReader();
  const state = getStateContext();
  const snapshot = $derived(readFeeds?.());
  const ids = $derived(Object.keys(snapshot?.plugins ?? state.state.plugins ?? {}).sort());
</script>

<nav class="canvas-catalog-index" aria-label="Catalog stream objects">
  <ul>
    {#each ids as pluginId (pluginId)}
      {@const feed = snapshot?.plugins[pluginId]}
      <li>
        <strong>{toCatalogName(pluginId)}</strong>
        <span>{pluginId}</span>
        <small>{feed ? (feed.removed ? "removed" : feed.stateStatus) : "committed"}</small>
      </li>
    {:else}
      <li>No committed plugin state is available.</li>
    {/each}
  </ul>
</nav>
