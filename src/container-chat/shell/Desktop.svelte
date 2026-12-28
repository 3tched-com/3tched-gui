<script lang="ts" module>
  import { watchPainting } from './painting';
  import { defineCatalog } from '@json-render/core';
  import { defineRegistry, JsonUIProvider, Renderer, schema } from '@json-render/svelte';
  import { z } from 'zod';
  import { admittedHome, workspaceFrame } from '../app/home';
  import { sameJson } from '../../chat/mounted-catalog-contract';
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
  const { registry } = defineRegistry(hostCatalog, { components: { DesktopProvisioning, DesktopSettings, DesktopFrame, GalleryControls, SealsPanel, LiveLogPanel, RoutingPanel, GrantAdmin, ConfirmationShell, ServiceAdmin, NativeAccess, NativePlayers } });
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
  import { galleryFor, readHome, setGallery, type Gallery } from '../app/gallery';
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
  const workspaceSurfaces = $derived(session?.workspaceSurfaces);
  const canvasPin = $derived(session?.canvasPin);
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
  let toolsVisited = $state(false);
  let galleryView = $state<'candidates' | 'catalog'>('candidates');
  type Surface = 'seals' | 'livelog' | 'grants' | 'routing';
  let surfaceView = $state<Surface | null>(null);
  let showProvisioning = $state(false);
  let composer: ReturnType<typeof ChatPanel>;
  const panels: Record<string, HTMLDivElement> = {};
  const services = [
    { id: 'services', type: 'ServiceAdmin', label: undefined },
    { id: 'apps', type: 'NativeAccess', label: 'Native app access' },
    { id: 'players', type: 'NativePlayers', label: 'Native players' }
  ] as const;
  const surfaceTabs = $derived([
    { id: 'seals', label: 'Seals', available: $sealsSurface },
    { id: 'livelog', label: 'Live log', available: $livelogSurface },
    { id: 'grants', label: 'Grants & capabilities', available: $grantSurface },
    { id: 'routing', label: 'Routing', available: $routingSurface }
  ] as const);
  let content: HTMLElement;
  let toolsPanel: HTMLDivElement;
  let topBar: ReturnType<typeof TopBar>;
  let dock: ReturnType<typeof ChatDock>;

  function toggleTools() {
    toolsOpen = !toolsOpen;
    if (toolsOpen) {
      toolsVisited = true;
      void tick().then(() => toolsPanel?.focus());
    } else showProvisioning = false;
  }
  function selectView(next: typeof view) {
    toolsOpen = false;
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
  let displayedMessage = $state<string>();
  let committed = $state.raw<Spec>();
  let previous: { spec: Spec | null; mode?: ChatMode; messageId?: string } | undefined;
  function discardPreview(messageId: string) {
    if (pendingTurn?.messageId === messageId) pendingTurn = undefined;
    if (displayedMessage !== messageId || !previous) return;
    spec = previous.spec;
    displayedMessage = previous.messageId;
    viewMode = previous.mode;
    previous = undefined;
    if (!spec && view === 'generated') view = 'home';
  }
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
      if (turn.messageId !== displayedMessage) previous = { spec, mode: viewMode, messageId: displayedMessage };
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
  let homeRevision = $state(0);
  const galleryForma = $derived($context?.mode != null && $context.mode !== 'ui_render');
  setGallery(() => ({
    api: galleryApi!, components: components!, feeds, canPreview,
    forma: galleryForma,
    ondelete: () => { homeRevision++; },
    show: (shown) => {
      viewMode = $context?.mode;
      displayedMessage = undefined;
      committed = undefined;
      spec = shown;
      selectView('generated');
    }
  }));
  let restored = $state.raw<Spec>();
  let homeRead = $state('');
  let designation = $state.raw<{ shown: Spec; drawing: Spec; pin: string; gallery: Gallery }>();
  let latestDrawing: Spec | undefined;
  let choosing = $state(false);
  let choiceStatus = $state('');
  let choiceError = $state('');
  let readController: AbortController | undefined;

  $effect(() => {
    homeRevision;
    const gallery = galleryApi;
    const pin = $canvasPin;
    restored = undefined;
    homeRead = gallery && !pin ? 'Waiting for the chat catalog to verify saved home pages.' : '';
    designation = undefined;
    if (!gallery || !pin) return;
    const controller = new AbortController();
    readController = controller;
    homeRead = 'Checking for a saved home…';
    void readHome(gallery, controller.signal).then(item => {
      if (controller.signal.aborted) return;
      restored = item && admittedHome(item, pin, canPreview);
      homeRead = '';
    }).catch(() => {
      if (!controller.signal.aborted) homeRead = 'Your saved home could not be verified. Showing workspace navigation.';
    });
    return () => controller.abort();
  });

  async function chooseHome(event: MouseEvent) {
    const choice = designation;
    if (!event.isTrusted || choosing || !choice || choice.shown !== spec ||
        choice.gallery !== galleryApi || choice.pin !== $canvasPin) return;
    choosing = true;
    choiceStatus = 'Saving a private copy for Home…';
    choiceError = '';
    // A nonterminal receipt may still have committed. Consume this gesture
    // once; do not retry a write even when a subsequent read fails.
    designation = undefined;
    try {
      const saved = await choice.gallery.saveCandidate(choice.drawing, true);
      const current = await readHome(choice.gallery);
      if (choice.gallery !== galleryApi || choice.pin !== $canvasPin) return;
      if (!current || current.candidate_id !== saved.candidate_id || current.content_hash !== saved.content_hash ||
          current.spec_hash !== saved.spec_hash || !sameJson(saved.spec, choice.drawing) ||
          !sameJson(current.spec, choice.drawing)) throw new Error('Home readback differs.');
      const drawing = admittedHome(current, choice.pin, canPreview);
      readController?.abort();
      homeRead = '';
      restored = drawing;
      galleryRevision++;
      choiceStatus = 'Saved as your private home.';
    } catch {
      choiceStatus = '';
      choiceError = 'Home change not confirmed. Check My candidates and reload before trying again.';
    } finally { choosing = false; }
  }

  async function saveRendering(next: Spec) {
    committed = next;
    const gallery = galleryApi;
    if (!gallery) return;
    const pin = $canvasPin;
    latestDrawing = next;
    designation = undefined;
    if (!choosing) choiceStatus = choiceError = '';
    // Only the authoritative, completed chat drawing is eligible for a private save.
    const candidate = next;
    saveStatus = { gallery, message: 'Saving private candidate…' };
    try {
      if (!canPreview(candidate)) throw new Error('The reply used an unavailable component. Ask for a view using the current canvas catalog.');
      const saved = await gallery.saveCandidate(candidate);
      if (gallery === galleryApi && latestDrawing === next) {
        saveStatus = { gallery, message: `Saved “${saved.name}” to your private candidates.` };
        galleryRevision += 1;
        if (pin && pin === $canvasPin && !candidate.state) {
          try {
            const admitted = admittedHome(saved, pin, canPreview);
            if (!sameJson(admitted, candidate)) throw new Error('Saved drawing differs.');
            designation = { shown: next, drawing: candidate, pin, gallery };
          } catch {
            choiceError = 'Only an admitted read-only chat drawing can be used as Home.';
          }
        }
      }
    } catch (reason) {
      if (gallery === galleryApi && latestDrawing === next) {
        choiceError = 'Private save not confirmed. Check My candidates before trying again.';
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

  function openTools(panel: string, surface: Surface | null = null) {
    toolsVisited = toolsOpen = true;
    surfaceView = surface;
    showProvisioning = panel === 'provision';
    if (panel === 'candidates' || panel === 'catalog') galleryView = panel;
    void tick().then(() => {
      const target = panels[panel === 'candidates' || panel === 'catalog' ? 'surface' : panel] ?? toolsPanel;
      target?.focus();
      target?.scrollIntoView({ block: 'nearest' });
    });
  }

  // The host supplies only handlers for mounted controls. Links are ordinary
  // Canvas elements; neither the reference menu nor a saved spec grants access.
  const workspace = $derived.by(() => {
    const navigation = new Map<string, () => void>();
    const links: { id: string; href: string; label?: string }[] = [];
    function add(id: string, open: () => void, label?: string) {
      const href = `#workspace-${id}`;
      if (navigation.has(href)) return;
      navigation.set(href, open);
      links.push({ id, label, href });
    }
    if (session) {
      if (chat) add('chat', () => void dock.expand(), 'Chat');
      if (picker) add('settings', () => topBar.showSettings(), 'Settings');
      if (hasCanvas) add('generated', () => selectView('generated'), 'Generated canvas');
      if (galleryApi) {
        add('gallery', () => openTools('candidates'), 'My candidates');
        add('catalog', () => openTools('catalog'), 'Shared catalog');
      }
      for (const { id, label } of services) add(id, () => openTools(id), label);
      if ($provisioning) add('provision', () => openTools('provision'), 'Workspace provisioning');
      for (const surface of $workspaceSurfaces ?? []) {
        const { name, schema } = surface;
        const tab = surfaceTabs.find(item => item.id === name);
        if (tab) {
          if (tab.available) add(tab.id, () => openTools('surface', tab.id), tab.label);
        } else if (name === 'browser.desktop') {
          if ($desktopDeclared) add(name, () => topBar.showSettings(), 'Desktop settings');
        } else if (chat && surface.canvas) {
          const subject = name.replace(/[_.-]+/gu, ' ');
          add(`render-${name}`, () => {
            composer.prepareView(name, schema);
            void dock.expand();
          }, `Render ${subject} in chat`);
        }
      }
    }
    links.push({ id: 'compliance', href: '/compliance', label: 'Compliance' });
    const title = restored ? 'Workspace features' : $workspaceName ? `Welcome to ${$workspaceName}` : 'Welcome to your workspace';
    return { spec: workspaceFrame(title, links), navigation };
  });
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
    {#if atHome}
      <div class="background-frame generated home">
        {#if components?.length}
          {#if restored}
            <svelte:boundary>
              <Canvas spec={restored} {components} {feeds} actions={$catalog?.actions} label="My home" navigation={workspace.navigation} compact />
              {#snippet failed()}<p role="alert">The saved home could not be displayed.</p>{/snippet}
            </svelte:boundary>
          {/if}
          {#if ['Stack', 'Heading', 'Card', 'Link'].every(name => available.has(name))}
            <nav aria-label="Workspace features">
              <Canvas spec={workspace.spec} {components} label="Workspace navigation" navigation={workspace.navigation} compact />
            </nav>
          {:else}
            <p role="alert">Workspace navigation is unavailable in this catalog. Chat and tools are still available.</p>
          {/if}
          {#if homeRead}<p role="status">{homeRead}</p>{/if}
        {:else if $catalog?.error}
          <p class="panel" role="alert">Canvas and gallery unavailable: {$catalog.error}</p>
        {:else}
          <p role="status">Loading workspace components…</p>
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
        {#if designation?.shown === spec && !choosing}
          <button type="button" class="choose" onclick={chooseHome}>Use as home</button>
        {/if}
        {#if choiceStatus}<p role="status">{choiceStatus}</p>{/if}
        {#if choiceError}<p role="alert">{choiceError}</p>{/if}
        {#key displayedMessage}
          <Canvas spec={views.canvas} {components} {feeds} {forma} actions={$catalog?.actions}
            invokePlugin={session && committed === spec ? session.call.bind(session) : undefined} />
        {/key}
      </div>
    {:else if view === 'generated'}
      <p class="panel" role="status">{$catalog?.error || 'Loading the sealed catalog for the canvas…'}</p>
    {/if}
    {#if session}
      <button class="tools" type="button" aria-expanded={toolsOpen} aria-controls="workspace-tools" onclick={toggleTools}>
        {toolsOpen ? 'Hide tools' : 'Gallery & tools'}
      </button>
    {/if}
    <div class="column" id="workspace-tools" hidden={!toolsOpen} bind:this={toolsPanel}
      tabindex="-1" role="region" aria-label="Gallery & tools">
      {#if session && toolsVisited}
        {#if hasCanvas && view !== 'generated'}
          <button type="button" onclick={() => selectView('generated')}>Generated canvas</button>
        {/if}
        {#if $provisioning}
          <div bind:this={panels.provision} tabindex="-1">
            <button type="button" aria-expanded={showProvisioning} onclick={() => (showProvisioning = !showProvisioning)}>
              {showProvisioning ? 'Hide workspace provisioning' : 'Review workspace provisioning'}
            </button>
            {#if showProvisioning}
              {#key $provisioning}
                <JsonUIProvider>
                  <Renderer {registry} spec={{ root: 'provision', elements: {
                    provision: { type: 'DesktopProvisioning', props: $provisioning.props }
                  } }} />
                </JsonUIProvider>
              {/key}
            {/if}
          </div>
        {/if}
        {#each services as { id, type } (id)}
          <div bind:this={panels[id]} tabindex="-1">
            <JsonUIProvider>
              <Renderer {registry} spec={{ root: id, elements: { [id]: { type, props: {} } } }} />
            </JsonUIProvider>
          </div>
        {/each}
        <div bind:this={panels.surface} tabindex="-1">
          {#if surfaceTabs.some(tab => tab.available)}
            <nav class="gallery-switch" aria-label="View">
              <button type="button" aria-pressed={!surfaceView} onclick={() => (surfaceView = null)}>Gallery</button>
              {#each surfaceTabs as tab (tab.id)}
                {#if tab.available}
                  <button type="button" aria-pressed={surfaceView === tab.id} onclick={() => (surfaceView = tab.id)}>{tab.label}</button>
                {/if}
              {/each}
            </nav>
          {/if}
          {#if $sealsSurface && surfaceView === 'seals'}
            <JsonUIProvider>
              <Renderer {registry} spec={{ root: 'seals', elements: {
                seals: { type: 'SealsPanel', props: {} }
              } }} />
            </JsonUIProvider>
          {:else if $livelogSurface && surfaceView === 'livelog'}
            <JsonUIProvider>
              <Renderer {registry} spec={{ root: 'livelog', elements: {
                livelog: { type: 'LiveLogPanel', props: {} }
              } }} />
            </JsonUIProvider>
          {:else if $grantSurface && surfaceView === 'grants'}
            <JsonUIProvider>
              <Renderer {registry} spec={{ root: 'grants', elements: {
                grants: { type: 'GrantAdmin', props: {} }
              } }} />
            </JsonUIProvider>
          {:else if $routingSurface && surfaceView === 'routing'}
            <JsonUIProvider>
              <Renderer {registry} spec={{ root: 'routing', elements: {
                routing: { type: 'RoutingPanel', props: {} }
              } }} />
            </JsonUIProvider>
          {:else if galleryApi}
            <div>
              <nav class="gallery-switch" aria-label="Gallery">
                <button type="button" aria-pressed={galleryView === 'candidates'} onclick={() => (galleryView = 'candidates')}>Candidates</button>
                <button type="button" aria-pressed={galleryView === 'catalog'} onclick={() => (galleryView = 'catalog')}>Catalog</button>
              </nav>
              {#if saveStatus?.gallery === galleryApi}
                <p class="panel" role={saveStatus.error ? 'alert' : 'status'}>{saveStatus.message}</p>
              {/if}
              {#key galleryApi}
                {#key `${galleryView}:${galleryRevision}`}
                  <JsonUIProvider>
                    <Renderer {registry} spec={{ root: 'gallery', elements: {
                      gallery: { type: 'GalleryControls', props: { view: galleryView } }
                    } }} />
                  </JsonUIProvider>
                {/key}
              {/key}
            </div>
          {:else if $catalog?.error}
            <p role="alert">Canvas and gallery unavailable: {$catalog.error}</p>
          {:else}
            <p role="status">Loading the sealed catalog for canvas and gallery…</p>
          {/if}
        </div>
      {/if}
    </div>
  </main>
  {#if chat}
    <ChatDock bind:this={dock} bind:size={chatSize} title="Chat" bottom="{navSpec ? navHeight : 0}px" top="{topHeight}px">
      {#if session}
        <ChatPanel bind:this={composer} {session} onview={showTurn} oncomplete={saveRendering} ondiscard={discardPreview} />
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
  .home { padding: clamp(1rem, 4vw, 3rem) max(1rem, (100% - 65rem) / 2) 6rem; overflow-wrap: anywhere; }
  .home nav :global(.stack) { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 17rem), 1fr)); }
  .home nav :global(.heading) { grid-column: 1 / -1; color: var(--pop-blue); text-shadow: 2px 2px 0 var(--pop-yellow); }
  .home nav :global(.card) { margin: 0; }
  .home nav :global(.link) { display: block; padding: .6rem .25rem; font-size: 1.15rem; font-weight: 700; }
  .home nav :global(a.link:hover), .home nav :global(a.link:focus-visible) { background: var(--pop-yellow); }
  .gallery-switch { display: flex; flex-wrap: wrap; gap: .4rem; margin-bottom: .6rem; }
  .gallery-switch button, .choose {
    border: 3px solid var(--ink);
    background: var(--paper);
    color: var(--ink);
    font-weight: 700;
    padding: .45rem .7rem;
    cursor: pointer;
  }
  .choose { margin: 1rem; background: var(--pop-yellow); }
  .gallery-switch button[aria-pressed='true'] { background: var(--pop-red); color: var(--paper); }
</style>
