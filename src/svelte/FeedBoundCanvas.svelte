<script lang="ts">
  import { JsonUIProvider, Renderer } from "@json-render/svelte";
  import { createStateStore, type Spec } from "@json-render/core";
  import { chatRegistry } from "../json-render/catalog/chat-registry";
  import { pluginStateBindings, type FeedSnapshot } from "../grpc/plugin-feeds";
  import { readonlyPluginStore } from "./plugin-feeds";
  import { stripCapabilities } from "../container-chat/catalog/runnable";
  import { isInvocation } from "../container-chat/canvas/actions";
  import { canvasCatalog } from "../json-render/references/canvas-contract";
  import { getSession } from "./session-context";
  import { onDestroy } from "svelte";
  let { spec, readFeeds, interactive }: { spec: Spec; readFeeds: () => FeedSnapshot; interactive: boolean } = $props();
  const invoke = getSession()?.applicationInvoker();
  let pending = $state(false);
  let error = $state("");
  let disposed = false;
  onDestroy(() => { disposed = true; });
  const handlers = {
    async invokePlugin(params: Record<string, unknown>) {
      if (!interactive || !invoke || pending || disposed) return;
      pending = true;
      error = "";
      try {
        if (!isInvocation(params) || !canvasCatalog.data.actions.invokePlugin.params.safeParse(params).success) throw new Error("Invalid action target or arguments.");
        const result = await invoke(params.plugin, params.method, params.arguments);
        if (!disposed && params.resultStatePath) store.set(params.resultStatePath, stripCapabilities(result));
      } catch (cause) {
        if (!disposed) error = cause instanceof Error ? cause.message : "The action failed. Do not retry automatically.";
      } finally {
        if (!disposed) pending = false;
      }
    },
  };
  const backing = createStateStore({ ...(spec.state ?? {}) });
  const store = readonlyPluginStore(backing);
  $effect(() => {
    const current = readFeeds();
    backing.update({
      "/plugins": stripCapabilities(pluginStateBindings(current)),
      "/pluginFeeds": current,
    });
  });
</script>

{#if pending}<p role="status">Waiting for the door…</p>{/if}
{#if error}<p role="alert">{error}</p>{/if}
<JsonUIProvider {store} {handlers}><Renderer {spec} registry={chatRegistry} /></JsonUIProvider>
