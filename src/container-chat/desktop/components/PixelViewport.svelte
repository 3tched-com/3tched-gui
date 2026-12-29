<script lang="ts">
  import type { BaseComponentProps } from '@json-render/svelte';
  import { getDesktopLink } from '../action-context';
  import type { ViewportMode } from '../viewport-input';

  const hints: Record<ViewportMode, string> = {
    waiting: 'Waiting for window content…',
    ready: 'Click to control',
    requesting: 'Requesting control · Esc to cancel',
    active: 'Controlling window · Esc to release',
    releasing: 'Releasing control…',
    denied: 'Control unavailable · Click to retry',
    viewOnly: 'View only'
  };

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
  let mode = $state<ViewportMode>('waiting');

  $effect(() => {
    const active = link();
    if (!active) return;
    const detach = active.attachViewport(windowId, generation, canvas, (shown, next) => {
      visible = shown;
      mode = next;
    });
    return () => {
      detach();
      visible = false;
      mode = 'waiting';
    };
  });
</script>

<div class="pixel-viewport" class:active={mode === 'active'}>
  <canvas bind:this={canvas} width="0" height="0" hidden={!visible} tabindex="-1"
    aria-label="Live window {windowId}. {hints[mode]}"></canvas>
  <span role="status" class:hint={visible}>{hints[mode]}</span>
</div>

<style>
  .pixel-viewport {
    flex: 1;
    min-height: 0;
    position: relative;
    display: grid;
    grid-template: minmax(0, 1fr) / minmax(0, 1fr);
    place-items: center;
    overflow: hidden;
    background: #101010;
    color: #fff;
    font-size: .8rem;
  }
  canvas { width: 100%; height: 100%; min-width: 0; min-height: 0; object-fit: contain; }
  canvas:not([hidden]) { display: block; }
  canvas:focus { outline: 2px solid var(--pop-yellow, #ffdb42); outline-offset: -2px; }
  .active canvas { touch-action: none; }
  .hint {
    position: absolute;
    bottom: .25rem;
    right: .25rem;
    padding: .15rem .35rem;
    background: #101010d9;
    pointer-events: none;
  }
  .active .hint { opacity: .8; }
</style>
