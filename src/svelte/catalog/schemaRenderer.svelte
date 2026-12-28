<script lang="ts">
  import { getStateContext, type BaseComponentProps } from "@json-render/svelte";
  import { pluginFeedReader } from "../plugin-feeds";
  import { stripCapabilities } from "../../container-chat/catalog/runnable";
  let {}: BaseComponentProps = $props();
  const context = getStateContext();
  const readFeeds = pluginFeedReader();
  const snapshot = $derived(readFeeds?.());
  const feed = $derived(snapshot?.plugins.schema_renderer);
  const state = $derived.by(() => {
    const values = context.get("/plugins/schema_renderer");
    return stripCapabilities(!snapshot && values && typeof values === "object" && "/" in values ? values["/"] : values);
  });
</script>

<section class="canvas-schema-renderer" aria-label="Schema renderer">
  <header>
    <strong>schema_renderer</strong>
    <small>{feed?.stateStatus ?? snapshot?.status.state ?? (state === undefined ? "unavailable" : "committed")}</small>
  </header>
  {#if feed?.schema !== undefined}
    <h3>Sealed schema</h3>
    <pre>{JSON.stringify(stripCapabilities(feed.schema), null, 2)}</pre>
  {/if}
  {#if state !== undefined}
    <h3>Committed state</h3>
    <pre>{JSON.stringify(state, null, 2)}</pre>
  {:else}
    <p>No committed schema_renderer state is available.</p>
  {/if}
</section>
