<script lang="ts">
  import type { BaseComponentProps } from "@json-render/svelte";
  import type { InferComponentProps } from "@json-render/core";
  import type { ChatCatalog } from "../../json-render/catalog/chat-catalog";
  import { pluginStateBindings } from "../../grpc/plugin-feeds";
  import { pluginFeedReader } from "../plugin-feeds";
  let { props, emit }: BaseComponentProps<InferComponentProps<ChatCatalog, "streamObject">> = $props();
  const readFeeds = pluginFeedReader();
  const snapshot = $derived(readFeeds?.());
  const bindings = $derived(snapshot ? pluginStateBindings(snapshot) : {});
  const plugin = $derived(Object.hasOwn(bindings, props.pluginId) ? bindings[props.pluginId] : undefined);
  const value = $derived.by(() => {
    if (plugin === undefined) return undefined;
    if (!props.member) return plugin;
    if (plugin && typeof plugin === "object" && !Array.isArray(plugin) && Object.hasOwn(plugin, props.member)) {
      return (plugin as Record<string, unknown>)[props.member];
    }
    return undefined;
  });
  const feed = $derived(snapshot?.plugins[props.pluginId]);
</script>

<section class={`canvas-stream ${props.className ?? ""}`} aria-label={`${props.pluginId} state`}>
  <header>
    <strong>{props.pluginId}</strong>
    {#if props.member}<span>{props.member}</span>{/if}
    <small>{feed?.stateStatus ?? snapshot?.status.state ?? "unavailable"}</small>
  </header>
  {#if value === undefined}
    <p>No committed state is available for this plugin object.</p>
  {:else}
    <pre>{typeof value === "string" ? value : JSON.stringify(value, null, 2)}</pre>
  {/if}
  <button type="button" onclick={() => emit("select")}>Select {props.pluginId}</button>
</section>
