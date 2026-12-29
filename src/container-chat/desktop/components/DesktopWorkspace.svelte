<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { BaseComponentProps } from '@json-render/svelte';

  interface WorkspaceProps {
    display: string;
    width: number;
    height: number;
    activeWorkspace: number;
    workspaces: { id: number; name: string; active: boolean }[];
    windowCount: number;
  }

  let { props, children }: BaseComponentProps<WorkspaceProps> & { children?: Snippet } = $props();
</script>

<div class="xfce-workspace" data-display={props.display} data-size="{props.width}x{props.height}">
  <div class="xfce-stage" style:--guest-width={props.width} style:--guest-height={props.height}>
    {#if children}
      {@render children()}
    {/if}
  </div>
</div>

<style>
  .xfce-workspace {
    container-type: size;
    display: grid;
    place-items: var(--desktop-align, center);
    width: 100%;
    height: 100%;
    min-height: 0;
    background: var(--ink, #141414);
    color: var(--paper, #f6f4ef);
    overflow: var(--desktop-overflow, hidden);
  }
  .xfce-stage {
    /* Scale guest coordinates, not the controls or the backing canvases. */
    --panel-height: 3rem;
    --title-height: 1.875rem;
    --chrome: calc(var(--panel-height) + var(--title-height));
    --unit: var(--desktop-unit, max(0px, min(100cqw / var(--guest-width), (100cqh - var(--chrome)) / var(--guest-height))));
    position: relative;
    isolation: isolate;
    width: calc(var(--guest-width) * var(--unit));
    height: calc(var(--guest-height) * var(--unit) + var(--chrome));
    overflow: hidden;
    background: linear-gradient(135deg, #19354a, #174c64 55%, #19354a);
  }
  .xfce-stage :global(:focus-visible) {
    outline: 2px solid var(--pop-yellow, #ffdb42);
    outline-offset: -2px;
  }
</style>
