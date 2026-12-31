import { FeedReducer, type FeedState, type Frame } from '../state/reducer';
import { get, writable, readonly } from 'svelte/store';
import { DesktopLink } from './desktop-link';
import { parseDesktopMember, type DesktopMember } from '../shell/desktop-surface';
import { parseSurface, type PickerSurface } from '../shell/picker';
import { parseSealComment, parseSeals, parseSealsSurface, type SealComment, type SealsPage } from '../shell/seals';
import { parseLivelog, parseLivelogSurface, type LivelogPage } from '../shell/livelog';
import { parseRoutingSurface, routingReader } from '../shell/routing';
import { parseGrantSurface } from '../shell/grants';
import { permittedServices, type AdminService, type ServiceAction } from '../shell/services';
import { disableChange, parseAccess, type NativeAccess } from '../shell/nativeAccess';
import {
  parseChoices, permittedPlayerMethods, playerCode,
  type PlayerAction, type PlayerChoice, type PlayerCode, type PlayerTarget
} from '../shell/players';

export type PlayerListing = { choices: PlayerChoice[] } | { code: PlayerCode };
export type PlayerOutcome = { result: unknown } | { code: PlayerCode };
import { choiceInOptions, isChatMode, parsePickerChoice, type PickerChoice, type PickerOptions } from '../../chat/native-routing';
import type { ChatMode } from '../../chat/chat-mode';
import { DESKTOP_MODEL, DESKTOP_PROVIDER } from '../../chat/desktop-model';
import type { SealedComponent } from '../catalog/sealed-catalog';
import type { SealedAction } from '../canvas/actions';
import { ReceiptError, type Door, type Receipt } from '../door/types';
import { createContext } from 'svelte';
import { provisioningFor } from './provisioning';
import { parseWorkspaceSurfaces, parseCanvasPin, type WorkspaceSurface } from './home';
import { parseAreas, parseMenu, type Area, type Menu } from './areas';
import {
  CONFIRMATIONS_PLUGIN, CONFIRMATIONS_TAG, DECIDE_METHOD, decisionArguments, parseConfirmations,
  type Decision, type Proposal
} from '../shell/confirmations';

export const [getDesktopSession, setDesktopSession] = createContext<() => Session | null>();

const DESKTOP_PHASES = ['unknown', 'inactive', 'starting', 'running', 'attached', 'stopping', 'stop_pending'] as const;
export type DesktopPhase = (typeof DESKTOP_PHASES)[number];
export type DesktopMode = 'off' | 'on_demand';
export interface DesktopView {
  mode: DesktopMode;
  phase: DesktopPhase;
  revision: number;
}

export function parseDesktopView(value: unknown): DesktopView | undefined {
  if (!value || typeof value !== 'object') return;
  const view = value as Record<string, unknown>;
  if (view.mode !== 'off' && view.mode !== 'on_demand') return;
  if (typeof view.revision !== 'number' || !Number.isInteger(view.revision) || view.revision < 0) return;
  if (!DESKTOP_PHASES.includes(view.phase as DesktopPhase)) return;
  return { mode: view.mode, phase: view.phase as DesktopPhase, revision: view.revision };
}

/**
 * One browser session against the door (design §3, §4, §5). No polling:
 * - sealed components from `json_render.list_components` load independently of the picker
 *   schema arriving in Subscribe. Neither waits for `fuse.get_catalog`;
 * - the chat session subscribe is only `threetched` and `json_render`. The menu is
 *   the sealed `workspace.menu` surface: the page carries it at first paint, and
 *   the live threetched schema has the last word. Area grants still come from
 *   `json_render.get_generator_context`;
 * - logout or any other session end aborts every feed this Session opened.
 */

export type Subscribe = (pluginIds: string[], signal?: AbortSignal, tags?: string[], includeSchema?: boolean) => AsyncIterable<Frame>;

export type SessionStatus = 'disconnected' | 'connecting' | 'live' | 'stopped' | 'error';

type CatalogState = { components?: SealedComponent[]; actions?: SealedAction[]; error?: string };
type Context = { mode: ChatMode; allowed: ChatMode[]; project: string; labels?: Partial<Record<ChatMode, string>> };
type Activity = 'turn' | 'context' | 'model';
export type AreaList = { areas?: Area[]; error?: string };

// Only a terminal refusal proves a write had no effect. A transport failure,
// outcome_unknown, or a malformed completed receipt needs a fresh read.
export function isRefused(error: unknown): boolean {
  return error instanceof ReceiptError && error.receipt.outcome === 'refused';
}

// The mounted door has four bounded execution workers. Keep one free for an
// interactive action while hydration, provider discovery and mode discovery
// share the remaining slots instead of turning excess calls into terminal
// admission refusals.
const MAX_CONCURRENT_DOOR_CALLS = 3;

function inner(r: Receipt): Record<string, unknown> {
  const x = (r.result ?? {}) as Record<string, unknown>;
  return (x.result as Record<string, unknown>) ?? x;
}

// Span a guest restart, but don't hammer a broken publication indefinitely.
const MAX_RECONNECTS = 10;

const desktopHoldReason = {
  off: '', stopping: 'Desktop stopping', ended: 'Desktop session ended',
  removed: 'Desktop access ended', denied: 'Desktop access denied', disconnected: 'Desktop state disconnected'
} as const;

const COMPONENTS = '3tched.components';
function recallComponents(): SealedComponent[] | undefined {
  try {
    const known = JSON.parse(localStorage.getItem(COMPONENTS) ?? 'null');
    if (Array.isArray(known) && known.length && known.every(c => typeof c?.name === 'string' && c.props_schema != null)) return known;
  } catch {
    // The live list follows.
  }
}
function rememberComponents(components: SealedComponent[]) {
  try {
    localStorage.setItem(COMPONENTS, JSON.stringify(components));
  } catch {
    // Without storage the next visit waits for the live list.
  }
}

function waitForReconnect(attempt: number, signal?: AbortSignal): Promise<void> {
  const delay = Math.min(250 * 2 ** (attempt - 1), 10_000);
  const { promise, resolve } = Promise.withResolvers<void>();
  const timer = setTimeout(finish, delay);
  function finish() {
    clearTimeout(timer);
    signal?.removeEventListener('abort', finish);
    resolve();
  }
  if (signal?.aborted) finish();
  else signal?.addEventListener('abort', finish, { once: true });
  return promise;
}

function subscriptionCode(error: unknown): string {
  return typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string'
    ? error.code : 'UNKNOWN';
}

// Never put raw RPC messages, receipt details or metadata into the picker.
function subscriptionFailure(error: unknown): string {
  const code = subscriptionCode(error);
  switch (code) {
    case 'UNAUTHENTICATED':
    case 'PERMISSION_DENIED':
      return `Chat picker access denied (${code}). Check the session and renderer permissions.`;
    case 'FAILED_PRECONDITION':
      return `Chat picker unavailable (${code}). Check the mounted identity and sealed catalog.`;
    case 'DATA_LOSS':
    case 'UNAVAILABLE':
    case 'DEADLINE_EXCEEDED':
      return `Chat picker could not reconnect (${code}). Reload the page to try again.`;
    case 'INTERNAL':
    case 'RESOURCE_EXHAUSTED':
    case 'CANCELLED':
    case 'UNIMPLEMENTED':
    case 'INVALID_ARGUMENT':
      return `Chat picker subscription failed (${code}).`;
    default:
      return 'Chat picker subscription failed (UNKNOWN).';
  }
}

/** Terminal feed conditions stop the feed; only these are retried (plugin-feeds.md). */
export function isRetryable(error: unknown): boolean {
  if (error instanceof ReceiptError) return false;
  const code = subscriptionCode(error);
  return code === 'DATA_LOSS' || code === 'UNAVAILABLE' || code === 'DEADLINE_EXCEEDED';
}

export class Session {
  /** The catalog hash the current feed was hydrated from, taken from its first frame. */
  catalogHash = '';
  private currentCatalog = writable<CatalogState>({});
  readonly catalog = readonly(this.currentCatalog);
  // Only Subscribe pins this mount. Chat-supplied frames cannot authorize a shell control.
  private readonly mountedCatalog = writable<string | undefined>();
  readonly provisioning = provisioningFor(this.mountedCatalog, async (signal, ...[plugin, method, args]) => {
    const receipt = await this.call(plugin, method, args, signal);
    signal.throwIfAborted();
    if (receipt.outcome !== 'completed' || receipt.error) throw new ReceiptError(receipt, 'No completed provisioning receipt.');
    return inner(receipt);
  });
  private surface = writable<PickerSurface | string>('Waiting for the sealed chat picker…');
  readonly picker = readonly(this.surface);
  private generation = 0;
  private contextEpoch = writable(0);
  readonly contextRevision = readonly(this.contextEpoch);
  private current = writable<Context | undefined>();
  readonly context = readonly(this.current);
  private contextRead?: Promise<Context>;
  private pickerReads = new Map<string | Context, Promise<Record<string, unknown>>>();
  private contextUnknown = false;
  private modelAccess?: Context;
  private unknownModels = new Set<ChatMode>();
  private activity = writable<Activity | null>(null);
  readonly active = readonly(this.activity);

  get mode(): ChatMode | undefined {
    return get(this.current)?.mode;
  }

  get hasConfirmedContext(): boolean {
    return !this.contextUnknown && !!get(this.current);
  }

  private pickerSchema = '';
  /** Apply one pinned threetched schema. The same hash is not applied twice. */
  private applyPickerSchema(frame: Frame) {
    if (frame.schema_hash && frame.schema_hash === this.pickerSchema) return;
    this.pickerSchema = frame.schema_hash ?? '';
    this.replacePicker(frame.schema_hash && frame.catalog_hash ? parseSurface(frame.value) : 'Unpinned chat picker schema.');
    if (frame.schema_hash && frame.catalog_hash) {
      this.workspaceSurfacesBox.set(parseWorkspaceSurfaces(frame.value));
      this.menuBox.set(parseMenu(frame.value));
      this.desktopSurfaceBox.set(parseDesktopMember(frame.value));
      this.sealsSurfaceBox.set(parseSealsSurface(frame.value));
      this.livelogSurfaceBox.set(parseLivelogSurface(frame.value));
      this.routingSurfaceBox.set(parseRoutingSurface(frame.value));
      this.grantSurfaceBox.set(parseGrantSurface(frame.value));
    }
  }

  private replacePicker(value: PickerSurface | string) {
    this.generation++;
    this.contextRead = undefined;
    this.pickerReads.clear();
    this.modelAccess = undefined;
    this.current.set(undefined);
    this.contextEpoch.set(this.generation);
    this.surface.set(value);
    this.desktopSurfaceBox.set(null);
    this.workspaceSurfacesBox.set([]);
    this.menuBox.set(undefined);
    this.sealsSurfaceBox.set(false);
    this.livelogSurfaceBox.set(false);
    this.routingSurfaceBox.set(false);
    this.grantSurfaceBox.set(false);
  }
  status: SessionStatus = 'disconnected';
  private reducer = new FeedReducer();
  private listeners = new Set<(s: FeedState) => void>();
  private desktopBox = writable<DesktopView | undefined>(undefined);
  /** Committed desktop mode and phase. Only the private browser_desktop subscription writes this. */
  readonly desktop = readonly(this.desktopBox);
  private desktopIssueBox = writable('');
  readonly desktopIssue = readonly(this.desktopIssueBox);
  private desktopUnavailableBox = writable(false);
  readonly desktopUnavailable = readonly(this.desktopUnavailableBox);
  private workspaceSurfacesBox = writable<WorkspaceSurface[]>([]);
  readonly workspaceSurfaces = readonly(this.workspaceSurfacesBox);
  private menuBox = writable<Menu | undefined>();
  /** The site menu from the pinned threetched blob. Undefined until that blob declares one. */
  readonly menu = readonly(this.menuBox);
  private canvasPinBox = writable<string | undefined>();
  readonly canvasPin = readonly(this.canvasPinBox);
  private invalidateMount() {
    this.mountedCatalog.set(undefined);
    this.canvasPinBox.set(undefined);
  }
  private areasBox = writable<AreaList>({});
  /** The sealed surfaces this caller's grants let it open. */
  readonly areas = readonly(this.areasBox);
  private areasRead?: AbortController;
  private workspaceNameBox = writable<string | undefined>();
  readonly workspaceName = readonly(this.workspaceNameBox);
  private desktopConfigureBox = writable<boolean | undefined>(undefined);
  readonly desktopConfigure = readonly(this.desktopConfigureBox);
  private desktopSurfaceBox = writable<DesktopMember | null>(null);
  /** Catalog member sealed in the threetched purpose schema. Null until that blob declares it. */
  readonly desktopSurface = readonly(this.desktopSurfaceBox);
  private sealsSurfaceBox = writable(false);
  /** True once the pinned threetched blob declares the seals surface. */
  readonly sealsSurface = readonly(this.sealsSurfaceBox);
  private livelogSurfaceBox = writable(false);
  readonly livelogSurface = readonly(this.livelogSurfaceBox);
  private routingSurfaceBox = writable(false);
  /** True once the pinned threetched blob declares the routing surface. */
  readonly routingSurface = readonly(this.routingSurfaceBox);
  private grantSurfaceBox = writable(false);
  readonly grantSurface = readonly(this.grantSurfaceBox);
  private desktopLinkBox = writable<DesktopLink | null>(null);
  private manualClose = true;
  private desktopVisible = false;
  private selectDesktopBackground?: (open: boolean) => void;
  private desktopBlock?: keyof typeof desktopHoldReason;
  /** The attachment owned by the mounted DesktopFrame. */
  readonly desktopLink = readonly(this.desktopLinkBox);
  private confirmationsBox = writable<Proposal[]>([]);
  /** The caller's own open proposals. Only the private, mounted confirmations subscription writes this. */
  readonly confirmations = readonly(this.confirmationsBox);
  private confirmationsIssueBox = writable('');
  readonly confirmationsIssue = readonly(this.confirmationsIssueBox);
  private activeCalls = 0;
  private callWaiters: Array<() => void> = [];
  /** One abort for this login/page session. Every feed this Session opens uses it. */
  private readonly life = new AbortController();

  constructor(
    private door: Door,
    private subscribeFeed: Subscribe
  ) {}

  /** End every subscription this session opened. Safe to call more than once. */
  stop(): void {
    if (!this.life.signal.aborted) this.life.abort();
    this.areasRead?.abort();
    this.confirmationsBox.set([]);
    this.detachDesktop();
  }

  /** Combine a caller abort with this session's lifetime. */
  private live(signal?: AbortSignal): AbortSignal {
    return signal ? AbortSignal.any([this.life.signal, signal]) : this.life.signal;
  }

  /** Chat picker, host surfaces, and the canvas pin. Menus do not use this list. */
  private static readonly chatPlugins = ['threetched', 'json_render'];

  /** A lost login ends this session even if the page stays open. */
  private endIfLoggedOut(error: unknown): boolean {
    if (subscriptionCode(error) !== 'UNAUTHENTICATED') return false;
    this.stop();
    return true;
  }

  get feeds(): FeedState {
    return this.reducer.state;
  }

  /** A state frame that arrived on a chat turn's render stream; same reducer, same order rule. */
  applyFrame(f: Frame): void {
    const s = this.reducer.apply(f);
    for (const l of this.listeners) l(s);
  }

  onFeeds(fn: (s: FeedState) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /**
   * Follow the private confirmations subscription on this browser connection. A
   * proposal shown here is exactly what this connection may decide; a dropped or
   * replaced stream ends that right and nothing is ever accepted automatically.
   */
  watchConfirmations(): () => void {
    const controller = new AbortController();
    this.confirmationsIssueBox.set('');
    void this.followConfirmations(this.live(controller.signal));
    return () => {
      controller.abort();
      this.confirmationsBox.set([]);
    };
  }

  private async followConfirmations(signal: AbortSignal) {
    let retries = 0;
    let issue = 'The tool approval connection is unavailable.';
    while (!signal.aborted) {
      // A new stream is a new delivery; never decide on the previous one.
      this.confirmationsBox.set([]);
      try {
        for await (const frame of this.subscribeFeed([CONFIRMATIONS_PLUGIN], signal, [CONFIRMATIONS_TAG], false)) {
          if (signal.aborted) return;
          if (frame.kind === 'heartbeat' || frame.plugin_id !== CONFIRMATIONS_PLUGIN || frame.schema) continue;
          retries = 0;
          const open = frame.tombstone ? [] : parseConfirmations(frame.value, Date.now() / 1000);
          if (open) {
            this.confirmationsBox.set(open);
            this.confirmationsIssueBox.set('');
          }
        }
        if (signal.aborted) return;
        if (retries >= MAX_RECONNECTS) break;
        retries += 1;
        await waitForReconnect(retries, signal);
      } catch (error) {
        if (signal.aborted) return;
        this.confirmationsBox.set([]);
        if (this.endIfLoggedOut(error)) return;
        if (subscriptionCode(error) === 'PERMISSION_DENIED') {
          issue = 'This session does not have permission to view tool approvals.';
          break;
        }
        if (!isRetryable(error) || retries >= MAX_RECONNECTS) break;
        retries += 1;
        await waitForReconnect(retries, signal);
      }
    }
    if (!signal.aborted) {
      this.confirmationsBox.set([]);
      this.confirmationsIssueBox.set(issue);
    }
  }

  /**
   * Send one human decision for a proposal this connection was shown. Only the
   * reference and the choice are sent; the result is a disposition, not the effect.
   */
  async decide(proposal: Proposal, decision: Decision): Promise<'accepted' | 'declined'> {
    if (this.life.signal.aborted) throw new Error('This session has ended; nothing was sent.');
    if (!get(this.confirmationsBox).some(p => p.proposal_id === proposal.proposal_id && p.revision === proposal.revision)) {
      throw new Error('This proposal is no longer shown; nothing was sent.');
    }
    // One gesture per shown revision, even before the stream updates.
    this.confirmationsBox.update(open => open.filter(p => p.proposal_id !== proposal.proposal_id));
    const receipt = await this.call(CONFIRMATIONS_PLUGIN, DECIDE_METHOD, decisionArguments(proposal, decision));
    const { disposition } = inner(receipt);
    if (disposition !== 'accepted' && disposition !== 'declined') {
      throw new ReceiptError(receipt, 'The decision returned no disposition. Check the receipt before acting again.');
    }
    return disposition;
  }

  /** The surfaces come from this caller's grants, already filtered by get_generator_context. */
  watchAreas(): () => void {
    void this.readAreas();
    return () => {
      this.areasRead?.abort();
    };
  }

  /** The surfaces come back already filtered by this caller's current grants. */
  async readAreas(): Promise<void> {
    this.areasRead?.abort();
    const controller = this.areasRead = new AbortController();
    const signal = this.live(controller.signal);
    this.areasBox.update(({ areas }) => ({ areas }));
    try {
      const receipt = await this.call('json_render', 'get_generator_context', { include_surfaces: true }, signal);
      if (signal.aborted) return;
      if (receipt.outcome !== 'completed' || receipt.error) throw new ReceiptError(receipt, 'No completed surface receipt.');
      this.areasBox.set({ areas: parseAreas(inner(receipt)) });
    } catch {
      if (!signal.aborted) this.areasBox.update(({ areas }) => ({ areas, error: 'The areas could not be read.' }));
    }
  }

  /** Subscribe to the mounted private desktop publication. Chat frames cannot update it. */
  watchDesktop(selectBackground?: (open: boolean) => void): () => void {
    this.selectDesktopBackground = selectBackground;
    const controller = new AbortController();
    const signal = this.live(controller.signal);
    this.desktopUnavailableBox.set(false);
    this.desktopConfigureBox.set(undefined);
    this.workspaceNameBox.set(undefined);
    void this.followDesktop(signal);
    void this.hydrateWorkspace(signal);
    return () => {
      controller.abort();
      this.selectDesktopBackground = undefined;
      this.setDesktopVisible(false);
    };
  }

  private async hydrateWorkspace(signal: AbortSignal) {
    try {
      // The mounted self-read publishes initial private state even when the
      // workspace has no provisioning controls. Never render the receipt.
      const receipt = await this.call('identity_sled', 'get_own_identity', {}, signal);
      if (signal.aborted) return;
      if (receipt.outcome !== 'completed' || receipt.error) {
        this.desktopUnavailableBox.set(true);
        return;
      }
      const { identity, held_capabilities } = inner(receipt);
      // Only the verified instance label leaves this read. It never selects a view.
      if (identity && typeof identity === 'object' && 'instance' in identity) {
        const { instance } = identity;
        if (instance && typeof instance === 'object' && 'name' in instance &&
            typeof instance.name === 'string' && instance.name.trim()) this.workspaceNameBox.set(instance.name.trim());
      }
      this.desktopConfigureBox.set(Array.isArray(held_capabilities) && held_capabilities.includes('cap.desktop.configure@v1'));
    } catch {
      if (!signal.aborted && !get(this.desktop)) this.desktopUnavailableBox.set(true);
    } finally {
      if (!signal.aborted && get(this.desktopConfigureBox) === undefined) this.desktopConfigureBox.set(false);
    }
  }

  private async followDesktop(signal: AbortSignal) {
    let retries = 0;
    while (!signal.aborted) {
      try {
        for await (const frame of this.subscribeFeed(['browser_desktop'], signal, [], false)) {
          if (signal.aborted) return;
          if (frame.kind === 'heartbeat' || frame.plugin_id !== 'browser_desktop') continue;
          retries = 0;
          if (frame.tombstone) {
            this.holdDesktop('removed');
            this.desktopBox.set(undefined);
            continue;
          }
          const parsed = parseDesktopView(frame.value);
          if (parsed) {
            const previous = get(this.desktopBox);
            this.desktopBox.set(parsed);
            if (parsed.mode === 'off' || parsed.phase === 'stopping' || parsed.phase === 'stop_pending') {
              this.holdDesktop(parsed.mode === 'off' ? 'off' : 'stopping');
            } else if ((parsed.phase === 'running' || parsed.phase === 'inactive') &&
                (this.desktopBlock === 'ended' || (this.desktopVisible && get(this.desktopLinkBox) &&
                  (previous?.phase === 'attached' || (previous?.phase === 'running' && parsed.phase === 'inactive'))))) {
              // Running without a viewer or a stopped workspace ends an active attachment.
              this.holdDesktop('ended');
            } else {
              const wasBlocked = !!this.desktopBlock;
              this.desktopBlock = undefined;
              if (wasBlocked) this.resumeDesktop();
            }
            this.desktopUnavailableBox.set(false);
          }
        }
        if (signal.aborted) return;
        if (get(this.desktopBox)) this.holdDesktop('disconnected');
        if (retries >= MAX_RECONNECTS) break;
        retries += 1;
        await waitForReconnect(retries, signal);
      } catch (error) {
        if (signal.aborted) return;
        const status = subscriptionCode(error);
        // Initial settings-read permission is independent of the desktop turn's view grant.
        if (status === 'UNAUTHENTICATED' || (status === 'PERMISSION_DENIED' && get(this.desktopBox))) {
          this.holdDesktop('denied');
        } else if (get(this.desktopBox)) {
          this.holdDesktop('disconnected');
        }
        if (this.endIfLoggedOut(error)) return;
        if (!isRetryable(error) || retries >= MAX_RECONNECTS) break;
        retries += 1;
        await waitForReconnect(retries, signal);
      }
    }
    if (!signal.aborted) {
      // Retain any committed state so Settings renders it (stale) with the
      // unavailable alert instead of hanging on a waiting message.
      this.desktopUnavailableBox.set(true);
    }
  }


  async changeDesktop(input: { mode: DesktopMode; expected_revision: number; confirmation?: string }, signal?: AbortSignal) {
    const args: Record<string, unknown> = { mode: input.mode, expected_revision: input.expected_revision };
    if (input.confirmation) args.confirmation = input.confirmation;
    const receipt = await this.call('browser_desktop', 'set_mode', args, signal);
    signal?.throwIfAborted();
    if (receipt.outcome === 'refused') return 'refused' as const;
    if (receipt.outcome !== 'completed') return 'unconfirmed' as const;
    const body = inner(receipt);
    const state = parseDesktopView(body.state);
    if (!state) return 'unconfirmed' as const;
    const confirmation = typeof body.confirmation === 'string' && body.confirmation ? body.confirmation : undefined;
    return { state, confirmation };
  }

  private holdDesktop(reason: keyof typeof desktopHoldReason): void {
    this.desktopBlock = reason;
    this.desktopIssueBox.set(desktopHoldReason[reason]);
    this.detachDesktop();
    if (reason === 'off') this.selectDesktopBackground?.(false);
  }

  /** Only a mounted, visible DesktopFrame holds a desktop attachment. */
  setDesktopVisible(visible: boolean): void {
    if (this.desktopVisible === visible) return;
    this.desktopVisible = visible;
    if (visible) return this.resumeDesktop();
    // Looking at another window is not closing the desktop: it comes back by itself.
    const wanted = !this.manualClose;
    this.detachDesktop();
    this.manualClose = !wanted;
  }

  /** The Settings Open action also permits a fresh on-demand start after a session ended. */
  openDesktop(): void {
    this.manualClose = false;
    this.selectDesktopBackground?.(true);
    if (this.desktopBlock === 'ended') this.desktopBlock = undefined;
    this.resumeDesktop();
  }

  private get canOpenDesktop(): boolean {
    return this.desktopVisible && !this.manualClose && !this.desktopBlock && get(this.desktopBox)?.mode !== 'off';
  }

  private resumeDesktop(): void {
    if (!this.canOpenDesktop || get(this.desktopLinkBox)) return;
    this.desktopUnavailableBox.set(false);
    this.desktopIssueBox.set('');
    const link = DesktopLink.connect({ screen: true });
    this.desktopLinkBox.set(link);
    void link.ended.then(() => {
      if (get(this.desktopLinkBox) !== link) return;
      this.desktopIssueBox.set(link.note);
      this.desktopUnavailableBox.set(true);
      this.detachDesktop();
    });
  }

  private detachDesktop(): void {
    this.manualClose = true;
    const link = get(this.desktopLinkBox);
    this.desktopLinkBox.set(null);
    link?.close();
  }

  /** Ends the view. The chatbot rerender path does not call this. */
  closeDesktop(): void {
    this.detachDesktop();
    this.desktopIssueBox.set('');
    this.selectDesktopBackground?.(false);
  }

  noteDesktopFrame(): void {
    this.desktopIssueBox.set('');
  }

  private acquireCallSlot(): Promise<void> {
    if (this.activeCalls < MAX_CONCURRENT_DOOR_CALLS) {
      this.activeCalls += 1;
      return Promise.resolve();
    }
    return new Promise((resolve) => this.callWaiters.push(resolve));
  }

  private releaseCallSlot(): void {
    const next = this.callWaiters.shift();
    if (next) next();
    else this.activeCalls -= 1;
  }

  async call(plugin: string, method: string, args: unknown = {}, signal?: AbortSignal): Promise<Receipt> {
    const generation = this.generation;
    const live = this.live(signal);
    await this.acquireCallSlot();
    try {
      live.throwIfAborted();
      if ((plugin === 'project' || plugin === 'threetched' || plugin === 'elevation') && generation !== this.generation) {
        throw new Error('Chat picker changed before dispatch.');
      }
      return await this.door.callMethod(plugin, method, args);
    } catch (error) {
      this.endIfLoggedOut(error);
      throw error;
    } finally {
      this.releaseCallSlot();
    }
  }

  private async readCatalog(current: () => boolean, signal?: AbortSignal): Promise<CatalogState> {
    try {
      const receipt = await this.call('json_render', 'list_components', {}, signal);
      if (receipt.outcome !== 'completed') throw new ReceiptError(receipt, 'No completed catalog receipt.');
      const { components } = inner(receipt);
      if (!Array.isArray(components) || !components.length ||
          !components.every(c => typeof c?.name === 'string' && c.name.trim() && c.props_schema != null)) {
        throw new Error('No usable sealed components were returned.');
      }
      // A refused action listing must not disable read-only drawings.
      if (current()) {
        // Drawings show with the list. Their buttons follow with the actions.
        if (!get(this.currentCatalog).components) this.currentCatalog.set({ components, actions: [] });
        rememberComponents(components);
      }
      const actionReceipt = await this.call('json_render', 'list_actions', {}, signal).catch(() => undefined);
      const declared = actionReceipt?.outcome === 'completed' && !actionReceipt.error ? inner(actionReceipt).actions : undefined;
      const actions = Array.isArray(declared) ? declared.filter(a => typeof a?.name === 'string') : [];
      return { components, actions };
    } catch (reason) {
      return { error: reason instanceof Error ? reason.message : 'The sealed catalog could not be loaded.' };
    }
  }

  /** Subscribe and apply frames. Re-hydrates only on a catalog change, DATA_LOSS or a retryable
   * transport error; a stream the server ends cleanly, or any terminal error, stops the feed. */
  async run(outer?: AbortSignal): Promise<void> {
    const signal = this.live(outer);
    const halt = () => this.stop();
    outer?.addEventListener('abort', halt, { once: true });
    if (outer?.aborted) this.stop();
    this.status = 'connecting';
    // A slow catalog read occupies at most one call slot across reconnects.
    // Only a new hydration requests another read, never the arrival of the
    // picker schema within the same hydration.
    let catalogGeneration = 0;
    let loadingCatalog = false;
    let catalogRequested = false;
    const refreshCatalog = async () => {
      catalogRequested = true;
      if (loadingCatalog) return;
      loadingCatalog = true;
      while (catalogRequested) {
        catalogRequested = false;
        const generation = catalogGeneration;
        const current = () => generation === catalogGeneration && !signal?.aborted;
        let catalog = await this.readCatalog(current, signal);
        // Reading the list changes nothing, and without it the page shows nothing.
        for (let attempt = 3; 'error' in catalog && attempt < 6 && generation === catalogGeneration; attempt++) {
          await waitForReconnect(attempt, signal);
          if (signal?.aborted) return;
          catalog = await this.readCatalog(current, signal);
        }
        if (signal?.aborted) return;
        if (generation === catalogGeneration) this.currentCatalog.set(catalog);
      }
      loadingCatalog = false;
    };
    let retries = 0;
    let failure: string | undefined;
    let canvasSchema = '';
    let received = false;
    const waiting = () => this.surface.set('Still waiting for the sealed chat picker schema…');
    let deadline = setTimeout(waiting, 60_000);
    const stop = () => {
      clearTimeout(deadline);
      this.status = 'stopped';
      this.invalidateMount();
      this.replacePicker('Chat picker subscription ended.');
    };
    if (signal?.aborted) {
      this.stop();
      return stop();
    }
    signal?.addEventListener('abort', stop, { once: true });
    this.reducer.reset();
    this.catalogHash = '';
    this.invalidateMount();
    // The sealed components are public and change only with a release. The last
    // known list draws the page at once; it carries no actions until the live one is here.
    const known = recallComponents();
    this.currentCatalog.set(known ? { components: known, actions: [] } : {});
    while (!signal?.aborted) {
      void refreshCatalog();
      let resealed = false;
      try {
        // Chat needs the picker and canvas schemas. The menu is already on the
        // page, and the live picker schema updates it, so this stream does not
        // list every plugin.
        for await (const f of this.subscribeFeed(Session.chatPlugins, signal, [], true)) {
          if (signal?.aborted) break;
          // A partial initial snapshot is not evidence that the stream recovered.
          if (f.kind === 'heartbeat' || f.kind === 'update') retries = 0;
          if (f.kind !== 'heartbeat') this.status = 'live';
          if (f.catalog_hash && !this.catalogHash) {
            this.catalogHash = f.catalog_hash;
            this.mountedCatalog.set(f.catalog_hash);
          } else if (f.catalog_hash && f.catalog_hash !== this.catalogHash) {
            this.invalidateMount();
            resealed = true;
            break;
          }
          // Only the pinned Subscribe stream can supply host controls.
          // applyFrame() also accepts untrusted chat data, so never use its reducer here.
          if (f.plugin_id === 'json_render' && f.schema) {
            this.canvasPinBox.set(f.schema_hash && f.catalog_hash ? parseCanvasPin(f.value) : undefined);
            if (canvasSchema && f.schema_hash && canvasSchema !== f.schema_hash) void this.readAreas();
            canvasSchema = f.schema_hash ?? '';
          }
          if (f.plugin_id === 'threetched' && f.schema) {
            clearTimeout(deadline);
            received = true;
            this.applyPickerSchema(f);
          } else if (f.kind === 'heartbeat' && !received) {
            clearTimeout(deadline);
            received = true;
            this.surface.set('Chat picker not published. Check the sealed threetched schema and renderer picker read access.');
          }
          this.applyFrame(f);
        }
        if (!resealed) break;
      } catch (error) {
        if (signal?.aborted) break;
        if (this.endIfLoggedOut(error)) break;
        if (!isRetryable(error) || retries >= MAX_RECONNECTS) {
          failure = subscriptionFailure(error);
          break;
        }
        retries++;
      }
      if (signal?.aborted) break;
      clearTimeout(deadline);
      this.status = 'connecting';
      this.catalogHash = '';
      this.invalidateMount();
      // Retire stale results immediately, but don't dispatch reads during backoff.
      catalogGeneration++;
      catalogRequested = false;
      this.currentCatalog.set({});
      const empty = this.reducer.reset();
      for (const listener of this.listeners) listener(empty);
      this.pickerSchema = '';
      canvasSchema = '';
      received = false;
      this.replacePicker(resealed ? 'Refreshing the sealed chat picker…' :
        `Reconnecting the chat picker (${retries}/${MAX_RECONNECTS})…`);
      if (!resealed) await waitForReconnect(retries, signal);
      if (signal?.aborted) break;
      deadline = setTimeout(waiting, 60_000);
    }
    signal?.removeEventListener('abort', stop);
    outer?.removeEventListener('abort', halt);
    const aborted = !!signal?.aborted;
    // Session end, including a clean stream close, drops every feed this login opened.
    this.stop();
    if (aborted) return;
    if (failure) {
      clearTimeout(deadline);
      this.status = 'error';
      this.invalidateMount();
      this.replacePicker(failure);
    } else stop();
  }

  pickerCall(...[plugin, method, args = {}]:
    | ['threetched', 'PickerOptions']
    | ['threetched', 'PickerModels' | 'PickerSelection' | 'PickerSelect', Record<string, string>]
    | ['project', 'get_context']
    | ['project', 'select_context', Record<string, string>]) {
    // Rapid drawer toggles share only outstanding reads. A new project or
    // mode has a distinct context even when its mode name hasn't changed.
    const input: Record<string, string> = args;
    const key = method === 'PickerOptions' ? method
      : method === 'PickerModels' ? `PickerModels:${input.provider}`
      : method === 'PickerSelection' ? get(this.current) : undefined;
    if (!key) return this.dispatchPicker(plugin, method, args);
    const pending = this.pickerReads.get(key);
    if (pending) return pending;
    const read = this.dispatchPicker(plugin, method, args).finally(() => {
      if (this.pickerReads.get(key) === read) this.pickerReads.delete(key);
    });
    this.pickerReads.set(key, read);
    return read;
  }

  private async dispatchPicker(plugin: string, method: string, args: Record<string, string>) {
    const generation = this.generation;
    const receipt = await this.call(plugin, method, args);
    if (receipt.outcome !== 'completed') throw new ReceiptError(receipt, 'No completed picker receipt.');
    const result = inner(receipt);
    if (generation !== this.generation) throw new Error('Chat picker changed.');
    return result;
  }

  /** The backend services this caller may manage, filtered by authority before anything is shown. */
  async adminServices(signal?: AbortSignal): Promise<AdminService[]> {
    let catalog: Receipt;
    try {
      catalog = await this.call('fuse', 'get_catalog', { plugin: 'service' }, signal);
    } catch (reason) {
      // No mounted service authority: there is nothing to offer, and nothing hidden is named.
      if (reason instanceof ReceiptError && reason.receipt.outcome === 'refused') return [];
      throw reason;
    }
    const resources = await this.call('identity_sled', 'get_own_desktop_resources', {}, signal);
    return permittedServices(inner(catalog), inner(resources));
  }

  /** One service request through the shared admission path. The receipt is returned, never retried. */
  async serviceAction(name: string, action: ServiceAction, signal?: AbortSignal): Promise<Receipt> {
    const args = action === 'shutdown' ? { name, force: false } : action === 'run' ? { name, args: [] } : { name };
    try {
      return await this.call('service', action, args, signal);
    } catch (reason) {
      if (reason instanceof ReceiptError) return reason.receipt;
      throw reason;
    }
  }

  /** The native players this caller may see, with only the actions the mounted catalog permits. */
  async nativePlayers(signal?: AbortSignal): Promise<PlayerListing> {
    let catalog: Receipt;
    try {
      catalog = await this.call('fuse', 'get_catalog', { plugin: 'media_player' }, signal);
    } catch (reason) {
      // No mounted player authority: there is nothing to offer.
      if (reason instanceof ReceiptError && reason.receipt.outcome === 'refused') return { choices: [] };
      throw reason;
    }
    const permitted = permittedPlayerMethods(inner(catalog));
    if (!permitted.has('list')) return { choices: [] };
    const receipt = await this.playerReceipt('list', {}, signal);
    const code = playerCode(receipt);
    return code ? { code } : { choices: parseChoices(inner(receipt), permitted) };
  }

  /** One typed player action through the shared admission path. Returned, never retried. */
  async playerAction(action: PlayerAction, target: PlayerTarget, signal?: AbortSignal): Promise<PlayerOutcome> {
    const args = action === 'launch' ? { application: target } : { instance: target };
    const receipt = await this.playerReceipt(action, args, signal);
    const code = playerCode(receipt);
    return code ? { code } : { result: inner(receipt) };
  }

  private async playerReceipt(method: string, args: unknown, signal?: AbortSignal): Promise<Receipt> {
    try {
      return await this.call('media_player', method, args, signal);
    } catch (reason) {
      if (reason instanceof ReceiptError) return reason.receipt;
      throw reason;
    }
  }

  /** Native app access: the owner's live local consent intersected with current grants. */
  async desktopAccess(signal?: AbortSignal): Promise<NativeAccess> {
    const receipt = await this.call('identity_sled', 'get_own_desktop_access', {}, signal);
    if (receipt.outcome !== 'completed' || receipt.error) throw new ReceiptError(receipt, 'No completed access receipt.');
    return parseAccess(inner(receipt));
  }

  /** The owner's backend turn-off. Turning access on again happens only at the desktop. */
  async disableNativeAccess(access: NativeAccess, signal?: AbortSignal): Promise<Receipt> {
    const change = disableChange(access);
    if (!change) throw new Error('There is no connector to turn off.');
    try {
      return await this.call('identity_sled', 'change_own_desktop_resources', change, signal);
    } catch (reason) {
      if (reason instanceof ReceiptError) return reason.receipt;
      throw reason;
    }
  }

  /** Agents' sealed reports and tool calls, newest run first, read from the ledger. */
  async listSeals(signal?: AbortSignal): Promise<SealsPage> {
    const receipt = await this.call('snowball', 'list_seals', { limit: 50 }, signal);
    if (receipt.outcome !== 'completed' || receipt.error) throw new ReceiptError(receipt, 'No completed seals receipt.');
    return parseSeals(inner(receipt));
  }

  /** One live log read: ledger entries after an event id (long-polls up to wait_seconds), and
   *  optionally the runs' handoffs and a host procfs reading. */
  async followLivelog(input: {
    after_event_id?: number; limit?: number; wait_seconds?: number; handoffs?: boolean; procfs?: boolean;
  }, signal?: AbortSignal): Promise<LivelogPage> {
    const receipt = await this.call('livelog', 'follow', input, signal);
    if (receipt.outcome !== 'completed' || receipt.error) throw new ReceiptError(receipt, 'No completed live log receipt.');
    return parseLivelog(inner(receipt));
  }

  /** Recorded routing decisions, schema tags and tag policies, each read within the caller's scope. */
  readonly routing = routingReader(async (plugin, method, args, signal) => {
    const receipt = await this.call(plugin, method, args, signal);
    if (receipt.outcome !== 'completed' || receipt.error) throw new ReceiptError(receipt, 'No completed routing receipt.');
    return inner(receipt);
  });

  /** Add a non-authoritative comment to one sealed entry. */
  async commentSeal(eventHash: string, text: string, signal?: AbortSignal): Promise<SealComment> {
    const receipt = await this.call('snowball', 'comment_seal', { event_hash: eventHash, text }, signal);
    if (receipt.outcome !== 'completed' || receipt.error) throw new ReceiptError(receipt, 'The comment was not saved.');
    return parseSealComment(inner(receipt));
  }

  readContext(): Promise<Context> {
    if (get(this.activity) === 'context') return Promise.reject(new Error('Chat mode selection in progress.'));
    return this.refreshContext();
  }

  private refreshContext(): Promise<Context> {
    if (this.contextRead) return this.contextRead;
    const read: Promise<Context> = this.pickerCall('project', 'get_context').then(body => {
      if (this.contextRead !== read) throw new Error('Chat context changed during the read.');
      if (!isChatMode(body.mode) || !Array.isArray(body.allowed_modes) ||
          !body.allowed_modes.every(isChatMode) || !body.allowed_modes.includes(body.mode)) {
        throw new Error('No admitted chat context was returned.');
      }
      const project = typeof body.project_id === 'string' ? body.project_id : '';
      if (body.mode === 'project' && !project) throw new Error('Missing current project.');
      const labels: Partial<Record<ChatMode, string>> = {};
      if (body.mode_labels && typeof body.mode_labels === 'object') {
        for (const [mode, label] of Object.entries(body.mode_labels)) {
          if (isChatMode(mode) && typeof label === 'string' && label.trim()) labels[mode] = label;
        }
      }
      const context = { mode: body.mode, allowed: body.allowed_modes, project, labels };
      this.contextUnknown = false;
      this.current.set(context);
      return context;
    }).finally(() => {
      if (this.contextRead === read) this.contextRead = undefined;
    });
    this.contextRead = read;
    return read;
  }

  // A turn holds the selected context through the whole stream. Reads of
  // options and model bindings never take this lock.
  private async exclusive<T>(activity: Activity, run: () => Promise<T>): Promise<T> {
    if (get(this.activity)) throw new Error('Wait for the current turn or selection to finish.');
    this.activity.set(activity);
    try { return await run(); }
    finally { this.activity.set(null); }
  }

  async turnMode(): Promise<ChatMode> {
    if (this.contextUnknown) throw new Error('The current chat mode has not been confirmed.');
    const context = get(this.current) ?? await this.readContext();
    const active = get(this.activity);
    if (active && active !== 'turn') throw new Error('Wait for the chat selection to finish.');
    // The provider/model are the chatbot's committed setting (written from
    // Chatbot settings, read by the backend at dispatch). A turn needs only
    // the admitted mode; it must not wait on the settings surface having
    // confirmed a selection in this client session.
    if (context !== get(this.current) || this.contextUnknown) {
      throw new Error('Chat context changed before sending.');
    }
    return context.mode;
  }

  /**
   * Delete the memory one chat thread kept across turns (sealed chat_sdk.ClearMemory).
   * Resolves true when kept memory was cleared, false when the thread had none.
   */
  async clearThreadMemory(chatId: string): Promise<boolean> {
    const receipt = await this.call('chat_sdk', 'ClearMemory', { chat_id: chatId });
    if (receipt.outcome !== 'completed' || receipt.error) throw new ReceiptError(receipt, 'Thread memory was not cleared.');
    const cleared = inner(receipt).cleared;
    if (typeof cleared !== 'boolean') throw new ReceiptError(receipt, 'The clear memory receipt had no result.');
    return cleared;
  }

  sendTurn(send: (mode: ChatMode) => Promise<void>) {
    return this.exclusive('turn', async () => {
      let generation = this.generation;
      let mode = await this.turnMode().catch((error: unknown) => {
        if (generation === this.generation) throw error;
      });
      if (generation !== this.generation) {
        // The picker schema can arrive after the page is usable. Read the saved
        // mode once more under it rather than turning the person away.
        generation = this.generation;
        mode = await this.turnMode();
      }
      if (!mode || generation !== this.generation) throw new Error('Chat picker changed before sending.');
      await send(mode);
    });
  }

  async selectContext(mode: ChatMode, project_id?: string) {
    const current = get(this.current);
    if (this.contextUnknown || !current?.allowed.includes(mode) || (mode === 'project' ? !project_id : project_id !== undefined)) {
      throw new Error('Select an admitted chat mode and project.');
    }
    return this.exclusive('context', async () => {
      // Retire only outstanding reads, not the last committed selection.
      this.contextRead = undefined;
      let writeError: Error | undefined;
      try {
        const result = await this.pickerCall('project', 'select_context', project_id ? { mode, project_id } : { mode });
        if (current !== get(this.current)) throw new Error('Chat picker changed.');
        if (result.mode !== mode || (result.project_id ?? undefined) !== project_id) {
          throw new Error('The chat context receipt did not match the selection.');
        }
      } catch (error) {
        if (current !== get(this.current) || isRefused(error)) throw error;
        writeError = error instanceof Error ? error : new Error('No mode selection receipt was available.', { cause: error });
      }

      // The next turn and a freshly opened page must see the same saved mode.
      // Reconcile an uncertain write with this same read; never repeat the write.
      this.contextUnknown = true;
      let saved: Context;
      try {
        saved = await this.refreshContext();
      } catch (error) {
        if (current === get(this.current)) this.current.set(undefined);
        const detail = writeError ? `${writeError.message} ` : '';
        throw new Error(`${detail}Current context unavailable: ${(error as Error).message}`, { cause: error });
      }
      if (writeError) throw writeError;
      if (saved.mode !== mode || saved.project !== (project_id ?? '')) {
        throw new Error('The saved chat context differs from the requested selection.');
      }
    });
  }

  async readSelection(mode: ChatMode, options: PickerOptions): Promise<PickerChoice> {
    const context = get(this.current);
    if (this.contextUnknown || context?.mode !== mode || !options.modes.some(entry => entry.id === mode)) {
      throw new Error('No admitted model picker for this mode.');
    }
    this.modelAccess = undefined;
    const result = await this.pickerCall('threetched', 'PickerSelection', { mode });
    if (this.contextUnknown || context !== get(this.current)) throw new Error('Chat context changed.');
    // Only the explicit empty pair means unbound. Denials and partial
    // bindings must not enable a write.
    // No committed value: the desktop's own default answers, never the picker.
    const selection = result.mode === mode && result.provider === '' && result.model === ''
      ? { mode, provider: DESKTOP_PROVIDER, model: DESKTOP_MODEL }
      : parsePickerChoice(result, mode);
    this.modelAccess = context;
    this.unknownModels.delete(mode);
    return selection;
  }

  async selectModel(choice: PickerChoice, options: PickerOptions) {
    const { mode, provider, model } = choice;
    const context = get(this.current);
    if (this.contextUnknown || context?.mode !== mode || this.modelAccess !== context || !choiceInOptions(choice, options)) {
      throw new Error('Select an admitted mode, provider and model.');
    }
    return this.exclusive('model', async () => {
      try {
        const result = parsePickerChoice(await this.pickerCall('threetched', 'PickerSelect', { mode, provider, model }), mode);
        if (context !== get(this.current)) throw new Error('Chat context changed.');
        if (result.provider !== provider || result.model !== model) throw new Error('Selection receipt mismatch.');
        this.unknownModels.delete(mode);
        return result;
      } catch (error) {
        if (context === get(this.current) && !isRefused(error)) {
          this.modelAccess = undefined;
          this.unknownModels.add(mode);
        }
        throw error;
      }
    });
  }
}
