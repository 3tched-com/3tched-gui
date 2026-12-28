<script lang="ts">
  import { getStateContext, type BaseComponentProps } from "@json-render/svelte";
  import { pluginFeedReader } from "../plugin-feeds";
  import { stripCapabilities } from "../../container-chat/catalog/runnable";
  let { props, on }: BaseComponentProps<{ pluginId: string; member?: string }> = $props();
  const readFeeds = pluginFeedReader();
  const snapshot = $derived(readFeeds?.());
  const state = getStateContext();
  const value = $derived.by(() => {
    const plugins = state.state.plugins;
    if (!plugins || typeof plugins !== "object" || !Object.hasOwn(plugins, props.pluginId)) return;
    const values: Record<string, unknown> = plugins as Record<string, unknown>;
    const value = values[props.pluginId];
    // Container frames key each object by its literal path, including '/'.
    // Dashboard feeds already bind the selected public root directly.
    if (!snapshot && value && typeof value === "object" && props.member && Object.hasOwn(value, props.member)) {
      const paths = stripCapabilities(value) as Record<string, unknown>;
      return paths[props.member];
    }
    const root = !snapshot && value && typeof value === "object" && "/" in value ? value["/"] : value;
    const clean = stripCapabilities(root);
    if (!props.member) return clean;
    if (clean && typeof clean === "object" && Object.hasOwn(clean, props.member)) {
      const fields = clean as Record<string, unknown>;
      return fields[props.member];
    }
  });
  const feed = $derived(snapshot?.plugins[props.pluginId]);
</script>

<section class="canvas-stream" aria-label={`${props.pluginId} state`}>
  <header>
    <strong>{props.pluginId}</strong>
    {#if props.member}<span>{props.member}</span>{/if}
    <small>{feed?.stateStatus ?? snapshot?.status.state ?? (value === undefined ? "unavailable" : "committed")}</small>
  </header>
  {#if value === undefined}
    <p>No committed state is available for this plugin object.</p>
  {:else}
    <pre>{typeof value === "string" ? value : JSON.stringify(value, null, 2)}</pre>
  {/if}
  {#if on("select").bound}<button type="button" onclick={() => on("select").emit()}>Select {props.pluginId}</button>{/if}
</section>
