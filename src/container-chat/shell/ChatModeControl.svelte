<script lang="ts">
  import Busy from './Busy.svelte';
  import { CHAT_MODES, type ChatMode } from '../../chat/chat-mode';
  import { getDesktopSession } from '../app/session';

  let { props: _props }: { props: Record<string, never> } = $props();
  const composerSession = getDesktopSession();
  const session = $derived(composerSession()!);
  const context = $derived(session.context);
  const revision = $derived(session.contextRevision);
  const active = $derived(session.active);
  const selecting = $derived($active === 'context');
  let note = $state('');
  let contextError = $state('');
  let reload = $state(0);
  $effect(() => {
    $revision;
    reload;
    if (selecting || session.hasConfirmedContext) return;
    contextError = '';
    let current = true;
    void session.readContext().catch((error: unknown) => {
      if (current) contextError = error instanceof Error ? error.message : 'Chat context unavailable.';
    });
    return () => { current = false; };
  });

  const modes = $derived(CHAT_MODES.filter(entry => $context?.allowed.includes(entry.id)));
  const selected = $derived(modes.find(entry => entry.id === $context?.mode));

  async function pickMode(mode: ChatMode) {
    const here = $context;
    if ($active || here?.mode === mode || !here?.allowed.includes(mode)) return;
    note = 'Selecting chat mode…';
    try {
      await session.selectContext(mode, mode === 'project' ? here.project : undefined);
      note = '';
    } catch (error) {
      note = session.hasConfirmedContext && session.mode === mode
        ? 'The requested mode is active. Its selection receipt was not confirmed.'
        : `Mode selection not confirmed: ${(error as Error).message}`;
    }
  }
</script>

<fieldset class="mode" aria-label="Chat mode">
  <legend>Mode{#if selected} · {$context?.labels?.[selected.id] ?? selected.label}{/if}</legend>
  <div class="choices">
    {#each modes as entry (entry.id)}
      <label class:selected={selected === entry}>
        <input type="radio" name="chat-mode" value={entry.id} checked={selected === entry}
          disabled={!!$active || (entry.id === 'project' && !$context?.project)}
          onclick={event => {
            // A gesture requests a change. The saved context controls the radio.
            event.preventDefault();
            void pickMode(entry.id);
          }} />
        {$context?.labels?.[entry.id] ?? entry.label}
      </label>
    {/each}
  </div>
  {#if !note && !$context && !contextError}<Busy label="Reading the chat mode" />{:else}<span role="status">{note || contextError}</span>{/if}
  {#if !$context && contextError}<button type="button" onclick={() => { note = ''; reload++; }}>Read current mode again</button>{/if}
</fieldset>

<style>
  .mode { min-width: 0; margin: 0; padding: .2rem .65rem .4rem; border: 0; background: var(--paper); font-size: .85rem; font-weight: 700; }
  .choices { display: flex; flex-wrap: wrap; gap: .25rem .4rem; }
  .mode label { display: inline-flex; gap: .3rem; align-items: center; padding: .15rem .35rem; border: 2px solid transparent; cursor: pointer; }
  .mode .selected { border-color: var(--ink); background: var(--pop-yellow); }
  .mode input { margin: 0; accent-color: var(--ink); }
</style>
