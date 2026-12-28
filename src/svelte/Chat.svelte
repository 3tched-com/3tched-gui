<script lang="ts">
  import { onDestroy, untrack } from "svelte";
  import { Chat, type UIMessage } from "@ai-sdk/svelte";
  import { applySpecPatch, type Spec, type SpecDataPart } from "@json-render/core";
  import { getTextFromParts } from "@json-render/svelte";
  import { turnMeta } from "../container-chat/app/render-stream";
  import { validateCanvasSpec } from "../json-render/references/canvas-contract";
  import { statePointer } from "../json-render/references/application-validation";
  import type { DoorChatAdapter } from "../chat/door-chat-adapter";
  import { doorChatApi, type DoorChatTarget } from "../chat/door-chat-http";
  import { ChatSession, type ChatRuntime, type ThreadMessage } from "./chat-session";
  import { sessionChatTransport } from "./session-chat-transport";
  import ModeStrip from "./ModeStrip.svelte";
  import { tryGetRuntime } from "./runtime.svelte";

  let {
    session,
    runtime,
    showModes = true,
  }: {
    session: ChatSession;
    runtime: ChatRuntime;
    showModes?: boolean;
  } = $props();

  // The live runtime applies a mode change; the snapshot prop only reads it.
  const live = tryGetRuntime();
  let draft = $state("");
  let shownScope = "";
  let threadError = $state<string | null>(null);
  let thread = $state.raw(untrack(() => session.current));
  function doorTarget(): DoorChatTarget | null {
    const adapter = runtime.adapter;
    if (adapter.kind !== "remote" || !runtime.context?.mode) return null;
    if (!("door" in adapter) || typeof adapter.door !== "string") return null;
    if (!("chatAuthHeaders" in adapter) || typeof adapter.chatAuthHeaders !== "function") return null;
    // ChatAdapter does not declare the door fields; only the remote adapter has them.
    const remote = adapter as DoorChatAdapter;
    const history = runtime.context.mode === 'ui_render'
      ? session.current.messages.filter(m => m.historyEligible === true) : undefined;
    return {
      api: doorChatApi(remote.door),
      mode: runtime.context.mode,
      renderContext: history && {
        instructions: [...new Set(history.filter(m => m.role === 'user').map(m => m.content))],
        canvas: history.findLast(m => m.canvasSpec)?.canvasSpec,
      },
      headers: () => remote.chatAuthHeaders(),
    };
  }

  let activeTurn: { runtime: ChatRuntime; text: string; draft: Spec; frame?: number } | undefined;
  let canvasError = $state("");
  function endPreview() {
    if (activeTurn?.frame !== undefined) cancelAnimationFrame(activeTurn.frame);
    if (live && activeTurn) live.preview = null;
    activeTurn = undefined;
  }
  onDestroy(() => {
    endPreview();
    void chat.stop();
  });

  const conversations = new Map<string, string>();
  function conversationId(scope: string) {
    const known = conversations.get(scope);
    if (known) return known;
    const id = crypto.randomUUID();
    conversations.set(scope, id);
    return id;
  }

  class ConversationChat extends Chat<UIMessage> {
    activeId = "";
    override get id() {
      return this.activeId;
    }
  }

  const chat = new ConversationChat({
    transport: sessionChatTransport(() => session, doorTarget),
    onData(part) {
      const turn = activeTurn;
      if (!live || !turn || live.scopeKey !== turn.runtime.scopeKey || part.type !== "data-spec") return;
      const data = part.data as SpecDataPart;
      if (data?.type !== "patch") return;
      const { patch } = data;
      if (!patch || !["add", "replace", "remove"].includes(patch.op) || typeof patch.path !== "string") return;
      const [root] = statePointer(patch.path);
      if (!["root", "elements", "state"].includes(root)) return;
      // json-render mutates patch values in place. Keep SDK message parts and
      // the last rendered frame independent of the next patch.
      applySpecPatch(turn.draft, structuredClone(patch));
      if (turn.frame !== undefined) return;
      turn.frame = requestAnimationFrame(() => {
        turn.frame = undefined;
        if (activeTurn !== turn || live.scopeKey !== turn.runtime.scopeKey) return;
        try {
          live.preview = structuredClone(validateCanvasSpec(turn.draft));
        } catch {
          // Patches can reference a child that has not arrived yet. Only
          // complete, valid trees are painted; the final receipt is mandatory.
        }
      });
    },
    onFinish({ message, isAbort, isDisconnect, isError }) {
      const turn = activeTurn;
      endPreview();
      if (!turn || turn.runtime.scopeKey !== session.scopeKey || isAbort || isDisconnect || isError) return;
      const status = turnMeta(message.metadata)?.status;
      const final = message.parts.findLast(part => part.type === "data-spec");
      const data = final && "data" in final ? final.data as SpecDataPart : undefined;
      let spec: Spec | undefined;
      if (status === "complete" && data) {
        try {
          if (data.type !== "flat") throw new Error("The door did not confirm the canvas.");
          spec = validateCanvasSpec(data.spec);
        } catch (error) {
          canvasError = error instanceof Error ? error.message : "The door returned an invalid canvas.";
        }
      }
      session.receiveTurn(turn.runtime, turn.text, message.id, getTextFromParts(message.parts), spec, status === "complete");
    },
  });
  chat.activeId = conversationId(untrack(() => session.scopeKey));

  function toUi(message: ThreadMessage): UIMessage {
    return {
      id: message.id,
      role: message.role === "user" ? "user" : "assistant",
      parts: [{ type: "text", text: message.content }],
    };
  }

  $effect(() => {
    thread = session.current;
    threadError = thread.error;
    return session.subscribe(() => {
      thread = session.current;
      threadError = thread.error;
    });
  });
  $effect(() => {
    if (!live) return;
    const scope = live.scopeKey;
    const apply = () => {
      if (session.scopeKey !== scope || scope === shownScope) return;
      shownScope = scope;
      endPreview();
      canvasError = "";
      chat.activeId = conversationId(scope);
      threadError = session.current.error;
      untrack(() => {
        chat.clearError();
        if (chat.status === "submitted" || chat.status === "streaming") void chat.stop();
        chat.messages = session.current.messages.map(toUi);
      });
    };
    apply();
    return session.subscribe(apply);
  });

  const remote = $derived(runtime.adapter.kind === "remote");
  const ready = $derived(runtime.adapter.kind === "local" || !!runtime.context);
  const composerError = $derived(remote ? (chat.error?.message ?? (canvasError || threadError)) : threadError);
  const busy = $derived(chat.status === "submitted" || chat.status === "streaming");
  const clearLabel = $derived(runtime.adapter.kind === "local" ? "Start over" : "Clear view");
  const statusLabel = $derived(
    runtime.adapter.kind === "local"
      ? "Local preview"
      : (runtime.context?.mode.replaceAll("_", " ") ?? ""),
  );

  async function send() {
    const text = draft;
    if (!ready || busy || !text.trim()) return;
    draft = "";
    canvasError = "";
    if (doorTarget()) activeTurn = { runtime, text, draft: { root: "", elements: {} } };
    await chat.sendMessage({ text });
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    void send();
  }

  function clear(event: MouseEvent) {
    endPreview();
    canvasError = "";
    session.clear();
    chat.messages = [];
    chat.clearError();
    const field = (event.currentTarget as HTMLElement)
      .closest("section")
      ?.querySelector<HTMLTextAreaElement>("#svelte-chat-message");
    field?.focus();
  }
</script>

<section class="sc-conversation" aria-label="Conversation">
  <div class="sc-thread-toolbar">
    <span class="sc-model">Model selected by server</span>
    {#if chat.messages.length > 0}
      <button
        type="button"
        disabled={busy}
        title="Clear the visible transcript. The server session is retained."
        onclick={clear}
      >{clearLabel}</button>
    {/if}
  </div>
  <div class="sc-messages">
    {#if (remote ? chat.messages.length : thread.messages.length) === 0 && !busy}
      <div class="sc-empty">
        <h2>Start a conversation</h2>
        <p>Type a message below to begin chatting</p>
      </div>
    {:else if remote}
      <div class="sc-thread">
        {#each chat.messages as message (message.id)}
          {@const prose = getTextFromParts(message.parts)}
          <article class="sc-message" class:sc-message--user={message.role === "user"}>
            {#if prose}<p class="sc-message-text">{prose}</p>
            {:else if message.parts.some(part => part.type === "data-spec")}<p class="sc-canvas-note">Canvas response</p>{/if}
          </article>
        {/each}
        {#if busy}<p class="sc-thinking" aria-hidden="true">Thinking…</p>{/if}
      </div>
    {:else}
      <div class="sc-thread">
        {#each thread.messages as message (message.id)}
          <article class="sc-message" class:sc-message--user={message.role === "user"}>
            {#if message.role === "user"}
              <p class="sc-message-text">{message.content}</p>
            {:else}
              {#if message.execution}
                <p class="sc-execution">Tracked {message.execution.tool} · {message.execution.status} · {message.execution.id}</p>
              {/if}
              <p class="sc-message-text">{message.content}</p>
            {/if}
          </article>
        {/each}
        {#if busy}<p class="sc-thinking" aria-hidden="true">Thinking…</p>{/if}
      </div>
    {/if}
  </div>
  <form
    class="sc-composer-area"
    onsubmit={(event) => {
      event.preventDefault();
      void send();
    }}
  >
    {#if composerError}<p class="sc-error" role="alert">{composerError}</p>{/if}
    <div class="sc-composer">
      <textarea
        id="svelte-chat-message"
        aria-label="Message"
        placeholder="Message"
        bind:value={draft}
        disabled={!ready}
        onkeydown={onKeydown}
      ></textarea>
      <div class="sc-composer-bottom">
        {#if showModes && runtime.adapter.kind === "remote" && live?.chatContext}
          <div class="sc-composer-mode">
            <ModeStrip adapter={runtime.adapter} initialContext={live.chatContext} onContextChange={live.setChatContext} />
          </div>
        {:else}
          <span>{statusLabel}{#if !remote} · <a href="/reference.html">Offline examples</a>{/if}</span>
        {/if}
        <button
          type="submit"
          aria-label={busy ? "Sending" : "Send"}
          disabled={!ready || busy || !draft.trim()}>↑</button
        >
      </div>
    </div>
    <p class="sc-composer-hint">Enter to send · Shift + Enter for a new line</p>
  </form>
  <p class="sr-only" role="status" aria-live="polite">
    {busy ? "Waiting for a response." : "Ready."}
  </p>
</section>
