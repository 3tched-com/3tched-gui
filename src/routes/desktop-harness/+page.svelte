<script lang="ts" module>
  import type { Spec } from '@json-render/svelte';
  import { applyDesktopPatches, validateDesktopSpec } from '../../container-chat/desktop/xfce-catalog';

  // Dev-only bisect fixture: one workspace, one panel, one window, one pane.
  // Replayed from null the way a real frame arrives, so the tree is the same
  // shape `build_spec` emits. No session, no mount, no grants.
  export const fixture: Spec = applyDesktopPatches(null, [
    { op: 'add', path: '/root', value: 'desktop' },
    {
      op: 'add',
      path: '/elements/desktop',
      value: {
        type: 'DesktopWorkspace',
        props: {
          display: ':0',
          width: 1920,
          height: 1080,
          activeWorkspace: 0,
          workspaces: [{ id: 0, name: 'Workspace 1', active: true }],
          windowCount: 1
        },
        children: ['panel', 'win']
      }
    },
    {
      op: 'add',
      path: '/elements/panel',
      value: {
        type: 'DesktopPanel',
        props: {
          host: 'gnoppix',
          display: ':0',
          activeWorkspace: 0,
          workspaces: [{ id: 0, name: 'Workspace 1', active: true }],
          windows: [{ id: 'terminal', title: 'Terminal', focused: true, minimized: false }],
          launchers: [{ id: 'terminal', label: 'Terminal' }]
        }
      }
    },
    {
      op: 'add',
      path: '/elements/win',
      value: {
        type: 'DesktopWindow',
        props: {
          windowId: 'terminal',
          title: 'Terminal',
          wmClass: '3tched.TerminalPane',
          x: 40,
          y: 60,
          width: 720,
          height: 420,
          focused: true,
          minimized: false,
          workspace: 0,
          kind: 'terminal'
        },
        children: ['pane']
      }
    },
    {
      op: 'add',
      path: '/elements/pane',
      value: {
        type: 'TerminalPane',
        props: { cwd: '/home/gnoppix', output: 'gnoppix@host:~$ ', lastExit: null, running: false }
      }
    }
  ]);
  validateDesktopSpec(fixture);
</script>

<script lang="ts">
  import { onMount } from 'svelte';
  import { JsonUIProvider, Renderer } from '@json-render/svelte';
  import { xfceRegistry } from '../../container-chat/desktop/xfce-registry';
  import { DesktopLink } from '../../container-chat/app/desktop-link';
  import { setDesktopLink } from '../../container-chat/desktop/action-context';

  // Dev servers and tests mount it; a production build only when flagged.
  const enabled = import.meta.env.DEV || import.meta.env.VITE_DESKTOP_HARNESS === '1';
  let spec = $state.raw<Spec | null>(fixture);
  let note = $state('');
  let live = $state(false);
  let link = $state.raw<DesktopLink | null>(null);
  setDesktopLink(() => link);

  onMount(() => {
    if (!enabled) return;
    live = new URLSearchParams(location.search).get('live') === '1';
    if (!live) return;
    spec = null;
    const active = DesktopLink.connect();
    link = active;
    const detach = active.attachSpec((next) => { spec = next; }, (value) => { note = value; });
    const close = () => {
      window.removeEventListener('pagehide', close);
      detach();
      active.close();
      link = null;
      spec = null;
      note = '';
    };
    window.addEventListener('pagehide', close);
    return close;
  });
</script>

<svelte:head><title>Desktop harness</title></svelte:head>

{#if enabled}
  <div class="frame" data-harness="desktop">
    <JsonUIProvider>
      {#if spec}
        <Renderer spec={spec} registry={xfceRegistry} />
      {/if}
    </JsonUIProvider>
    {#if live && note}
      <div class="note">{note}</div>
    {/if}
  </div>
{:else}
  <p>Desktop harness is off. Build with VITE_DESKTOP_HARNESS=1 to mount the fixture.</p>
{/if}

<style>
  .frame {
    position: fixed;
    inset: 0;
    background: #000;
    overflow: hidden;
    z-index: 0;
  }
  .note {
    position: fixed;
    left: 12px;
    bottom: 12px;
    z-index: 10;
    padding: 4px 8px;
    background: rgba(0, 0, 0, 0.7);
    color: #fff;
    font: 12px sans-serif;
  }
</style>
