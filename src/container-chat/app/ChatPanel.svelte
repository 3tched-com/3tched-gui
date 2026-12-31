<script lang="ts" module>
  import { defineCatalog } from '@json-render/core';
  import { defineRegistry, JsonUIProvider, Renderer, schema } from '@json-render/svelte';
  import { z } from 'zod';
  import ChatModeControl from '../shell/ChatModeControl.svelte';
  import AnswerRating from './AnswerRating.svelte';
  import ChatSuggestions from './ChatSuggestions.svelte';

  const composerCatalog = defineCatalog(schema, { components: {
    ChatModeControl: {
      props: z.strictObject({}),
      description: 'Choose the saved chat mode from the current identity’s admitted modes.'
    },
    ChatSuggestions: {
      props: z.strictObject({}),
      description: 'Questions a new visitor can press, each about something the current identity can read.'
    },
    AnswerRating: {
      props: z.strictObject({ turn: z.string() }),
      description: 'Rate one recorded answer as good or bad, so the chatbot learns from it.'
    }
  }, actions: {} });
  const { registry } = defineRegistry(composerCatalog, { components: { AnswerRating, ChatModeControl, ChatSuggestions } });
</script>

<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import { Chat } from '@ai-sdk/svelte';
  import { newTurnId } from './turn-id';
  import { buildSpecFromParts, getTextFromParts, type Spec } from '@json-render/svelte';
  import { doorChatTransport } from '../../chat/door-chat-http';
  import type { ChatMode } from '../../chat/chat-mode';
  import { setDesktopSession, type Session } from './session';
  import { areaRequest, setSuggestions, type Area } from './areas';
  import Busy from '../shell/Busy.svelte';
  import { stateFrame, statusLabel, turnMeta, turnStatus } from './render-stream';

  let { session, onview, oncomplete, ondiscard, currentCanvas, suggestions = [] }: {
    session: Session;
    suggestions?: string[];
    currentCanvas?: Spec;
    /** `area` names the sealed surface a menu pick asked for; `final` marks the finished drawing. */
    onview: (spec: Spec, mode: ChatMode, messageId: string, area?: string, final?: boolean) => void;
    oncomplete: (spec: Spec, mode: ChatMode, area?: string) => void;
    ondiscard?: (messageId: string) => void;
  } = $props();
  setDesktopSession(() => session);
  const active = $derived(session.active);
  let turnMode: ChatMode | undefined;
  let turnArea: string | undefined;
  let drawn = false;
  let running: Promise<void> | undefined;
  let picks = 0;
  // A menu pick opens a page; the conversation only shows it when it has something to say.
  const areaRequests = new Set<string>();
  let disposed = false;
  const designInstructions = new Set<string>();
  let submitted = '';
  let sendError = $state('');
  const chat = new Chat({
    id: newTurnId(),
    transport: doorChatTransport(() => {
      if (disposed || !turnMode || session.mode !== turnMode) throw new Error('Chat context changed before sending.');
      return {
        api: '/api/chat', mode: turnMode,
        renderContext: turnMode === 'ui_render'
          ? { instructions: [...designInstructions].filter(text => text !== submitted), canvas: currentCanvas }
          : undefined,
      };
    }),
    onData(part) {
      if (part.type !== 'data-state') return;
      const frame = stateFrame(part.data);
      if (frame) session.applyFrame(frame);
    },
    onFinish({ message, isAbort, isDisconnect, isError }) {
      if (disposed || !turnMode) return;
      const final = message.parts.findLast(part => part.type === 'data-spec' && !!part.data && typeof part.data === 'object' && 'type' in part.data && part.data.type === 'flat');
      if (!final || isAbort || isDisconnect || isError || turnMeta(message.metadata)?.status !== 'complete') {
        ondiscard?.(message.id);
        return;
      }
      const spec = buildSpecFromParts([final]);
      if (spec?.elements[spec.root]) {
        // The final flat drawing supersedes any incomplete or repaired preview.
        // Publish before send() clears turnMode, even when Svelte batches both.
        if (turnMode === 'ui_render') designInstructions.add(submitted);
        drawn = true;
        onview(spec, turnMode, message.id, turnArea, true);
        oncomplete(spec, turnMode, turnArea);
      }
    },
  });
  onDestroy(() => { disposed = true; void chat.stop(); });
  let text = $state('');
  const busy = $derived(!!$active || chat.status === 'submitted' || chat.status === 'streaming');
  const latest = $derived(chat.messages.at(-1));
  const meta = $derived(latest?.role === 'assistant' ? turnMeta(latest.metadata) : null);
  const picked = (m?: { role: string; parts: Parameters<typeof getTextFromParts>[0] }) => m?.role === 'user' && areaRequests.has(getTextFromParts(m.parts));
  const picking = $derived(picked(chat.messages.findLast(m => m.role === 'user')));
  /** The messages of picks: the request itself, and an answer that is the drawing. */
  const quiet = $derived(new Set(chat.messages.filter((m, i) => picked(m) ||
    (m.role === 'assistant' && picked(chat.messages[i - 1]) && (busy && m === latest || m.parts.some(part => part.type === 'data-spec')))).map(m => m.id)));
  const phase = $derived(turnStatus(chat.status, meta, chat.error));
  $effect(() => {
    const message = latest;
    if (chat.status !== 'streaming' || message?.role !== 'assistant') return;
    const spec = buildSpecFromParts(message.parts);
    const mode = turnMode;
    if (spec?.elements[spec.root] && mode) untrack(() => onview(spec, mode, message.id, turnArea));
  });

  async function post(message: string, area?: Area) {
    drawn = false;
    try {
      await session.sendTurn(async mode => {
        if (disposed) return;
        if (session.mode !== mode) throw new Error('Chat context changed before sending.');
        turnMode = mode;
        turnArea = area?.name;
        submitted = message;
        if (area) areaRequests.add(message);
        else if (text.trim() === message) text = '';
        await chat.sendMessage({ text: message });
      });
    } finally { turnMode = turnArea = undefined; }
  }

  async function send(message = text.trim()) {
    if (busy || !message) return;
    sendError = '';
    try {
      await (running = post(message));
    } catch (error) {
      sendError = (error as Error).message;
    }
  }

  /**
   * Render one area from its sealed surface, in the chat mode already chosen.
   * A second pick replaces the first; only the newest one is worth finishing.
   */
  export async function renderArea(area: Area, label: string): Promise<'drawn' | 'answered' | 'replaced'> {
    const pick = ++picks;
    if (running) {
      await chat.stop();
      await running.catch(() => {});
    }
    if (disposed || pick !== picks) return 'replaced';
    sendError = '';
    // The last area's design wishes are not this one's.
    designInstructions.clear();
    await (running = post(areaRequest(area, label), area));
    if (drawn) return 'drawn';
    if (disposed || pick !== picks) return 'replaced';
    if (chat.error) throw new Error(chat.error.message || 'The chat request failed.');
    return 'answered';
  }

  const asked = $derived(chat.messages.some(m => m.role === 'user' && !areaRequests.has(getTextFromParts(m.parts))));
  setSuggestions(() => ({ items: asked ? [] : suggestions, disabled: busy, ask: question => void send(question) }));
</script>

<div class="chat">
  <div class="history">
    <ol class="msgs" role="log" aria-live="polite" aria-label="Conversation">
      {#each chat.messages as m (m.id)}
        {@const prose = getTextFromParts(m.parts)}
        {@const turn = m.role === 'assistant' ? turnMeta(m.metadata)?.rate : undefined}
        <li class={m.role} hidden={quiet.has(m.id)}>
          {#if m.role === 'user' && m.parts[0]?.type === 'text' && m.parts[1]?.type === 'text'}
            <div class="bubble">
              {m.parts[0].text}
              <details><summary>{m.parts[1].text.split(' (')[0]}</summary><pre>{m.parts[1].text}</pre></details>
            </div>
          {:else if prose}
            <p class="bubble">{prose}</p>
          {:else if m.parts.some(part => part.type === 'data-spec')}
            <p class="bubble">View returned on the canvas.</p>
          {:else if turnMeta(m.metadata)?.status === 'complete'}
            <p class="bubble" role="alert">No text or usable canvas was returned.</p>
          {/if}
          {#if turn}
            <JsonUIProvider>
              <Renderer {registry} spec={{ root: 'rating', elements: { rating: { type: 'AnswerRating', props: { turn } } } }} />
            </JsonUIProvider>
          {/if}
        </li>
      {/each}
    </ol>
    <JsonUIProvider>
      <Renderer {registry} spec={{ root: 'suggestions', elements: { suggestions: { type: 'ChatSuggestions', props: {} } } }} />
    </JsonUIProvider>
    {#if phase === 'starting' || phase === 'generating'}
      {#if !picking}<p class="busy"><Busy label="Answering" /></p>{/if}
    {:else if phase && !(latest && quiet.has(latest.id))}
      <p class="display busy" role="status">{statusLabel(phase, meta?.model)}</p>
    {/if}
    {#if sendError || chat.error}
      <p class="err" role="alert">{sendError || chat.error?.message || 'The chat request failed.'}</p>
    {/if}
  </div>
  <JsonUIProvider>
    <Renderer {registry} spec={{ root: 'mode', elements: { mode: { type: 'ChatModeControl', props: {} } } }} />
  </JsonUIProvider>
  <form onsubmit={(e) => { e.preventDefault(); void send(); }}>
    <textarea bind:value={text} rows="1" aria-label="Message" placeholder="Type your question…"
      onkeydown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(); } }}></textarea>
    <button type="submit" class="display" aria-label="Send" disabled={busy}>Pow!</button>
  </form>
</div>
<style>
  .chat { display: flex; flex-direction: column; height: 100%; min-height: 0; min-width: 0; }
  .history { flex: 1 1 0; min-height: 0; overflow: auto; overscroll-behavior: contain; }
  .msgs { list-style: none; margin: 0; padding: 0.75rem; overflow: auto; display: flex; flex-direction: column; gap: 0.65rem; min-height: 0; }
  .msgs li { display: flex; }
  .msgs li.user { justify-content: flex-end; }
  .msgs li.assistant { flex-direction: column; align-items: flex-start; }
  .bubble { margin: 0; max-width: min(85%, 68ch); padding: 0.6rem 0.75rem; border: 3px solid var(--ink); font-weight: 700; line-height: 1.35; white-space: pre-wrap; overflow-wrap: anywhere; }
  .assistant .bubble { background: var(--paper); border-radius: 14px 14px 14px 2px; box-shadow: 3px 3px 0 var(--ink); }
  .user .bubble { background: var(--pop-yellow); border-radius: 14px 14px 2px 14px; box-shadow: -3px 3px 0 var(--ink); }
  .msgs li[hidden] { display: none; }
  .busy { margin: 0 0.75rem 0.4rem; }
  .err { margin: 0 0.75rem 0.4rem; color: var(--pop-red); font-weight: 700; }
  summary { cursor: pointer; font-weight: normal; }
  pre { font-size: .8rem; white-space: pre-wrap; overflow-wrap: anywhere; }
  form { flex: none; display: flex; gap: 0.4rem; padding: 0.5rem; background: var(--pop-yellow); border-top: 3px solid var(--ink); }
  textarea { flex: 1; min-width: 0; min-height: 2.5rem; border: 3px solid var(--ink); font: inherit; font-weight: 700; padding: 0.4rem 0.6rem; resize: none; }
  button { border: 3px solid var(--ink); background: var(--pop-red); color: var(--paper); padding: 0 0.9rem; font-size: 1.1rem; box-shadow: 3px 3px 0 var(--ink); cursor: pointer; }
  button:active { transform: translate(3px, 3px); box-shadow: 1px 1px 0 var(--ink); }
</style>
