<script lang="ts" module>
  import { watchPainting } from './painting';
  import { defineCatalog } from '@json-render/core';
  import { defineRegistry, JsonUIProvider, Renderer, schema } from '@json-render/svelte';
  import { z } from 'zod';
  import WorkspaceHome, { setWorkspace, type Destination } from './WorkspaceHome.svelte';
  import ModelModePicker from './ModelModePicker.svelte';
  import GalleryControls from './GalleryControls.svelte';
  import DesktopProvisioning from './DesktopProvisioning.svelte';
  import DesktopFrame from './DesktopFrame.svelte';
  import DesktopSettings from './DesktopSettings.svelte';
  import SealsPanel from './SealsPanel.svelte';
  import LiveLogPanel from './LiveLogPanel.svelte';
  import RoutingPanel from './RoutingPanel.svelte';
  import GrantAdmin from './GrantAdmin.svelte';
  import { setRoutingReader } from './routing';
  import ConfirmationShell from './ConfirmationShell.svelte';
  import ServiceAdmin from './ServiceAdmin.svelte';
  import NativeAccess from './NativeAccess.svelte';
  import NativePlayers from './NativePlayers.svelte';
  import { provisioningProps, setProvisioning } from '../app/provisioning';
  import { setDesktopSession } from '../app/session';

  // Never expose provisioning or publication controls to model-authored canvas elements.
  const hostCatalog = defineCatalog(schema, { components: {
    WorkspaceHome: {
      props: z.strictObject({ compact: z.boolean() }),
      description: 'Navigate the mounted workspace and its available tools without opening a desktop.'
    },
    DesktopProvisioning: {
      props: provisioningProps,
      description: 'Review and confirm an authorized human provisioning plan and its Desktop choice.'
    },
    GalleryControls: {
      props: z.strictObject({ view: z.enum(['candidates', 'catalog']) }),
      description: 'Review private candidates and manage shared catalog entries.'
    },
    DesktopSettings: {
      props: z.strictObject({}),
      description: 'Show the committed desktop mode and phase and change them only through the sealed setting.'
    },
    DesktopFrame: {
      props: z.strictObject({}),
      description: 'Admitted desktop. Fills the chatbot canvas background while the workspace is attached.'
    },
    SealsPanel: {
      props: z.strictObject({}),
      description: "Agents' sealed reports with their tool calls, read from the Snowball ledger."
    },
    LiveLogPanel: {
      props: z.strictObject({}),
      description: 'Live log of the Snowball ledger: every entry, agents\' handoffs as they work, and host procfs readings.'
    },
    GrantAdmin: {
      props: z.strictObject({}),
      description: 'Review direct and inherited capabilities and confirm a single administrative grant change.'
    },
    RoutingPanel: {
      props: z.strictObject({}),
      description: 'Recorded routing decisions with the schema tags and policies behind them, read from the sealed routing methods.'
    },
    ConfirmationShell: {
      props: z.strictObject({}),
      description: 'Show the caller\'s own pending disruptive actions and send an explicit accept or decline.'
    },
    ServiceAdmin: {
      props: z.strictObject({}),
      description: 'List the backend services the caller may manage and send only the permitted actions.'
    },
    NativeAccess: {
      props: z.strictObject({}),
      description: 'Show native app access (local consent intersected with grants) and turn it off. Never turns it on.'
    },
    NativePlayers: {
      props: z.strictObject({}),
      description: 'List the native media players the caller may see and send only their permitted, typed actions.'
    }
  }, actions: {} });
  const { registry } = defineRegistry(hostCatalog, { components: { WorkspaceHome, DesktopProvisioning, DesktopSettings, DesktopFrame, GalleryControls, SealsPanel, LiveLogPanel, RoutingPanel, GrantAdmin, ConfirmationShell, ServiceAdmin, NativeAccess, NativePlayers } });
</script>

<script lang="ts">
  // The desktop: full-bleed canvas with the floating chat drawer and model
  // picker over it, all on one mounted session. Named for what it composes —
  // it hosts the json-render `Desktop*` elements (DesktopFrame, DesktopSettings,
  // DesktopProvisioning) — not for the SDK layers it sits between:
  //   transport  `src/chat/door-chat-http.ts` (AI SDK `DefaultChatTransport`)
  //   stream     `src/container-chat/app/ChatPanel.svelte` + `render-stream.ts`
  //              (chat-sdk turn chunks, one per door `/api/chat` event)
  //   renderer   `@json-render/svelte` `JsonUIProvider` + `Renderer` here
  import Canvas from '../canvas/Canvas.svelte';
  import ChatPanel from '../app/ChatPanel.svelte';
  import { onDestroy, tick } from 'svelte';
  import { galleryFor, setGallery, type Gallery } from '../app/gallery';
  import { comicComponents } from '../canvas/registry';
  import { withComicComponents } from '../catalog/comic-components';
  import ChatDock, { type DockSize } from './ChatDock.svelte';
  import TopBar from './TopBar.svelte';
  import { builtInSkeleton, splitSpec, type Slot } from './skeleton';
  import type { DesktopLink } from '../app/desktop-link';
  import type { Session } from '../app/session';
  import type { ChatMode } from '../../chat/chat-mode';
  import '../canvas/forma.css';
  import { toStateTree } from '../state/reducer';
  import type { Spec } from '@json-render/svelte';
  let { session = null, openChat = false }: { session?: Session | null; openChat?: boolean } = $props();
  // Specs are replaced wholesale, never mutated: keep them out of deep
  // reactive proxies so a streamed rebuild does not pay proxy traversal
  // over the whole element tree on every chunk.
  let spec = $state.raw<Spec | null>(null);
  // A gallery preview has no originating turn. A mode change must never
  // restyle a generator response as an ordinary chat response or vice versa.
  let viewMode = $state<ChatMode>();
  const context = $derived(session?.context);
  const forma = $derived(viewMode !== undefined && viewMode !== 'ui_render' && viewMode === $context?.mode);
  // Gallery mutations happen once on a completed render, never on a partial patch.
  let galleryRevision = $state(0);
  let saveStatus = $state.raw<{ gallery: Gallery; message: string; error?: boolean }>();
  const workspaceName = $derived(session?.workspaceName);
  const catalog = $derived(session?.catalog);
  const provisioning = $derived(session?.provisioning);
  // The desktop is whatever the link carries. The sealed surface member only
  // declares it (and names the frame); it must not decide whether it shows.
  const desktopDeclared = $derived(session?.desktopSurface);
  const desktopIssue = $derived(session?.desktopIssue);
  const sealsSurface = $derived(session?.sealsSurface);
  const livelogSurface = $derived(session?.livelogSurface);
  const routingSurface = $derived(session?.routingSurface);
  const grantSurface = $derived(session?.grantSurface);
  let ownedLink = $state<DesktopLink | null>(null);
  let view = $state<'home' | 'generated' | 'desktop'>('home');
  let toolsOpen = $state(false);
  let toolId = $state<string>();
  let content: HTMLElement;
  let toolsPanel: HTMLDivElement;
  let topBar: ReturnType<typeof TopBar>;
  let dock: ReturnType<typeof ChatDock>;

  function toggleTools() {
    toolsOpen = !toolsOpen;
    toolId = undefined;
    if (toolsOpen) void tick().then(() => toolsPanel?.focus());
  }
  function selectView(next: typeof view) {
    toolsOpen = false;
    toolId = undefined;
    pickerOpen = false;
    view = next;
    void tick().then(() => content?.focus());
  }
  function home() {
    chatSize = 'min';
    selectView('home');
  }
  // A streaming turn rebuilds its spec per chunk. Apply the latest spec
  // at most once per animation frame; intermediate patches are superseded
  // before they can trigger layout.
  let pendingTurn: { next: Spec; mode: ChatMode; messageId: string } | undefined;
  let displayedMessage: string | undefined;
  let turnFrame = 0;
  onDestroy(() => {
    if (turnFrame) cancelAnimationFrame(turnFrame);
  });
  function showTurn(next: Spec, mode: ChatMode, messageId: string) {
    pendingTurn = { next, mode, messageId };
    if (turnFrame) return;
    turnFrame = requestAnimationFrame(() => {
      turnFrame = 0;
      const turn = pendingTurn;
      pendingTurn = undefined;
      if (!turn) return;
      viewMode = turn.mode;
      spec = turn.next;
      if (turn.messageId !== displayedMessage) {
        displayedMessage = turn.messageId;
        if (view === 'home' && !toolsOpen) view = 'generated';
      }
    });
  }
  setProvisioning(() => $provisioning!);
  setDesktopSession(() => session ?? null);
  setRoutingReader(() => session?.routing ?? null);
  const components = $derived($catalog?.components);
  const galleryApi = $derived(session && components ? galleryFor(session) : null);
  // Plugin state for the canvas's read-only /plugins tree: the feed, plus frames a chat turn's
  // render stream carries.
  let feeds = $state<Record<string, unknown>>({});
  $effect(() => {
    const s = session;
    if (!s) return;
    feeds = toStateTree(s.feeds);
    const stopFeeds = s.onFeeds((state) => (feeds = toStateTree(state)));
    const stopDesktop = s.watchDesktop(() => selectView('desktop'));
    const stopLink = s.desktopLink.subscribe(value => { ownedLink = value; });
    return () => {
      stopFeeds();
      stopDesktop();
      stopLink();
    };
  });
  const skeleton = builtInSkeleton;
  let navHeight = $state(0);
  let topHeight = $state(0);
  const available = $derived.by(() => {
    const names = new Set<string>();
    if (components?.length) {
      for (const { name } of withComicComponents(components)) {
        // Navigation and compliance are shell views, not shareable chat elements.
        if (name !== 'ContainerNavigation' && name !== 'CompliancePage' && Object.hasOwn(comicComponents, name)) names.add(name);
      }
    }
    return names;
  });
  function canPreview(view: Spec) {
    return Object.values(view.elements).every(el => available.has(el.type));
  }
  setGallery(() => ({
    api: galleryApi!, components: components!, feeds, canPreview,
    show: (shown) => {
      viewMode = undefined;
      spec = shown;
      selectView('generated');
    }
  }));
  async function saveRendering(next: Spec) {
    const gallery = galleryApi;
    if (!gallery) return;
    saveStatus = { gallery, message: 'Saving private candidate…' };
    try {
      if (!canPreview(next)) throw new Error('The reply used an unavailable component. Ask for a view using the current canvas catalog.');
      const saved = await gallery.saveCandidate(next);
      if (gallery === galleryApi) {
        saveStatus = { gallery, message: `Saved “${saved.name}” to your private candidates.` };
        galleryRevision += 1;
      }
    } catch (reason) {
      if (gallery === galleryApi) {
        saveStatus = { gallery, error: true, message: reason instanceof Error ? reason.message : 'The rendering could not be saved.' };
      }
    }
  }
  type Drawer = Extract<Slot, { kind: 'drawer' }>;
  type Row = Extract<Slot, { kind: 'row' }>;
  const drawer = (holds: Drawer['holds']) => skeleton.slots.find((s): s is Drawer => s.kind === 'drawer' && s.holds === holds);
  const picker = $derived(drawer('model_mode'));
  const chat = $derived(drawer('chat'));
  const nav = $derived(skeleton.slots.find((s): s is Row => s.kind === 'row'));
  const views = $derived(splitSpec(spec, nav ? [nav.id] : []));
  const hasCanvas = $derived(!!views.canvas && !!components?.length);
  $effect(() => {
    const s = session;
    if (!s) return;
    if (view !== 'desktop') {
      s.setDesktopVisible(false);
      return;
    }
    let painting = true;
    const update = () => s.setDesktopVisible(painting && !document.hidden);
    const pause = () => s.setDesktopVisible(false);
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
    };
  });
  const atHome = $derived(view === 'home' || (view === 'desktop' && !ownedLink && !$desktopIssue));
  const navSpec = $derived(view === 'generated' && nav ? (views.slots[nav.id] ?? null) : null);
  // The skeleton's open flags are the starting state; the user's changes stay in memory.
  let pickerOpen = $state(false);
  let chatSize = $state<DockSize>('min');
  let seeded = false;
  $effect(() => {
    if (seeded || !chat) return;
    seeded = true;
    pickerOpen = picker?.open ?? false;
    chatSize = openChat || chat.open ? 'normal' : 'min';
  });

  // One list for both Home and the compact menu over a canvas. A tool mounts
  // only on selection; individual actions still depend on its own live reads.
  type Tool = {
    id: string;
    label: string;
    description: string;
    type: string;
    props?: Record<string, unknown>;
  };
  const tools = $derived.by(() => {
    const items: Tool[] = [];
    if (!session) return items;
    if (galleryApi) {
      items.push(
        { id: 'candidates', label: 'My candidates', description: 'Show private canvases and review them for publication.', type: 'GalleryControls', props: { view: 'candidates' } },
        { id: 'catalog', label: 'Shared catalog', description: 'Browse and open published pages.', type: 'GalleryControls', props: { view: 'catalog' } }
      );
    }
    if ($sealsSurface) items.push({ id: 'seals', label: 'Seals', description: 'Inspect sealed reports and tool calls.', type: 'SealsPanel' });
    if ($livelogSurface) items.push({ id: 'log', label: 'Live log', description: 'Follow ledger entries and agent handoffs.', type: 'LiveLogPanel' });
    if ($routingSurface) items.push({ id: 'routing', label: 'Routing', description: 'Inspect routing decisions, tags and policies.', type: 'RoutingPanel' });
    if ($grantSurface) items.push({ id: 'grants', label: 'Grants & capabilities', description: 'Review direct and inherited access.', type: 'GrantAdmin' });
    if ($provisioning) items.push({ id: 'provision', label: 'Workspace provisioning', description: 'Review an authorized provisioning plan.', type: 'DesktopProvisioning', props: $provisioning.props });
    items.push(
      { id: 'services', label: 'Backend services', description: 'Check which services you can manage.', type: 'ServiceAdmin' },
      { id: 'apps', label: 'Native app access', description: 'Check the connection to local applications.', type: 'NativeAccess' },
      { id: 'players', label: 'Native players', description: 'Find available media players.', type: 'NativePlayers' }
    );
    return items;
  });
  const selectedTool = $derived(tools.find(item => item.id === toolId));
  // Other surfaces may arrive while someone is reviewing a form. Recreate it
  // only when the selected tool or its own backing authority changes.
  const toolOwner = $derived(selectedTool?.type === 'GalleryControls' ? galleryApi :
    selectedTool?.type === 'DesktopProvisioning' ? $provisioning : session);
  function openTool(id: string) {
    toolId = id;
    toolsOpen = true;
    void tick().then(() => {
      if (toolsPanel) {
        toolsPanel.scrollTop = 0;
        toolsPanel.focus();
      }
    });
  }
  const destinations = $derived.by(() => {
    const entries: Destination[] = [];
    if (session && chat) entries.push({
      label: 'Chat & modes', description: 'Ask a question or change your chat mode.',
      open: () => { toolsOpen = false; void dock.expand(); }
    });
    if (hasCanvas) entries.push({
      label: 'Generated canvas', description: 'Return to your current page.',
      open: () => selectView('generated')
    });
    for (const item of tools) entries.push({
      label: item.label, description: item.description, open: () => openTool(item.id)
    });
    if (session) entries.push({
      label: 'Settings', description: 'Review model choices and desktop settings.',
      open: () => { toolsOpen = false; topBar.showSettings(); }
    });
    return entries;
  });
  setWorkspace(() => ({ name: $workspaceName, destinations }));
</script>
{#snippet settings()}
  {#if picker}
    <ModelModePicker {session} ondone={() => (pickerOpen = false)} />
  {/if}
  <JsonUIProvider>
    <Renderer {registry} spec={{ root: 'desktop-settings', elements: {
      'desktop-settings': { type: 'DesktopSettings', props: {} }
    } }} />
  </JsonUIProvider>
{/snippet}
{#snippet launcher(compact: boolean)}
  <JsonUIProvider>
    <Renderer {registry} spec={{ root: 'home', elements: {
      home: { type: 'WorkspaceHome', props: { compact } }
    } }} />
  </JsonUIProvider>
{/snippet}
<div class="page" style:--nav-h="{navSpec ? navHeight : 0}px" style:--top-h="{topHeight}px">
  <div class="header" bind:clientHeight={topHeight}>
    <TopBar bind:this={topBar} title="Workspace" onhome={home} bind:open={pickerOpen} children={session ? settings : undefined} />
    {#if session}
      <!-- Trusted shell, host catalog only: generated specs cannot reach it. -->
      <JsonUIProvider>
        <Renderer {registry} spec={{ root: 'confirmations', elements: {
          confirmations: { type: 'ConfirmationShell', props: {} }
        } }} />
      </JsonUIProvider>
    {/if}
  </div>
  <main class="canvas" aria-label="Workspace" bind:this={content} tabindex="-1">
    {#if atHome && !toolsOpen}
      <div class="background-frame generated">
        {@render launcher(false)}
        {#if $catalog?.error}
          <p class="panel" role="alert">Canvas and gallery unavailable: {$catalog.error}</p>
        {/if}
      </div>
    {:else if view === 'desktop' && (ownedLink || $desktopIssue)}
      {#key ownedLink}
        <div class="background-frame" data-declared={$desktopDeclared ? 'yes' : 'no'}>
          <JsonUIProvider>
            <Renderer {registry} spec={{ root: 'desktop', elements: {
              desktop: { type: 'DesktopFrame', props: {} }
            } }} />
          </JsonUIProvider>
        </div>
      {/key}
    {/if}
    {#if views.canvas && components?.length}
      <div class="background-frame generated" hidden={view !== 'generated'}>
        <Canvas spec={views.canvas} {components} {feeds} {forma} />
      </div>
    {:else if view === 'generated'}
      <p class="panel" role="status">{$catalog?.error || 'Loading the sealed catalog for the canvas…'}</p>
    {/if}
    {#if session && !atHome}
      <button class="tools" type="button" aria-expanded={toolsOpen} aria-controls="workspace-tools" onclick={toggleTools}>
        {toolsOpen ? 'Hide tools' : 'Gallery & tools'}
      </button>
    {/if}
    <div class="column" class:full={atHome} id="workspace-tools" hidden={!toolsOpen}
      bind:this={toolsPanel} tabindex="-1" role="region" aria-label={selectedTool?.label ?? 'Gallery & tools'}>
      {#if toolsOpen}
        {#if selectedTool}
          {#if !atHome}
            <button type="button" onclick={() => { toolId = undefined; toolsPanel.focus(); }}>Back to tools</button>
          {/if}
          {#if selectedTool.type === 'GalleryControls' && saveStatus?.gallery === galleryApi}
            <p class="panel" role={saveStatus.error ? 'alert' : 'status'}>{saveStatus.message}</p>
          {/if}
          {#key toolOwner}
            {#key selectedTool.type === 'GalleryControls' ? `${selectedTool.id}:${galleryRevision}` : selectedTool.id}
              <JsonUIProvider>
                <Renderer {registry} spec={{ root: 'tool', elements: {
                  tool: { type: selectedTool.type, props: selectedTool.props ?? {} }
                } }} />
              </JsonUIProvider>
            {/key}
          {/key}
        {:else}
          {@render launcher(true)}
          {#if $catalog?.error}
            <p role="alert">Canvas and gallery unavailable: {$catalog.error}</p>
          {/if}
        {/if}
      {/if}
    </div>
  </main>
  {#if chat}
    <ChatDock bind:this={dock} bind:size={chatSize} title="Chat" bottom="{navSpec ? navHeight : 0}px" top="{topHeight}px">
      {#if session}
        <ChatPanel {session} onview={showTurn} oncomplete={saveRendering} />
      {:else}
        <p class="placeholder">Not connected yet.</p>
      {/if}
    </ChatDock>
  {/if}
  {#if nav && navSpec}
    <nav class="nav-row" aria-label="Navigation" bind:clientHeight={navHeight}>
      <Canvas spec={navSpec} {components} label="Navigation" compact />
    </nav>
  {/if}
</div>
<style>
  .page {
    min-height: 100vh;
    background: var(--paper);
  }
  .header {
    position: sticky;
    top: 0;
    z-index: 7;
    background: var(--paper);
  }
  .background-frame {
    position: fixed;
    inset: var(--top-h) 0 var(--nav-h);
    z-index: 0;
  }
  .generated { overflow: auto; padding-bottom: 5rem; }
  .tools {
    position: fixed;
    left: .75rem;
    bottom: calc(var(--nav-h) + .5rem);
    z-index: 5;
    border: 3px solid var(--ink);
    background: var(--pop-yellow);
    color: var(--ink);
    padding: .4rem .65rem;
    font-weight: 700;
    cursor: pointer;
  }
  .column {
    position: fixed;
    inset: calc(var(--top-h) + .5rem) auto calc(var(--nav-h) + 4rem) .75rem;
    z-index: 1;
    width: min(36rem, calc(100% - 1.5rem));
    padding: 1rem;
    box-sizing: border-box;
    overflow: auto;
    border: var(--outline);
    background: var(--paper);
  }
  .nav-row {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 4;
    background: var(--ink);
    border-top: var(--outline);
    padding: 0.45rem 0.5rem;
    max-height: 30vh;
    overflow: auto;
  }
  /* Whatever the chatbot puts in the row reads as a strip of panels. */
  .nav-row :global(button) {
    border: 3px solid var(--ink);
    box-shadow: 0 3px 0 var(--paper);
  }
  .placeholder {
    margin: 1rem;
    font-weight: 700;
  }
  .column.full {
    inset: var(--top-h) 0 0;
    width: auto;
    border: 0;
    padding: 1.5rem max(1rem, (100% - 65rem) / 2) 5rem;
  }
</style>
