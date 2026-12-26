<script lang="ts">
  import { onMount } from 'svelte';
  import { get } from 'svelte/store';
  import { JsonUIProvider, Renderer, type BaseComponentProps, type Spec } from '@json-render/svelte';
  import { getDesktopSession } from '../app/session';
  import { setDesktopActionDispatcher } from '../desktop/action-context';
  import { xfceRegistry } from '../desktop/xfce-registry';

  let { props: _props }: BaseComponentProps<Record<string, never>> = $props();
  const session = getDesktopSession()();
  const surface = session?.desktopSurface;
  const issue = session?.desktopIssue;
  const link = session && get(session.desktopLink);
  let canvas: HTMLCanvasElement;
  let visible = $state(false);
  let controls = $state(false);
  let spec = $state.raw<Spec | null>(null);
  let note = $state('Opening the desktop');

  setDesktopActionDispatcher((action, params) => {
    if (session && link && get(session.desktopLink) === link) link.sendAction(action, params);
  });

  onMount(() => {
    if (!link) return;
    const detachSpec = link.attachSpec(next => { spec = next; }, next => { note = next; });
    const detachScreen = link.attachScreen(canvas, shown => {
      visible = shown;
      if (shown) session?.noteDesktopFrame();
    });
    return () => { detachSpec(); detachScreen(); };
  });
</script>

<section class="frame" aria-label={$surface?.description ?? 'Desktop'}>
  {#if spec?.root}
    <details bind:open={controls}>
      <summary>Desktop controls</summary>
      {#if controls}
        <JsonUIProvider>
          <Renderer {spec} registry={xfceRegistry} />
        </JsonUIProvider>
      {/if}
    </details>
  {/if}
  <div class="screen">
    <canvas bind:this={canvas} width="0" height="0" hidden={!visible} aria-label="Live XFCE desktop">Live XFCE desktop</canvas>
    {#if !visible}<p role="status">{(!link && $issue) || note}</p>{/if}
  </div>
</section>

<style>
  .frame { display: flex; flex-direction: column; width: 100%; height: 100%; overflow: hidden; background: #101010; color: #fff; }
  .screen { position: relative; flex: 1; min-height: 0; }
  canvas { width: 100%; height: 100%; object-fit: contain; }
  canvas:not([hidden]) { display: block; }
  details { max-height: 45%; overflow: auto; }
  summary { width: fit-content; padding: .3rem .6rem; font-size: .85rem; cursor: pointer; }
  summary:focus-visible { outline: 2px solid currentColor; outline-offset: -2px; }
  p { position: absolute; top: .5rem; left: .6rem; margin: 0; }
</style>
