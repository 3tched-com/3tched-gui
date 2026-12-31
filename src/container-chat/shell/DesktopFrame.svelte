<script lang="ts">
  import Busy from './Busy.svelte';
  import { onMount } from 'svelte';
  import { watchPainting } from './painting';
  import { JsonUIProvider, Renderer, type BaseComponentProps, type Spec } from '@json-render/svelte';
  import { getDesktopSession } from '../app/session';
  import { setDesktopLink } from '../desktop/action-context';
  import { xfceRegistry } from '../desktop/xfce-registry';

  let { props: _props }: BaseComponentProps<Record<string, never>> = $props();
  const session = getDesktopSession()();
  const surface = session?.desktopSurface;
  const issue = session?.desktopIssue;
  const link = session?.desktopLink;
  let visible = $state(false);
  let spec = $state.raw<Spec | null>(null);
  let note = $state('');
  setDesktopLink(() => visible ? $link ?? null : null);

  onMount(() => {
    if (!session) return;
    let painting = true;
    let hidden = false;
    const update = () => {
      visible = !hidden && painting && !document.hidden;
      session.setDesktopVisible(visible);
    };
    const pause = () => { hidden = true; update(); };
    const resume = () => { hidden = false; update(); };
    update();
    document.addEventListener('visibilitychange', update);
    window.addEventListener('pagehide', pause);
    window.addEventListener('pageshow', resume);
    const stopWatching = watchPainting(now => { painting = now; update(); });
    return () => {
      stopWatching();
      document.removeEventListener('visibilitychange', update);
      window.removeEventListener('pagehide', pause);
      window.removeEventListener('pageshow', resume);
      pause();
    };
  });

  // Clear the previous tree before any child can attach to a replacement link.
  $effect.pre(() => {
    const active = visible && $link;
    if (!active) return;
    const detach = active.attachSpec(next => { spec = next; }, next => { note = next; });
    return () => {
      detach();
      spec = null;
      note = '';
    };
  });

  // A mounted tree (even an empty workspace) proves the stream is live.
  // Pixel presentation acknowledgements belong to each viewport, not this signal.
  const mounted = $derived(visible && spec ? $link : null);
  $effect(() => {
    if (mounted) session?.noteDesktopFrame();
  });
</script>

<section class="frame" aria-label={$surface?.description ?? 'Desktop'}>
  {#if mounted && spec}
    {#key mounted}
      <div class="workspace" inert={note === 'View only'}>
        <JsonUIProvider>
          <Renderer {spec} registry={xfceRegistry} />
        </JsonUIProvider>
      </div>
      {#if note === 'View only'}<span class="mode" role="status">{note}</span>{/if}
    {/key}
  {:else if !$link && visible}
    <p role="status">{$issue || 'Desktop disconnected'}</p>
    <button type="button" onclick={() => session?.openDesktop()}>Reconnect</button>
  {:else}
    <Busy label={note || 'Opening the desktop'} center />
    {#if $link}<button type="button" onclick={() => session?.closeDesktop()}>Cancel</button>{/if}
  {/if}
</section>

<style>
  .frame { position: relative; width: 100%; height: 100%; overflow: hidden; background: #101010; color: #fff; }
  .workspace { width: 100%; height: 100%; }
  .mode { position: absolute; top: 3rem; right: .5rem; padding: .2rem .4rem; background: #101010; pointer-events: none; }
  p { margin: .5rem .6rem; }
</style>
