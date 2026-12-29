<script lang="ts">
  import type { BaseComponentProps } from '@json-render/svelte';
  import { getDesktopLink } from '../action-context';

  interface PixelViewportProps {
    windowId: string;
    width: number;
    height: number;
    generation: number;
  }

  let { props }: BaseComponentProps<PixelViewportProps> = $props();
  const link = getDesktopLink();
  // Only a new identity/generation should discard a painted canvas. A geometry
  // or focus patch may replace the whole props object without changing either.
  const windowId = $derived(props.windowId);
  const generation = $derived(props.generation);
  let canvas: HTMLCanvasElement;
  let visible = $state(false);

  $effect(() => {
    const active = link();
    if (!active) return;
    const detach = active.attachViewport(windowId, generation, canvas, shown => { visible = shown; });
    return () => {
      detach();
      visible = false;
    };
  });
</script>

<div class="pixel-viewport">
  <canvas bind:this={canvas} width="0" height="0" hidden={!visible} aria-label="Live window {windowId}"></canvas>
  {#if !visible}<span role="status">Waiting for window content…</span>{/if}
</div>

<style>
  .pixel-viewport {
    flex: 1;
    min-height: 0;
    display: grid;
    place-items: center;
    overflow: hidden;
    background: #101010;
    color: #fff;
    font-size: .8rem;
  }
  canvas { width: 100%; height: 100%; min-width: 0; min-height: 0; object-fit: contain; }
  canvas:not([hidden]) { display: block; }
</style>
