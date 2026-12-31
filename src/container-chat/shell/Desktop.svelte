<script lang="ts" module>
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
  import AreaMenu from './AreaMenu.svelte';
  import AreaStatus from './AreaStatus.svelte';
  import { setRoutingReader } from './routing';
  import ConfirmationShell from './ConfirmationShell.svelte';
  import ServiceAdmin from './ServiceAdmin.svelte';
  import NativeAccess from './NativeAccess.svelte';
  import NativePlayers from './NativePlayers.svelte';
  import { provisioningProps, setProvisioning } from '../app/provisioning';
  import { setDesktopSession } from '../app/session';

  // Never expose provisioning or publication controls to model-authored canvas elements.
  const hostCatalog = defineCatalog(schema, { components: {
    AreaMenu: {
      props: z.strictObject({}),
      description: 'The whole site: one pull-down per section, holding every sealed surface the caller can open.'
    },
    AreaStatus: {
      props: z.strictObject({}),
      description: 'The area on the canvas, when it was last rendered, and whether a fresh render is on its way.'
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
  const { registry } = defineRegistry(hostCatalog, { components: { AreaMenu, AreaStatus, DesktopProvisioning, DesktopSettings, DesktopFrame, GalleryControls, SealsPanel, LiveLogPanel, RoutingPanel, GrantAdmin, ConfirmationShell, ServiceAdmin, NativeAccess, NativePlayers } });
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
  import { onDestroy, tick, untrack } from 'svelte';
  import { areaOf, galleryFor, readAreas, readHome, setGallery, type Candidate, type Gallery } from '../app/gallery';
  import { HOST_PLACES, labelOf, menuOf, pageMenu, recallAreas, rememberAreas, setAreaMenu, setAreaStatus, suggestionsFor, type Area } from '../app/areas';
  import { comicComponents } from '../canvas/registry';
  import { withComicComponents } from '../catalog/comic-components';
  import ChatDock, { type DockSize } from './ChatDock.svelte';
  import TopBar from './TopBar.svelte';
  import Busy from './Busy.svelte';
  import { builtInSkeleton, splitSpec, type Slot } from './skeleton';
  import type { Session } from '../app/session';
  import type { ChatMode } from '../../chat/chat-mode';
  import '../canvas/forma.css';
  import { toStateTree } from '../state/reducer';
  import type { Spec } from '@json-render/svelte';
  let { session = null, openChat = false }: { session?: Session | null; openChat?: boolean } = $props();
  // Only the host can supply a desktop attachment. A drawing cannot request
  // one by naming a component, and no replaced item stays mounted.
  const desktopFrame = Symbol('DesktopFrame');
  type Drawing = { spec: Spec; mode?: ChatMode; messageId?: string; complete?: boolean; area?: string; renderedAt?: number; recalled?: boolean };
  let desktopOpen = $state(false);
  let page: HTMLDivElement;
  let actualSize = $state(false);
  let fullscreen = $state(false);
  let displayIssue = $state('');
  async function toggleFullscreen() {
    displayIssue = '';
    try {
      if (document.fullscreenElement === page) await document.exitFullscreen();
      else await page.requestFullscreen();
    } catch {
      displayIssue = 'Fullscreen is unavailable.';
    }
  }
  let newUi = $state(false);
  // What this tab showed last is back with the first paint after a reload. It
  // stays in the tab, and runs nothing: the saved drawing takes its place.
  const LAST_PAGE = '3tched.page';
  function recallPage(): Drawing | undefined {
    try {
      const { spec, mode, area, renderedAt } = JSON.parse(sessionStorage.getItem(LAST_PAGE) ?? '') as Drawing;
      if (Object.hasOwn(spec.elements, spec.root)) return { spec, mode, area, renderedAt, recalled: true };
    } catch {
      return;
    }
  }
  let drawing = $state.raw<Drawing | undefined>(recallPage());
  // The area picked last, until something else takes the canvas.
  let area = $state.raw<Area>();
  let areaWorking = $state(false);
  let areaProblem = $state('');
  let areaPick = 0;
  // Something picked before the page could open it. It opens as soon as it can.
  let waiting = $state<string>();
  const lastRenders = new Map<string, Drawing>();
  // Whether someone typed into what is shown, and the newer render that waits because of it.
  let edited = false;
  let fresh = $state.raw<Drawing>();
  // The newest saved drawing: undefined until it is read, null when there is none.
  let homeItem = $state.raw<Candidate | null>();
  const restored = $derived.by(() => {
    if (!homeItem || !$canvasPin || !components?.length) return;
    try {
      return admittedHome(homeItem, $canvasPin, canPreview);
    } catch {
      return;
    }
  });
  const spec = $derived(desktopOpen ? undefined : drawing?.spec ?? (area ? undefined : restored));
  $effect(() => {
    // Another area's page stays until its own saved drawing is read below.
    if (drawing?.recalled && restored && homeItem && (drawing.area === undefined || drawing.area === areaOf(homeItem))) drawing = undefined;
  });
  $effect(() => {
    const page: Drawing | undefined = drawing ? (drawing.complete ? drawing : undefined)
      : restored && homeItem ? { spec: restored, area: areaOf(homeItem), renderedAt: Date.parse(homeItem.created_at) } : undefined;
    if (!page) return;
    try {
      sessionStorage.setItem(LAST_PAGE, JSON.stringify(page));
    } catch {
      // The next reload waits for the saved drawing.
    }
  });
  const context = $derived(session?.context);
  const forma = $derived(drawing?.mode !== undefined && drawing.mode !== 'ui_render' && drawing.mode === $context?.mode);
  // Gallery mutations happen once on a completed render, never on a partial patch.
  let galleryRevision = $state(0);
  let saveStatus = $state.raw<{ gallery: Gallery; message: string; error?: boolean }>();
  const workspaceSurfaces = $derived(session?.workspaceSurfaces);
  // The menu is a sealed surface. The page comes with it, and the live schema has the last word.
  const sealedMenu = $derived(session?.menu);
  const paintedMenu = pageMenu();
  const menu = $derived($sealedMenu ?? paintedMenu);
  const canvasPin = $derived(session?.canvasPin);
  const catalog = $derived(session?.catalog);
  const provisioning = $derived(session?.provisioning);
  const desktopDeclared = $derived(session?.desktopSurface);
  const desktopState = $derived(session?.desktop);
  const desktopLink = $derived(session?.desktopLink);
  const desktopUnavailable = $derived(session?.desktopUnavailable);
  const sealsSurface = $derived(session?.sealsSurface);
  const livelogSurface = $derived(session?.livelogSurface);
  const routingSurface = $derived(session?.routingSurface);
  const grantSurface = $derived(session?.grantSurface);
  const areas = $derived(session?.areas);
  let toolsOpen = $state(false);
  let toolsVisited = $state(false);
  let galleryView = $state<'candidates' | 'catalog'>('candidates');
  type Surface = 'seals' | 'livelog' | 'grants' | 'routing';
  let surfaceView = $state<Surface | null>(null);
  let showProvisioning = $state(false);
  let composer = $state<ReturnType<typeof ChatPanel>>();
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
  let dock = $state<ReturnType<typeof ChatDock>>();

  function toggleTools() {
    toolsOpen = !toolsOpen;
    if (toolsOpen) {
      toolsVisited = true;
      void tick().then(() => toolsPanel?.focus());
    } else showProvisioning = false;
  }
  let revision = 0;
  let pendingTurn: Drawing | undefined;
  // A failed preview restores the prior drawing, never a desktop attachment.
  let previous: Drawing | undefined;
  let turnFrame = 0;
  onDestroy(() => {
    if (turnFrame) cancelAnimationFrame(turnFrame);
  });

  function showGenerated() {
    session?.closeDesktop();
    void tick().then(() => content?.focus());
  }
  function replaceCanvas(item?: Drawing) {
    if (desktopOpen) session?.closeDesktop();
    revision++;
    pendingTurn = previous = undefined;
    area = waiting = undefined;
    areaPick++;
    areaWorking = edited = false;
    fresh = undefined;
    drawing = item;
    toolsOpen = pickerOpen = false;
    void tick().then(() => content?.focus());
  }
  function home() {
    chatSize = 'min';
    replaceCanvas();
  }

  /** Render one area live. Its last render, when there is one, stays up until the fresh one is finished. */
  async function openArea(picked: Area) {
    if (!session) return;
    if (desktopOpen) session.closeDesktop();
    const pick = ++areaPick;
    revision++;
    pendingTurn = previous = undefined;
    toolsOpen = pickerOpen = false;
    area = picked;
    areaProblem = '';
    areaWorking = true;
    edited = false;
    fresh = undefined;
    drawing = lastRenders.get(picked.name);
    void tick().then(() => content?.focus({ preventScroll: true }));
    try {
      const outcome = await composer?.renderArea(picked, labelOf(menu, picked.name));
      if (pick === areaPick && outcome === 'answered') {
        areaProblem = `${labelOf(menu, picked.name)} did not load. The answer is in the chat.`;
        chatSize = 'normal';
      }
    } catch (reason) {
      if (pick === areaPick) areaProblem = reason instanceof Error ? reason.message : `${labelOf(menu, picked.name)} did not load.`;
    } finally {
      if (pick === areaPick) areaWorking = false;
    }
  }

  // Every area's last render is fetched while the page is idle, so a pick shows it at once.
  $effect(() => {
    const from = galleryApi;
    const pin = $canvasPin;
    const known = live;
    if (!from || !pin || !known || homeRead === 'reading') return;
    const controller = new AbortController();
    untrack(() => void keepLastRenders(from, pin, known, controller.signal).catch(() => {}));
    return () => controller.abort();
  });
  async function keepLastRenders(from: Gallery, pin: NonNullable<typeof $canvasPin>, known: Area[], signal: AbortSignal) {
    const listed = new Set(menu.flatMap(({ items }) => items.map(item => item.area)));
    const missing = known.filter(({ name }) => listed.has(name) && !lastRenders.has(name)).map(({ name }) => ({ id: name, label: labelOf(menu, name) }));
    for await (const [name, saved] of readAreas(from, missing, () => area?.name ?? drawing?.area, signal)) {
      if (lastRenders.has(name)) continue;
      try {
        const last: Drawing = { spec: admittedHome(saved, pin, canPreview), area: name, complete: true, renderedAt: Date.parse(saved.created_at) };
        lastRenders.set(name, last);
        if (drawing ? drawing.recalled && drawing.area === name : area?.name === name) drawing = last;
      } catch {
        // A drawing this canvas can no longer show is not a last render.
      }
    }
  }
  function discardPreview(messageId: string) {
    if (pendingTurn?.messageId === messageId) pendingTurn = undefined;
    if (drawing?.messageId !== messageId || drawing.complete) return;
    drawing = previous;
    previous = undefined;
    newUi = false;
  }

  // Keep coalescing generated views behind the desktop without stealing focus.
  function showTurn(next: Spec, mode: ChatMode, messageId: string, from?: string, final = false) {
    // A pick made since then owns the canvas. This render is still saved.
    if (from !== undefined && from !== area?.name) return;
    // A finished last render is worth more than half of the fresh one.
    if (from !== undefined && !final && drawing?.complete && drawing.area === from) return;
    revision++;
    pendingTurn = { spec: next, mode, messageId, area: from };
    if (turnFrame) return;
    turnFrame = requestAnimationFrame(() => {
      turnFrame = 0;
      const turn = pendingTurn;
      pendingTurn = undefined;
      if (!turn) return;
      if (turn.complete) previous = undefined;
      else if (turn.messageId !== drawing?.messageId) previous = drawing;
      if (turn.area === undefined) area = undefined;
      // A fresh render never takes away a form someone is filling in.
      if (edited && turn.area !== undefined && turn.area === drawing?.area) {
        fresh = turn;
        return;
      }
      edited = false;
      drawing = turn;
      if (desktopOpen) newUi = true;
      else toolsOpen = pickerOpen = false;
    });
  }
  // A desktop that failed to attach must not hide a drawing. A live one keeps
  // the background, and the drawing waits behind the Generated UI button.
  $effect(() => {
    if (desktopOpen && newUi && $desktopUnavailable && !$desktopLink) session?.closeDesktop();
  });
  setProvisioning(() => $provisioning!);
  setDesktopSession(() => session ?? null);
  setRoutingReader(() => session?.routing ?? null);
  const components = $derived($catalog?.components);
  const gallery = $derived(session ? galleryFor(session) : null);
  // Reviewing drawings needs the component catalog. Reading the last one does not wait for it.
  const galleryApi = $derived(components ? gallery : null);
  // The menu and the last render come first; everything else on the page can wait.
  $effect(() => session?.watchAreas());
  let homeRevision = $state(0);
  let homeRead = $state<'reading' | 'done' | 'failed'>('reading');
  let readController: AbortController | undefined;
  $effect(() => {
    homeRevision;
    const from = gallery;
    homeItem = undefined;
    homeRead = 'reading';
    if (!from) return;
    const controller = new AbortController();
    readController = controller;
    void readHome(from, controller.signal).then(item => {
      if (controller.signal.aborted) return;
      homeItem = item ?? null;
      homeRead = 'done';
    }).catch(() => {
      if (!controller.signal.aborted) homeRead = 'failed';
    });
    return () => controller.abort();
  });
  // Plugin state for the canvas's read-only /plugins tree: the feed, plus frames a chat turn's
  // render stream carries.
  let feeds = $state<Record<string, unknown>>({});
  $effect(() => {
    const s = session;
    if (!s) return;
    feeds = toStateTree(s.feeds);
    const stopFeeds = s.onFeeds((state) => (feeds = toStateTree(state)));
    const stopDesktop = s.watchDesktop(open => {
      desktopOpen = open;
      newUi = false;
      actualSize = false;
      displayIssue = '';
      if (open) {
        revision++;
        toolsOpen = pickerOpen = false;
        void tick().then(() => content?.focus());
      }
    });
    return () => {
      stopFeeds();
      stopDesktop();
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
    return Object.hasOwn(view.elements, view.root) && Object.values(view.elements).every(el =>
      available.has(el.type) && (!el.children || el.children.every(id => Object.hasOwn(view.elements, id)))
    );
  }
  const galleryForma = $derived($context?.mode != null && $context.mode !== 'ui_render');
  setGallery(() => {
    const requestedAt = revision;
    return {
      api: galleryApi!, components: components!, feeds, canPreview,
      forma: galleryForma,
      ondelete: () => { lastRenders.clear(); homeRevision++; },
      show: shown => {
        if (requestedAt === revision) replaceCanvas({ spec: shown, mode: $context?.mode });
      }
    };
  });
  let latestDrawing: Spec | undefined;

  async function saveRendering(next: Spec, mode: ChatMode, from?: string) {
    // ChatPanel publishes the final flat spec immediately before this callback.
    const finished: Drawing = { spec: next, mode, area: from, complete: true, renderedAt: Date.now() };
    if (pendingTurn?.spec === next) Object.assign(pendingTurn, { complete: true, renderedAt: finished.renderedAt });
    const gallery = galleryApi;
    if (!gallery) return;
    const pin = $canvasPin;
    latestDrawing = next;
    // Never save a streaming preview or a gallery selection.
    saveStatus = { gallery, message: 'Saving private candidate…' };
    try {
      if (!canPreview(next)) throw new Error('The reply used an unavailable component. Ask for a view using the current canvas catalog.');
      if (from !== undefined) lastRenders.set(from, finished);
      const saved = await gallery.saveCandidate(next, from === undefined ? undefined : { id: from, label: labelOf(menu, from) });
      if (gallery === galleryApi && latestDrawing === next) {
        if (!sameJson(saved.spec, next)) throw new Error('Saved drawing differs.');
        saveStatus = { gallery, message: `Saved “${saved.name}” to your private candidates.` };
        galleryRevision += 1;
        if (pin && pin === $canvasPin) {
          readController?.abort();
          homeItem = saved;
          homeRead = 'done';
        }
      }
    } catch (reason) {
      if (gallery === galleryApi && latestDrawing === next) {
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
  const views = $derived(splitSpec(spec ?? null, nav ? [nav.id] : []));
  const navSpec = $derived(nav ? (views.slots[nav.id] ?? null) : null);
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
      if (chat) add('chat', () => void dock?.expand(), 'Chat');
      if (picker) add('settings', () => topBar.showSettings(), 'Preferences');
      if (galleryApi) {
        add('gallery', () => openTools('candidates'), 'My candidates');
        add('catalog', () => openTools('catalog'), 'Shared catalog');
      }
      for (const { id, label } of services) add(id, () => openTools(id), label);
      if ($provisioning) add('provision', () => openTools('provision'), 'Workspace provisioning');
      for (const surface of $workspaceSurfaces ?? []) {
        const { name } = surface;
        const tab = surfaceTabs.find(item => item.id === name);
        if (tab) {
          if (tab.available) add(tab.id, () => openTools('surface', tab.id), tab.label);
        } else if (name === 'browser.desktop') {
          if ($desktopDeclared) add(name, () => topBar.showSettings(), 'Desktop settings');
        }
      }
    }
    links.push({ id: 'compliance', href: '/compliance', label: 'Compliance' });
    // A drawing can point at an area. The link opens it only on the person's own press.
    for (const { items } of sections) {
      for (const { id } of items) navigation.set(`#area-${id}`, () => pickMenu(id));
    }
    return { spec: workspaceFrame('Workspace features', links), navigation };
  });

  // The menu is there from the first paint and never waits for a live call.
  const recalled = recallAreas(paintedMenu);
  const live = $derived($areas?.areas);
  // Which of the page's own places are open here is known with the first schema.
  const settled = $derived(!!$workspaceSurfaces?.length);
  // Every sealed surface this caller can open. One that declares reads and is
  // granted none of them would open onto nothing, so it is not offered.
  const openable = $derived.by(() => {
    const declared = new Map(($workspaceSurfaces ?? []).map(surface => [surface.name, surface.reads]));
    return (live ?? recalled.areas).filter(item => item.reads.length || !declared.get(item.name));
  });
  const places = $derived.by(() => {
    const items = new Map<string, string | undefined>();
    for (const id of recalled.places) {
      if (HOST_PLACES.includes(id) ? !settled : !live) items.set(id, undefined);
    }
    for (const item of openable) items.set(item.name, item.goal);
    if (chat) items.set('chat', 'Ask for anything here');
    for (const tab of surfaceTabs) if (tab.available) items.set(tab.id, tab.label);
    if (galleryApi) items.set('gallery', 'Your saved drawings and the shared ones');
    if ($desktopDeclared) items.set('browser.desktop', $desktopState?.mode === 'off' ? 'Turn the live desktop on' : 'Open the live desktop');
    return items;
  });
  const sections = $derived(menuOf(menu, places));
  $effect(() => {
    if (live && settled) rememberAreas(live, [...places.keys()]);
  });

  /** How to open a menu item, once the page has what that takes. */
  function opener(id: string): (() => void) | undefined {
    if (id === 'chat') return dock && (() => void dock?.expand());
    if (id === 'gallery') return galleryApi ? () => openTools('candidates') : undefined;
    if (id === 'browser.desktop') {
      if (!$desktopDeclared || !($desktopState || $desktopUnavailable)) return;
      return $desktopState?.mode === 'on_demand' ? () => session?.openDesktop() : () => topBar.showSettings();
    }
    const tab = surfaceTabs.find(item => item.id === id);
    if (tab) return tab.available ? () => openTools('surface', tab.id) : undefined;
    const picked = openable.find(item => item.name === id);
    return picked && session && composer ? () => void openArea(picked) : undefined;
  }
  function pickMenu(id: string) {
    areaProblem = '';
    const open = opener(id);
    waiting = open ? undefined : id;
    if (open) open();
    else if ($areas?.error) void session?.readAreas();
  }
  $effect(() => {
    if (!waiting) return;
    const id = waiting;
    const open = opener(id);
    if (!open && !(live && settled && !places.has(id))) return;
    untrack(() => {
      waiting = undefined;
      if (open) open();
      else areaProblem = `${labelOf(menu, id)} is not open to you here.`;
    });
  });
  const shownArea = $derived(area?.name ?? (drawing ? drawing.area : homeItem && restored ? areaOf(homeItem) : undefined));
  setAreaMenu(() => ({
    sections, current: desktopOpen ? 'browser.desktop' : shownArea,
    pick: pickMenu
  }));
  setAreaStatus(() => {
    const again = openable.find(item => item.name === shownArea);
    return {
      label: waiting ? labelOf(menu, waiting) : shownArea ? labelOf(menu, shownArea) : drawing ? 'From the chat' : homeItem?.name ?? 'Home',
      renderedAt: waiting ? undefined : drawing ? drawing.renderedAt : !area && homeItem ? Date.parse(homeItem.created_at) : undefined,
      working: areaWorking || !!waiting, problem: areaProblem || (waiting && $areas?.error) || '',
      again: fresh ? showFresh : again && (() => void openArea(again))
    };
  });
  function showFresh() {
    drawing = fresh;
    fresh = undefined;
    edited = false;
  }
  const suggestions = $derived(suggestionsFor(openable));

  // Someone with nothing rendered yet gets the quick start, rendered like
  // everything else. It is asked for once and never over something they picked.
  let welcomed = false;
  $effect(() => {
    if (welcomed || homeItem !== null || homeRead !== 'done' || !composer || !$catalog?.components) return;
    const quickstart = openable.find(item => item.name === 'quickstart');
    if (!quickstart) return;
    welcomed = true;
    untrack(() => { if (!area && !waiting && !drawing && !desktopOpen) void openArea(quickstart); });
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
<svelte:document onfullscreenchange={() => { fullscreen = document.fullscreenElement === page; }} />
<div class="page" bind:this={page} class:actualSize style:--nav-h="{navSpec ? navHeight : 0}px" style:--top-h="{topHeight}px">
  <div class="header" bind:clientHeight={topHeight}>
    <TopBar bind:this={topBar} title="Workspace" onhome={home} bind:open={pickerOpen} children={session ? settings : undefined} />
    <JsonUIProvider>
      <Renderer {registry} spec={{ root: 'areas', elements: { areas: { type: 'AreaMenu', props: {} } } }} />
    </JsonUIProvider>
    {#if !desktopOpen && (area || waiting || areaProblem || drawing || restored)}
      <JsonUIProvider>
        <Renderer {registry} spec={{ root: 'status', elements: { status: { type: 'AreaStatus', props: {} } } }} />
      </JsonUIProvider>
    {/if}
    {#if session}
      <!-- Trusted shell, host catalog only: generated specs cannot reach it. -->
      <JsonUIProvider>
        <Renderer {registry} spec={{ root: 'confirmations', elements: {
          confirmations: { type: 'ConfirmationShell', props: {} }
        } }} />
      </JsonUIProvider>
    {/if}
  </div>
  <main class="canvas" aria-label="Workspace" bind:this={content} tabindex="-1" oninput={() => { edited = true; }}>
    {#key desktopOpen ? desktopFrame : drawing?.messageId ?? drawing ?? restored}
      <div class="background-frame" class:generated={!desktopOpen}>
        {#if desktopOpen}
          <JsonUIProvider>
            <Renderer {registry} spec={{ root: 'desktop', elements: {
              desktop: { type: 'DesktopFrame', props: {} }
            } }} />
          </JsonUIProvider>
        {:else if views.canvas && components?.length}
          <svelte:boundary>
            <Canvas spec={views.canvas} {components} {feeds} {forma} actions={$catalog?.actions}
              label={drawing ? 'Canvas' : 'Last drawing'} navigation={workspace.navigation}
              invokePlugin={session && (!drawing || drawing.complete) ? session.call.bind(session) : undefined} />
            {#snippet failed()}<p role="alert">The drawing could not be displayed.</p>{/snippet}
          </svelte:boundary>
        {:else if $catalog?.error}
          <p class="panel" role="alert">This page could not load its building blocks. Reload it to try again. ({$catalog.error})</p>
        {:else if drawing || waiting || (area && areaWorking)}
          <Busy center />
        {:else if area}
          <p class="panel waiting" role="status">{areaProblem}</p>
        {:else if homeRead === 'failed' || (homeItem && $canvasPin && components?.length)}
          <p class="panel waiting" role="status">Your last page could not be shown. Pick any area above.</p>
        {:else if session && homeItem !== null}
          <Busy center />
        {:else if session}
          <p class="panel waiting" role="status">Nothing here yet. Pick any area above.</p>
        {/if}
      </div>
    {/key}
    {#if session}
      <div class="tools">
        <button type="button" aria-expanded={toolsOpen} aria-controls="workspace-tools" onclick={toggleTools}>
          {toolsOpen ? 'Hide tools' : 'Gallery & tools'}
        </button>
        {#if desktopOpen}
          <button type="button" onclick={showGenerated}>
            Generated UI
            <span aria-live="polite">{newUi ? 'New UI available' : ''}</span>
          </button>
          <button type="button" onclick={() => { actualSize = !actualSize; }}>{actualSize ? 'Fit desktop' : 'Actual size'}</button>
        {/if}
        {#if desktopOpen || fullscreen}
          <button type="button" onclick={toggleFullscreen}>{fullscreen ? 'Exit fullscreen' : 'Fullscreen'}</button>
          {#if displayIssue}<span role="alert">{displayIssue}</span>{/if}
        {/if}
      </div>
    {/if}
    <div class="column" id="workspace-tools" hidden={!toolsOpen} bind:this={toolsPanel}
      tabindex="-1" role="region" aria-label="Gallery & tools">
      {#if session && toolsVisited}
        {#if components?.length && ['Stack', 'Heading', 'Link'].every(name => available.has(name))}
          <nav class="shortcuts" aria-label="Workspace features">
            <Canvas spec={workspace.spec} {components} label="Workspace navigation" navigation={workspace.navigation} compact />
          </nav>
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
            <p role="alert">The gallery could not load: {$catalog.error}</p>
          {:else}
            <Busy />
          {/if}
        </div>
      {/if}
    </div>
  </main>
  {#if chat}
    <ChatDock bind:this={dock} bind:size={chatSize} title="Chat" bottom="{navSpec ? navHeight : 0}px" top="{topHeight}px">
      {#if session}
        <ChatPanel bind:this={composer} {session} {suggestions} currentCanvas={!drawing || drawing.complete ? spec : undefined} onview={showTurn} oncomplete={saveRendering} ondiscard={discardPreview} />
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
  .generated { overflow: auto; padding-bottom: 5rem; scroll-padding-bottom: 5rem; }
  .waiting { width: fit-content; margin: 2rem auto; font-weight: 700; }
  .actualSize { --desktop-unit: 1px; --desktop-overflow: auto; --desktop-align: start; }
  .tools {
    position: fixed;
    left: .75rem;
    bottom: calc(var(--nav-h) + .5rem);
    z-index: 5;
    display: flex;
    flex-wrap: wrap;
    gap: .35rem;
    max-width: calc(100% - 7rem);
  }
  .tools span { display: block; font-size: .75rem; }
  .tools button {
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
  .shortcuts :global(.stack) { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 17rem), 1fr)); }
  .shortcuts :global(.heading) { grid-column: 1 / -1; color: var(--pop-blue); text-shadow: 2px 2px 0 var(--pop-yellow); }
  .shortcuts :global(.card) { margin: 0; }
  .shortcuts :global(.link) { display: block; padding: .6rem .25rem; font-size: 1.15rem; font-weight: 700; }
  .shortcuts :global(a.link:hover), .shortcuts :global(a.link:focus-visible) { background: var(--pop-yellow); }
  .gallery-switch { display: flex; flex-wrap: wrap; gap: .4rem; margin-bottom: .6rem; }
  .gallery-switch button {
    border: 3px solid var(--ink);
    background: var(--paper);
    color: var(--ink);
    font-weight: 700;
    padding: .45rem .7rem;
    cursor: pointer;
  }
  .gallery-switch button[aria-pressed='true'] { background: var(--pop-red); color: var(--paper); }
</style>
