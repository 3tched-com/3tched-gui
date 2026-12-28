import type { Spec } from "@json-render/core";
import type {
  ChatAdapter,
  ChatMessage,
  RouteSelection,
} from "../chat/chat-adapter";
import type { ResolvedChatContext } from "../chat/chat-mode";
import type { DoorChatAdapter } from "../chat/door-chat-adapter";
import { validateCanvasSpec } from "../json-render/references/canvas-contract";
import { isValidatedApplicationSpec } from "../json-render/references/application-validation";
import { reviewTitle } from "../chat/review-lanes";

export interface ChatRuntime {
  adapter: ChatAdapter;
  scopeKey: string;
  context: ResolvedChatContext | null;
  route: RouteSelection;
  modelLabel: string;
  layout?: "balanced" | "conversation" | "canvas";
  setCanvas: (spec: Spec) => void;
  clearCanvas?: () => void;
}

export interface ThreadMessage extends ChatMessage {
  /** Pending and failed turns stay visible without becoming provider conversation. */
  historyEligible?: boolean;
  canvasSpec?: Spec;
  prompt?: string;
  saved?: boolean;
  saving?: boolean;
  /** A backend-reported execution receipt, when one is available. */
  execution?: { id: string; tool: string; status: "completed" };
}

export interface Thread {
  messages: ThreadMessage[];
  draft: string;
  sending: boolean;
  error: string | null;
  saveStatus: string | null;
}

export interface RenderedView {
  spec: Spec;
  note?: string;
  candidateId?: string;
}

const emptyThread = (): Thread => ({
  messages: [],
  draft: "",
  sending: false,
  error: null,
  saveStatus: null,
});
const errorMessage = (error: unknown) =>
  error instanceof Error
    ? error.message
    : "The request could not be completed.";
const dispatchContextKey = (runtime: ChatRuntime) =>
  JSON.stringify([runtime.scopeKey, runtime.context, runtime.route]);

/** Framework-neutral state; late replies always belong to their originating scope. */
export class ChatSession {
  private runtime: ChatRuntime | null = null;
  private threads = new Map<string, Thread>();
  private listeners = new Set<() => void>();
  private sequence = 0;
  private disposed = false;
  private dispatchGeneration = 0;
  private dispatchKey: string | null = null;
  private conversationIds = new Map<string, string>();

  subscribe(listener: () => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  configure(runtime: ChatRuntime) {
    const nextKey = dispatchContextKey(runtime);
    if (this.runtime?.adapter !== runtime.adapter || this.dispatchKey !== nextKey)
      this.dispatchGeneration++;
    this.dispatchKey = nextKey;
    if (this.runtime && this.runtime.adapter !== runtime.adapter) {
      this.threads.clear();
      this.conversationIds.clear();
    }
    this.runtime = runtime;
    if (!this.threads.has(runtime.scopeKey))
      this.threads.set(runtime.scopeKey, emptyThread());
    this.notify();
  }

  get scopeKey(): string {
    return this.runtime?.scopeKey ?? "";
  }

  get current(): Thread {
    return this.threads.get(this.scopeKey) ?? emptyThread();
  }

  private notify() {
    for (const listener of this.listeners) listener();
  }

  private update(key: string, patch: Partial<Thread>) {
    const thread = this.threads.get(key);
    if (this.disposed || !thread) return;
    this.threads.set(key, { ...thread, ...patch });
    this.notify();
  }

  setDraft(draft: string) {
    if (this.runtime) this.update(this.runtime.scopeKey, { draft });
  }

  clear() {
    if (!this.runtime || this.current.sending) return;
    this.runtime.clearCanvas?.();
    this.threads.set(this.runtime.scopeKey, emptyThread());
    this.notify();
  }

  applicationInvoker() {
    const runtime = this.runtime;
    const generation = this.dispatchGeneration;
    return async (plugin: string, method: string, args: Record<string, unknown>, pin?: { capability: string; hash: string }) => {
      if (this.disposed || !runtime || this.runtime?.adapter !== runtime.adapter || this.runtime.scopeKey !== runtime.scopeKey || !runtime.adapter.invokeApplicationAction)
        throw new Error("Application identity or scope is unavailable.");
      if (generation !== this.dispatchGeneration) throw new Error("Action context changed. Regenerate the canvas.");
      const result = await runtime.adapter.invokeApplicationAction(plugin, method, args, pin);
      if (this.disposed || generation !== this.dispatchGeneration || this.runtime?.adapter !== runtime.adapter || this.runtime.scopeKey !== runtime.scopeKey)
        throw new Error("Application context changed; outcome may have completed. Do not retry automatically.");
      return result;
    };
  }

  private conversationId(scope: string) {
    const known = this.conversationIds.get(scope);
    if (known) return known;
    const id = crypto.randomUUID();
    this.conversationIds.set(scope, id);
    return id;
  }

  /** Mirror a completed SDK turn into the same scope as non-streaming callers.
   * The SDK already dispatched it; never submit it again. */
  receiveTurn(runtime: ChatRuntime, prompt: string, id: string, content: string, canvasSpec: Spec | undefined, historyEligible: boolean) {
    if (this.disposed || this.runtime?.adapter !== runtime.adapter || runtime.scopeKey !== this.scopeKey) return;
    this.update(runtime.scopeKey, {
      messages: [
        ...this.current.messages,
        { id: `svelte-user-${++this.sequence}`, role: "user", content: prompt, historyEligible },
        { id, role: "agent", content, prompt, canvasSpec, historyEligible },
      ],
      draft: "",
      error: null,
    });
    if (canvasSpec) {
      runtime.setCanvas(canvasSpec);
      if (runtime.context?.mode === "ui_render") void this.save(id, runtime);
    }
  }

  async submit(text = this.current.draft) {
    const runtime = this.runtime;
    const message = text.trim();
    if (
      !runtime ||
      !message ||
      this.current.sending ||
      (runtime.adapter.kind === "remote" && !runtime.context)
    )
      return;
    const { adapter, scopeKey, context } = runtime;
    const route = { ...runtime.route };
    const user: ThreadMessage = {
      id: `svelte-user-${++this.sequence}`,
      role: "user",
      content: message,
      historyEligible: false,
    };
    const history: ChatMessage[] = [
      ...this.current.messages
        .filter((item) => item.historyEligible !== false)
        .map(({ id, role, content }) => ({ id, role, content })),
      { id: user.id, role: user.role, content: user.content },
    ];
    this.update(scopeKey, {
      messages: [...this.current.messages, user],
      draft: "",
      sending: true,
      error: null,
    });
    const stillOwned = () =>
      !this.disposed && this.runtime?.adapter === adapter;
    let responseCompleted = false;
    try {
      const response = await adapter.submit({
        id: this.conversationId(scopeKey),
        message,
        history,
        route,
        mode: context?.mode,
      });
      if (!stillOwned()) return;
      responseCompleted = response.historyEligible !== false;
      const reply = {
        ...response.message,
        id: `svelte-reply-${++this.sequence}`,
        prompt: message,
        historyEligible: responseCompleted,
      };
      // Commit the exchange before presentation: a canvas failure cannot undo a model reply.
      this.update(scopeKey, {
        messages: [
          ...this.threads.get(scopeKey)!.messages.map((item) =>
            item.id === user.id ? { ...item, historyEligible: responseCompleted } : item,
          ),
          reply,
        ],
        ...(!responseCompleted
          ? { draft: this.threads.get(scopeKey)!.draft || message }
          : {}),
      });
      if (responseCompleted && response.canvasSpec) {
        const canvasSpec = validateCanvasSpec(response.canvasSpec);
        this.update(scopeKey, {
          messages: this.threads.get(scopeKey)!.messages.map(item =>
            item.id === reply.id ? { ...item, canvasSpec } : item),
        });
        runtime.setCanvas(canvasSpec);
        if (context?.mode === "ui_render" && this.scopeKey === scopeKey) await this.save(reply.id, runtime);
      }
    } catch (error) {
      if (stillOwned())
        this.update(scopeKey, {
          error: errorMessage(error),
          ...(!responseCompleted
            ? { draft: this.threads.get(scopeKey)?.draft || message }
            : {}),
        });
    } finally {
      if (stillOwned()) this.update(scopeKey, { sending: false });
    }
  }

  /** A route's view: the same door request as a chat turn, but nothing enters the transcript. */
  async generateView(prompt: string, title: string): Promise<RenderedView> {
    const runtime = this.runtime;
    if (!runtime) throw new Error("Chat is not ready yet.");
    if (runtime.adapter.kind === "remote" && !runtime.context) throw new Error("Waiting for the chat session…");
    const generation = this.dispatchGeneration;
    const requireCurrent = () => {
      if (this.disposed || this.runtime?.adapter !== runtime.adapter || generation !== this.dispatchGeneration)
        throw new Error("Chat context or model changed while rendering the view.");
    };
    const remote = runtime.adapter.kind === "remote" ? (runtime.adapter as DoorChatAdapter) : null;
    const context = runtime.context;
    const response = await runtime.adapter.submit({
      id: crypto.randomUUID(),
      message: prompt,
      history: [],
      route: { ...runtime.route },
      mode: context?.mode,
    });
    requireCurrent();
    const spec = response.canvasSpec;
    const text = response.message.content.trim();
    if (!spec || response.historyEligible === false) throw new Error(text || "The chatbot did not return a view.");
    const validated = validateCanvasSpec(spec);
    let candidateId: string | undefined;
    if (remote?.gallery && context) {
      const candidate = await remote.gallery.saveCandidate({ spec: validated, title, prompt, mode: context.mode }).catch(() => undefined);
      requireCurrent();
      candidateId = candidate?.candidate_id;
    }
    return { spec: validated, candidateId, ...(text && text !== "Rendered the requested interface." ? { note: text } : {}) };
  }

  /** Restore only after the door authorizes a read in the current session. */
  async restoreView(candidateId: string, title: string): Promise<RenderedView> {
    const runtime = this.runtime;
    const remote = runtime?.adapter.kind === "remote" ? runtime.adapter as DoorChatAdapter : null;
    if (!runtime?.context || !remote?.gallery) throw new Error("Saved views are unavailable in this session.");
    const generation = this.dispatchGeneration;
    const candidate = await remote.gallery.getCandidate(candidateId);
    if (this.disposed || this.runtime?.adapter !== runtime.adapter || generation !== this.dispatchGeneration)
      throw new Error("Chat context changed while restoring the view.");
    if (candidate.mode !== runtime.context.mode || candidate.title !== title)
      throw new Error("The saved view does not match this page and chat mode.");
    return { spec: validateCanvasSpec(candidate.spec), candidateId };
  }

  async save(id: string, runtime = this.runtime) {
    if (!runtime || runtime.adapter.kind !== "remote" || !runtime.context)
      return;
    const gallery = (runtime.adapter as DoorChatAdapter).gallery;
    const message = this.threads
      .get(runtime.scopeKey)
      ?.messages.find((item) => item.id === id);
    const spec = message?.canvasSpec;
    if (!gallery || !spec || !message || message.saved || message.saving)
      return;
    if (isValidatedApplicationSpec(message.canvasSpec)) {
      this.update(runtime.scopeKey, { saveStatus: "Applications belong to committed chat responses, not the static gallery." });
      return;
    }
    const updateMessage = (
      patch: Partial<ThreadMessage>,
      saveStatus?: string,
    ) => {
      const thread = this.threads.get(runtime.scopeKey);
      if (
        this.disposed ||
        this.runtime?.adapter !== runtime.adapter ||
        !thread?.messages.some((item) => item.id === id)
      )
        return;
      this.update(runtime.scopeKey, {
        messages: thread.messages.map((item) =>
          item.id === id ? { ...item, ...patch } : item,
        ),
        ...(saveStatus ? { saveStatus } : {}),
      });
    };
    updateMessage({ saving: true });
    try {
      await gallery.saveCandidate({
        spec,
        title: reviewTitle("catalog", message.prompt ?? "Chat result"),
        prompt: message.prompt,
        mode: runtime.context.mode,
      });
      updateMessage({ saved: true, saving: false }, "Saved as a catalog candidate.");
    } catch (error) {
      updateMessage(
        { saving: false },
        `Could not save: ${errorMessage(error)}`,
      );
    }
  }

  dispose() {
    this.disposed = true;
    this.conversationIds.clear();
    this.listeners.clear();
    this.threads.clear();
  }
}
