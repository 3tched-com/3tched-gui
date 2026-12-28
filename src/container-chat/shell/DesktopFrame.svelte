<script lang="ts">
  import { onMount } from 'svelte';
  import { watchPainting } from './painting';
  import { JsonUIProvider, Renderer, type BaseComponentProps, type Spec } from '@json-render/svelte';
  import { getDesktopSession } from '../app/session';
  import { setDesktopActionDispatcher } from '../desktop/action-context';
  import { xfceRegistry } from '../desktop/xfce-registry';

  let { props: _props }: BaseComponentProps<Record<string, never>> = $props();
  const session = getDesktopSession()();
  const surface = session?.desktopSurface;
  const issue = session?.desktopIssue;
  const link = session?.desktopLink;
  let canvas: HTMLCanvasElement;
  let visible = $state(false);
  let controls = $state(false);
  let spec = $state.raw<Spec | null>(null);
  let note = $state('Opening the desktop');

  setDesktopActionDispatcher((action, params) => {
    $link?.sendAction(action, params);
  });

  onMount(() => {
    if (!session) return;
    let painting = true;
    const update = () => session.setDesktopVisible(painting && !document.hidden);
    const pause = () => session.setDesktopVisible(false);
    update();
    document.addEventListener('visibilitychange', update);
    window.addEventListener('pagehide', pause);
    window.addEventListener('pageshow', update);
    const stopWatching = watchPainting(now => { painting = now; update(); });
    return () => {
      stopWatching();
      document.removeEventListener('visibilitychange', update);
      window.removeEventListener('pagehide', pause);
      window.removeEventListener('pageshow', update);
      pause();
    };
  });

  $effect(() => {
    const active = $link;
    if (!active) return;
    const detachSpec = active.attachSpec(next => { spec = next; }, next => { note = next; });
    const detachScreen = active.attachScreen(canvas, shown => {
      visible = shown;
    }, () => session?.noteDesktopFrame());
    return () => {
      detachSpec();
      detachScreen();
      visible = controls = false;
      spec = null;
    };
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
    {#if !visible}<p role="status">{(!$link && $issue) || note}</p>{/if}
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
