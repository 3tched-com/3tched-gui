<script lang="ts">
  import { JsonUIProvider, Renderer } from "@json-render/svelte";
  import type { Spec } from "@json-render/core";
  import { chatRegistry } from "../json-render/catalog/chat-registry";
  import { provideSpec } from "./spec-context";
  import { pluginFeedReader } from "./plugin-feeds";
  import FeedBoundCanvas from "./FeedBoundCanvas.svelte";
  import ApplicationRenderer from "./ApplicationRenderer.svelte";
  import { isValidatedApplicationSpec } from "../json-render/references/application-validation";
  import { canvasCatalog } from "../json-render/references/canvas-contract";
  import { normalizeSetState } from "../container-chat/canvas/actions";
  import "../container-chat/canvas/forma.css";
  let { spec, interactive = false }: { spec: Spec; interactive?: boolean } = $props();
  provideSpec(() => spec, chatRegistry);
  const readFeeds = pluginFeedReader();
  const application = $derived(isValidatedApplicationSpec(spec));
  const generated = $derived(Object.hasOwn(canvasCatalog.data.components, spec.elements[spec.root]?.type));
  const rendered = $derived.by(() => {
    if (!generated) return spec;
    let elements = spec.elements;
    for (const [id, element] of Object.entries(elements)) {
      if (!element.on) continue;
      for (const [event, binding] of Object.entries(element.on)) {
        if (Array.isArray(binding) || binding.action !== "setState") continue;
        const normalized = normalizeSetState(binding);
        if (normalized === binding) continue;
        if (elements === spec.elements) elements = { ...elements };
        elements[id] = { ...element, on: { ...elements[id].on, [event]: normalized } };
      }
    }
    return elements === spec.elements ? spec : { ...spec, elements };
  });
</script>

{#snippet canvas()}
  {#if readFeeds}
    <FeedBoundCanvas spec={rendered} {readFeeds} {interactive} />
  {:else}
    <JsonUIProvider initialState={rendered.state ?? {}}>
      <Renderer spec={rendered} registry={chatRegistry} />
    </JsonUIProvider>
  {/if}
{/snippet}

{#key spec}
  <svelte:boundary>
    {#if application}
      <div class="canvas-area catalog-view compact"><ApplicationRenderer {spec} /></div>
    {:else if generated}
      <div class="canvas-area catalog-view compact">{@render canvas()}</div>
    {:else}
      {@render canvas()}
    {/if}
    {#snippet failed(error)}<p role="alert">
        This result could not render: {error instanceof Error
          ? error.message
          : "Invalid canvas."}
      </p>{/snippet}
  </svelte:boundary>
{/key}
