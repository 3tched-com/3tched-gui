<script lang="ts" module>
  import { defineCatalog } from '@json-render/core';
  import { defineRegistry, JsonUIProvider, Renderer, schema } from '@json-render/svelte';
  import { z } from 'zod';
  import ChatModeControl from '../shell/ChatModeControl.svelte';

  const composerCatalog = defineCatalog(schema, { components: {
    ChatModeControl: {
      props: z.strictObject({}),
      description: 'Choose the saved chat mode from the current identity’s admitted modes.'
    }
  }, actions: {} });
  const { registry } = defineRegistry(composerCatalog, { components: { ChatModeControl } });
</script>

<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import { Chat } from '@ai-sdk/svelte';
  import { newTurnId } from './turn-id';
  import { buildSpecFromParts, getTextFromParts, type Spec } from '@json-render/svelte';
  import { doorChatTransport } from '../../chat/door-chat-http';
  import type { ChatMode } from '../../chat/chat-mode';
  import { setDesktopSession, type Session } from './session';
  import { stateFrame, statusLabel, turnMeta, turnStatus } from './render-stream';

  let { session, onview, oncomplete, ondiscard }: {
    session: Session;
    onview: (spec: Spec, mode: ChatMode, messageId: string) => void;
    oncomplete: (spec: Spec, mode: ChatMode) => void;
    ondiscard?: (messageId: string) => void;
  } = $props();
  setDesktopSession(() => session);
  const active = $derived(session.active);
  let turnMode: ChatMode | undefined;
  let disposed = false;
  const designInstructions = new Set<string>();
  let currentCanvas: Spec | undefined;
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
        if (turnMode === 'ui_render') {
          designInstructions.add(submitted);
          currentCanvas = spec;
        }
        onview(spec, turnMode, message.id);
        oncomplete(spec, turnMode);
      }
    },
  });
  onDestroy(() => { disposed = true; void chat.stop(); });
  let text = $state('');
  export function prepareView(name: string, schemaName: string) {
    // Surface metadata is not an instruction. Leave the request visible for
    // review and never post it, change chat mode, or overwrite an unsent draft.
    const request = `Design a canvas for ${name} (${schemaName}). Use the mounted purpose and readable data where relevant. Do not change anything.`;
    if (!text.trim()) text = request;
    else if (!text.includes(request)) text += `\n${request}`;
  }
  const busy = $derived(!!$active || chat.status === 'submitted' || chat.status === 'streaming');
  const latest = $derived(chat.messages.at(-1));
  const meta = $derived(latest?.role === 'assistant' ? turnMeta(latest.metadata) : null);
  const phase = $derived(turnStatus(chat.status, meta, chat.error));
  $effect(() => {
    const message = latest;
    if (chat.status !== 'streaming' || message?.role !== 'assistant') return;
    const spec = buildSpecFromParts(message.parts);
    const mode = turnMode;
    if (spec?.elements[spec.root] && mode) untrack(() => onview(spec, mode, message.id));
  });

  async function send() {
    const message = text.trim();
    if (busy || !message) return;
    sendError = '';
    try {
      await session.sendTurn(async mode => {
        if (disposed) return;
        if (session.mode !== mode) throw new Error('Chat context changed before sending.');
        turnMode = mode;
        submitted = message;
        if (text.trim() === message) text = '';
        await chat.sendMessage({ text: message });
      });
    } catch (error) {
      sendError = (error as Error).message;
    } finally { turnMode = undefined; }
  }
</script>

<div class="chat">
  <div class="history">
    <ol class="msgs" role="log" aria-live="polite" aria-label="Conversation">
      {#each chat.messages as m (m.id)}
        {@const prose = getTextFromParts(m.parts)}
        <li class={m.role}>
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
        </li>
      {/each}
    </ol>
    {#if phase}<p class="display busy" role="status">{statusLabel(phase, meta?.model)}</p>{/if}
    {#if sendError || chat.error}
      <p class="err" role="alert">{sendError || chat.error?.message || 'The chat request failed.'}</p>
    {/if}
  </div>
  <JsonUIProvider>
    <Renderer {registry} spec={{ root: 'mode', elements: { mode: { type: 'ChatModeControl', props: {} } } }} />
  </JsonUIProvider>
  <form onsubmit={(e) => { e.preventDefault(); send(); }}>
    <textarea bind:value={text} rows="1" aria-label="Message" placeholder="Type your question…"
      onkeydown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}></textarea>
    <button type="submit" class="display" aria-label="Send" disabled={busy}>Pow!</button>
  </form>
</div>
<style>
  .chat { display: flex; flex-direction: column; height: 100%; min-height: 0; min-width: 0; }
  .history { flex: 1 1 0; min-height: 0; overflow: auto; overscroll-behavior: contain; }
  .msgs { list-style: none; margin: 0; padding: 0.75rem; overflow: auto; display: flex; flex-direction: column; gap: 0.65rem; min-height: 0; }
  .msgs li { display: flex; }
  .msgs li.user { justify-content: flex-end; }
  .bubble { margin: 0; max-width: min(85%, 68ch); padding: 0.6rem 0.75rem; border: 3px solid var(--ink); font-weight: 700; line-height: 1.35; white-space: pre-wrap; overflow-wrap: anywhere; }
  .assistant .bubble { background: var(--paper); border-radius: 14px 14px 14px 2px; box-shadow: 3px 3px 0 var(--ink); }
  .user .bubble { background: var(--pop-yellow); border-radius: 14px 14px 2px 14px; box-shadow: -3px 3px 0 var(--ink); }
  .busy { margin: 0 0.75rem 0.4rem; }
  .err { margin: 0 0.75rem 0.4rem; color: var(--pop-red); font-weight: 700; }
  summary { cursor: pointer; font-weight: normal; }
  pre { font-size: .8rem; white-space: pre-wrap; overflow-wrap: anywhere; }
  form { flex: none; display: flex; gap: 0.4rem; padding: 0.5rem; background: var(--pop-yellow); border-top: 3px solid var(--ink); }
  textarea { flex: 1; min-width: 0; min-height: 2.5rem; border: 3px solid var(--ink); font: inherit; font-weight: 700; padding: 0.4rem 0.6rem; resize: none; }
  button { border: 3px solid var(--ink); background: var(--pop-red); color: var(--paper); padding: 0 0.9rem; font-size: 1.1rem; box-shadow: 3px 3px 0 var(--ink); cursor: pointer; }
  button:active { transform: translate(3px, 3px); box-shadow: 1px 1px 0 var(--ink); }
</style>
